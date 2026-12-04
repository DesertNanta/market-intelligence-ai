/**
 * Windows-only local V4 paper-signal monitor. Started/stopped by Python HFM
 * Bridge, independent of browser tabs. NO MT5 trade calls or credentials.
 * The watcher only checks localhost/127.0.0.1 and never uses cloud APIs.
 */
import {createServer} from "node:http";
import {existsSync,mkdirSync,readFileSync,writeFileSync,renameSync} from "node:fs";
import {spawn} from "node:child_process";
import {dirname,join,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {inspectHfmMt5Snapshot} from "../../apps/web/src/lib/hfm-mt5-bridge.ts";
import {
  observeV4BackgroundLevels,v4BackgroundObservationStats,
} from "./background-observation-v4.mjs";
import {
  V4_BACKGROUND_LOG_SCHEMA,V4_BACKGROUND_LOG_MAX,
  parseV4BackgroundLog,shouldLogV4BackgroundSignal,
  appendV4BackgroundLog,v4BackgroundLogDocument,
} from "./background-journal-v4.mjs";
import {
  backgroundSignalDecision,allowedBrowserOrigin,validMonitorSettings,
  MONITOR_INTERVAL_MS,ACTIVE_BROWSER_MS,
} from "./background-monitor-core-v4.mjs";

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),"../..");
const DATA=process.env.HFM_V4_MONITOR_DATA_DIR
  ?resolve(process.env.HFM_V4_MONITOR_DATA_DIR):join(ROOT,"data");
const STATE_PATH=join(DATA,"gold-v4-background-settings.json");
const STATE_TMP=STATE_PATH+".tmp";
const LOG_PATH=join(DATA,"gold-v4-background-paper-signals.json");
const LOG_TMP=LOG_PATH+".tmp";
const MT5_URL="http://127.0.0.1:8765/v1/snapshot";
const HOST="127.0.0.1";
const PORT=process.env.HFM_V4_MONITOR_PORT
  ?Number(process.env.HFM_V4_MONITOR_PORT):8766;
const TOAST=join(ROOT,"tools","desktop","notify-gold-v4.ps1");
const freshState=()=>({enabled:false,lastSeenId:null,enabledAtMs:null});
const sanitizeId=v=>typeof v==="string"&&v.length<=160?v:null;
function loadState(){
  try{
    const data=JSON.parse(readFileSync(STATE_PATH,"utf8"));
    if(!validMonitorSettings(data))return freshState();
    return {
      enabled:data.enabled,
      lastSeenId:sanitizeId(data.lastSeenId),
      enabledAtMs:Number.isFinite(data.enabledAtMs)?data.enabledAtMs:null,
    };
  }catch{return freshState();}
}
let state=loadState();
let logWritable=true;
let journalWarning="";
function loadLog(){
  try{
    if(!existsSync(LOG_PATH))return [];
    const raw=readFileSync(LOG_PATH,"utf8");
    const parsed=JSON.parse(raw);
    if(!parsed||parsed.schema!==V4_BACKGROUND_LOG_SCHEMA||
       !Array.isArray(parsed.events)||parsed.events.length>V4_BACKGROUND_LOG_MAX)
      throw Error("Invalid journal schema");
    const accepted=parseV4BackgroundLog(raw);
    if(accepted.length!==parsed.events.length)
      throw Error("Invalid or duplicate journal records");
    return accepted;
  }catch{
    logWritable=false;
    journalWarning="File jurnal pemantauan rusak/tidak bisa dibaca; penyimpanan baru dihentikan agar data lama tidak tertimpa.";
    return [];
  }
}
let journal=loadLog();
let running=false;
let browserUntil=0;
let bridgeStatus="WAIT";
let latestSignal=null;
let lastReason="Menunggu harga HFM LIVE.";
let intervalId;
function saveState(){
  mkdirSync(DATA,{recursive:true});
  writeFileSync(STATE_TMP,JSON.stringify(state)+"\n",{encoding:"utf8",mode:0o600});
  renameSync(STATE_TMP,STATE_PATH);
}
function saveLog(next){
  if(!logWritable)return false;
  try{
    mkdirSync(DATA,{recursive:true});
    writeFileSync(LOG_TMP,v4BackgroundLogDocument(next),{
      encoding:"utf8",mode:0o600,
    });
    renameSync(LOG_TMP,LOG_PATH);
    journal=next;
    journalWarning="";
    return true;
  }catch{
    journalWarning="Gagal menyimpan jurnal sinyal lokal. Periksa akses folder data.";
    return false;
  }
}
function toast(signal){
  // Never use shell interpolation or user-controlled text in command strings.
  if(process.platform!=="win32")return;
  const args=[
    "-NoProfile","-NonInteractive","-ExecutionPolicy","Bypass",
    "-File",TOAST,
    "-Side",signal.side,
    "-Entry",signal.entry.toFixed(2),
    "-StopLoss",signal.stopLoss.toFixed(2),
    "-TakeProfit",signal.takeProfit.toFixed(2),
  ];
  try{
    const child=spawn("powershell.exe",args,{
      windowsHide:true,stdio:"ignore",shell:false,
    });
    child.on("error",()=>{});
    child.unref();
  }catch{/* Toast failure must not affect market analysis. */}
}
async function tick(){
  if(running)return;
  running=true;
  try{
    const response=await fetch(MT5_URL,{
      headers:{Accept:"application/json"},cache:"no-store",
      signal:AbortSignal.timeout(3500),
    });
    if(!response.ok)throw Error("Bridge tidak siap.");
    const raw=await response.text();
    if(raw.length>1_000_000)throw Error("Snapshot terlalu besar.");
    const snapshot=JSON.parse(raw);
    const now=new Date();
    const result=backgroundSignalDecision(snapshot,now,state,{
      browserActive:Date.now()<browserUntil,
    });
    // Show LIVE only when original HFM source passes ALL freshness/broker checks.
    bridgeStatus=inspectHfmMt5Snapshot(snapshot,now).dataReady?"LIVE":"WAIT";
    lastReason=result.analysis.reason;
    if(result.candidate){
      latestSignal={
        side:result.candidate.side,quoteAt:result.candidate.quoteAt,
        candleAt:result.candidate.candleAt,
        entry:result.candidate.entry,
        stopLoss:result.candidate.stopLoss,
        takeProfit:result.candidate.takeProfit,
      };
    }
    if(result.nextSeenId!==state.lastSeenId){
      if(shouldLogV4BackgroundSignal(result.candidate,state)){
        const updated=appendV4BackgroundLog(
          journal,result.candidate,now.toISOString());
        if(updated.added)saveLog(updated.events);
      }
      state.lastSeenId=result.nextSeenId;
      saveState();
      if(result.notify)toast(result.candidate);
    }
    // Observe only later, independently validated HFM ticks, even while
    // the Chrome tab is closed. Persist price TOUCHES, never broker fills.
    if(state.enabled&&logWritable){
      const observed=observeV4BackgroundLevels(journal,snapshot,now);
      if(observed.changed)saveLog(observed.entries);
    }
  }catch{
    bridgeStatus="WAIT";
    lastReason="Data HFM belum tersedia atau tidak segar.";
  }finally{running=false;}
}
const allowedHost=host=>host===HOST+":"+PORT||host==="localhost:"+PORT;
function send(res,status,data,origin){
  const payload=JSON.stringify(data);
  res.writeHead(status,{
    "Content-Type":"application/json; charset=utf-8",
    "Cache-Control":"no-store",
    "X-Content-Type-Options":"nosniff",
    "Vary":"Origin",
    ...(allowedBrowserOrigin(origin)?{
      "Access-Control-Allow-Origin":origin,
      "Access-Control-Allow-Private-Network":"true",
      "Access-Control-Allow-Headers":"Content-Type",
      "Access-Control-Allow-Methods":"GET, POST, OPTIONS",
    }:{}),
  });
  res.end(payload);
}
const server=createServer(async(req,res)=>{
  const origin=req.headers.origin;
  if(!allowedHost(req.headers.host)){
    send(res,403,{error:"Host tidak diizinkan"},origin);return;
  }
  if(origin&&!allowedBrowserOrigin(origin)){
    send(res,403,{error:"Origin tidak diizinkan"},origin);return;
  }
  if(req.method==="OPTIONS"){
    send(res,allowedBrowserOrigin(origin)?200:403,{},origin);return;
  }
  if(req.method==="GET"&&req.url==="/v1/status"){
    send(res,200,{
      version:"HFM_V4_BACKGROUND_MONITOR_V1",
      running:true,enabled:state.enabled,bridgeStatus,
      lastReason:lastReason.slice(0,150),
      lastSignal:latestSignal,
      recordedSignals:journal.length,
      priceObservations:v4BackgroundObservationStats(journal),
      journalWarning,
      mode:"LOCAL_PAPER_NO_BROKER_ORDERS",
    },origin);return;
  }
  if(req.method==="GET"&&req.url==="/v1/history"){
    // Signals observed on this PC, not Supabase account results or broker fills.
    // Require the first-party Gold browser origin to read local observations.
    if(!allowedBrowserOrigin(origin)){
      send(res,403,{error:"Riwayat hanya dapat dibuka dari Gold lokal."},origin);
      return;
    }
    send(res,200,{
      version:"HFM_V4_BACKGROUND_HISTORY_V1",
      schema:V4_BACKGROUND_LOG_SCHEMA,
      mode:"LOCAL_PAPER_OBSERVATIONS_NOT_TRADES",
      total:journal.length,
      observations:v4BackgroundObservationStats(journal),
      warning:journalWarning,
      events:journal.slice().reverse(),
    },origin);
    return;
  }
  if(req.method!=="POST"||!allowedBrowserOrigin(origin)){
    send(res,403,{error:"Perubahan harus dari halaman Gold lokal."},origin);return;
  }
  if(!["/v1/settings","/v1/presence"].includes(req.url)){
    send(res,404,{error:"Endpoint tidak dikenal"},origin);return;
  }
  if(!String(req.headers["content-type"]??"").startsWith("application/json")){
    send(res,415,{error:"JSON diperlukan"},origin);return;
  }
  try{
    const len=Number(req.headers["content-length"]||0);
    if(len<0||len>1000)throw Error("Payload terlalu besar.");
    let input="";
    for await(const chunk of req){
      input+=chunk.toString("utf8");
      if(input.length>1000)throw Error("Payload terlalu besar.");
    }
    const data=JSON.parse(input);
    if(!data||typeof data!=="object"||Array.isArray(data)){
      throw Error("Payload tidak valid.");
    }
    if(req.url==="/v1/presence"){
      if(data.alertsActive!==true)throw Error("Presence tidak valid.");
      browserUntil=Date.now()+ACTIVE_BROWSER_MS;
      send(res,200,{ok:true},origin);return;
    }
    if(typeof data.enabled!=="boolean")throw Error("Status tidak valid.");
    if(state.enabled!==data.enabled){
      state.enabled=data.enabled;
      state.lastSeenId=null;
      state.enabledAtMs=data.enabled?Date.now():null;
      saveState();
    }
    send(res,200,{enabled:state.enabled},origin);
  }catch{
    send(res,400,{error:"Permintaan tidak valid"},origin);
  }
});
server.listen(PORT,HOST,()=>{
  console.log("Gold V4 paper background monitor: localhost:8766");
  void tick();
  intervalId=setInterval(()=>{void tick();},MONITOR_INTERVAL_MS);
});
function shutdown(){
  clearInterval(intervalId);
  server.close();
}
process.once("SIGTERM",shutdown);
process.once("SIGINT",shutdown);
