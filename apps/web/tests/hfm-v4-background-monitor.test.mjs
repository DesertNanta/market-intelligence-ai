import test from "node:test";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {createServer} from "node:net";
import {mkdtempSync,readFileSync,writeFileSync,rmSync,existsSync} from "node:fs";
import {tmpdir} from "node:os";
import {resolve,join} from "node:path";
import {
  backgroundSignalDecision,allowedBrowserOrigin,validMonitorSettings,
} from "../../../tools/desktop/background-monitor-core-v4.mjs";

const NOW=new Date("2026-12-04T13:00:00.000Z");
const intervals={M5:300,M15:900,H1:3600,H4:14400};
function snapshot(){
  const candles=Object.fromEntries(Object.entries(intervals).map(([tf,sec])=>{
    const bars=Array.from({length:240},(_,i)=>{
      const slope=tf==="H4"?.8:tf==="H1"?.45:tf==="M15"?.08:.2;
      const wave=tf==="M15"?1.5*Math.sin(i*.35+1):0;
      const close=3759+(i-239)*slope+wave;
      const gap=tf==="M15"?4:tf==="H4"?3:2;
      const body=i===239&&tf==="M5"?1.5:.4;
      return {
        time:new Date(NOW.getTime()-(240-i)*sec*1000).toISOString(),
        open:close-body,high:close+gap,low:close-gap,
        close,tickVolume:100+i,
      };
    });
    return [tf,bars];
  }));
  candles.M5[238].high=candles.M5[238].close+.05;
  const bid=candles.M5.at(-1).close+.06,ask=bid+.34;
  return {
    version:"HFM_MT5_BRIDGE_V1",broker:"HFM",platform:"MT5",
    symbol:"XAUUSDc",mode:"LOCAL_READ_ONLY",brokerVerified:true,
    status:"LIVE",generatedAt:NOW.toISOString(),
    quote:{bid,ask,spread:.34,
      tickAt:new Date(NOW.getTime()-1000).toISOString(),
      tickAgeSeconds:1},
    specification:{digits:2,point:.01,tickSize:.01,stopsLevelPoints:0,
      minimumStopDistancePrice:0,contractSizePerLot:1,volumeMin:.01,volumeStep:.01},
    timeframes:Object.fromEntries(Object.entries(intervals).map(([tf,sec])=>[
      tf,{intervalSeconds:sec,volumeKind:"MT5_TICK_VOLUME_NOT_TRADED_LOTS",
        lastCompletedAt:candles[tf].at(-1).time,
        lastCompletedAgeSeconds:0,bars:candles[tf]},
    ])),warnings:[],
  };
}

test("uses exact read-only strategy for a real validated HFM paper candidate",()=>{
  const data=snapshot();
  const armed={enabled:true,lastSeenId:null,
    enabledAtMs:NOW.valueOf()-10*60_000};
  const out=backgroundSignalDecision(data,NOW,armed);
  assert.equal(out.analysis.status,"PAPER_SIGNAL");
  assert.equal(out.candidate.side,"BUY");
  assert.equal(out.candidate.entry,data.quote.ask);
  assert.equal(out.notify,true);
  assert.notEqual(out.nextSeenId,null);
  assert.equal(backgroundSignalDecision(data,NOW,{
    ...armed,lastSeenId:out.nextSeenId,
  }).notify,false,"same candle never double-notifies");
});

test("will not replay an older candle at initial opt-in",()=>{
  const data=snapshot();
  const armed={enabled:true,lastSeenId:null,
    enabledAtMs:NOW.valueOf()-10_000};
  const out=backgroundSignalDecision(data,NOW,armed);
  assert.equal(out.analysis.status,"PAPER_SIGNAL");
  assert.equal(out.notify,false);
  assert.ok(out.nextSeenId);
  assert.equal(backgroundSignalDecision(data,NOW,{
    ...armed,lastSeenId:out.nextSeenId,
  }).notify,false);
});

test("browser heartbeat prevents a second OS notification",()=>{
  const out=backgroundSignalDecision(snapshot(),NOW,{
    enabled:true,lastSeenId:"prior",
  },{browserActive:true});
  assert.equal(out.notify,false);
  assert.notEqual(out.nextSeenId,"prior",
    "deduplicate the signal even when browser handles notification");
});

test("disabled, stale, incorrect broker, and out-of-session data never notify",()=>{
  const data=snapshot();
  const cases=[
    [data,{enabled:false,lastSeenId:"prior"}],
    [{...data,status:"STALE"},{enabled:true,lastSeenId:"prior"}],
    [{...data,broker:"FAKE"},{enabled:true,lastSeenId:"prior"}],
  ];
  for(const [source,state] of cases){
    const result=backgroundSignalDecision(source,NOW,state);
    assert.equal(result.notify,false);
  }
  const morning=new Date("2026-12-03T21:00:00.000Z");
  const out=backgroundSignalDecision(data,morning,{
    enabled:true,lastSeenId:"prior",
  });
  assert.equal(out.notify,false);
});

test("origin and state validation are fail closed",()=>{
  assert.equal(allowedBrowserOrigin("http://localhost:3000"),true);
  assert.equal(allowedBrowserOrigin("http://127.0.0.1:3000"),true);
  assert.equal(allowedBrowserOrigin("https://evil.example"),false);
  assert.equal(allowedBrowserOrigin("null"),false);
  assert.equal(validMonitorSettings({enabled:false,lastSeenId:null}),true);
  assert.equal(validMonitorSettings({enabled:true,lastSeenId:"x"}),true);
  assert.equal(validMonitorSettings({enabled:"yes",lastSeenId:null}),false);
});

test("loopback agent settings only accept first-party browser and persist opt-in",async()=>{
  const tmp=mkdtempSync(join(tmpdir(),"hfm-v4-monitor-qc-"));
  writeFileSync(join(tmp,"gold-v4-background-paper-signals.json"),
    "{corrupted-paper-journal", "utf8");
  const root=resolve(process.cwd(),"../..");
  const script=join(root,"tools","desktop","background-monitor-v4.mjs");
  const listener=createServer();
  await new Promise(resolveDone=>listener.listen(0,"127.0.0.1",resolveDone));
  const port=listener.address().port;
  await new Promise(resolveDone=>listener.close(resolveDone));
  const child=spawn(process.execPath,[
    "--experimental-strip-types",script,
  ],{
    cwd:root,
    env:{...process.env,HFM_V4_MONITOR_DATA_DIR:tmp,
      HFM_V4_MONITOR_PORT:String(port)},
    stdio:"ignore",
  });
  const url="http://127.0.0.1:"+port;
  const read=async(path,options={})=>fetch(url+path,{
    ...options,signal:AbortSignal.timeout(1000),
  });
  try{
    let ready=false;
    for(let i=0;i<50;i++){
      try{
        const result=await read("/v1/status");
        if(result.ok){ready=true;break;}
      }catch{/* starting child */}
      await new Promise(resolveDone=>setTimeout(resolveDone,100));
    }
    assert.equal(ready,true,"agent starts without MT5 or browser");
    const untrusted=await read("/v1/settings",{
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({enabled:true}),
    });
    assert.equal(untrusted.status,403,"no Origin cannot set opt-in");
    const hostile=await read("/v1/settings",{
      method:"POST",headers:{
        "Content-Type":"application/json",
        Origin:"https://not-local.example",
      },
      body:JSON.stringify({enabled:true}),
    });
    assert.equal(hostile.status,403);
    const noHistoryOrigin=await read("/v1/history");
    assert.equal(noHistoryOrigin.status,403,
      "local history requires first-party Gold origin");
    const history=await (await read("/v1/history",{
      headers:{Origin:"http://localhost:3000"},
    })).json();
    assert.equal(history.version,"HFM_V4_BACKGROUND_HISTORY_V1");
    assert.equal(history.mode,"LOCAL_PAPER_OBSERVATIONS_NOT_TRADES");
    assert.equal(history.total,0);
    assert.deepEqual(history.events,[]);
    assert.match(history.warning,/jurnal.*rusak/i);
    const valid=await read("/v1/settings",{
      method:"POST",headers:{
        "Content-Type":"application/json",
        Origin:"http://localhost:3000",
      },body:JSON.stringify({enabled:true}),
    });
    assert.equal(valid.status,200);
    const status=await (await read("/v1/status")).json();
    assert.equal(status.enabled,true);
    assert.equal(status.mode,"LOCAL_PAPER_NO_BROKER_ORDERS");
    assert.equal(status.bridgeStatus,"WAIT","bridge absent must never show LIVE");
    assert.ok(status.journalWarning.includes("rusak"));
    assert.equal(status.recordedSignals,0);
    assert.equal(readFileSync(join(tmp,
      "gold-v4-background-paper-signals.json"),"utf8"),
      "{corrupted-paper-journal",
      "damaged local log must not be silently overwritten");
    const file=join(tmp,"gold-v4-background-settings.json");
    assert.equal(existsSync(file),true);
    assert.equal(JSON.parse(readFileSync(file,"utf8")).enabled,true);
  }finally{
    child.kill();
    await Promise.race([
      new Promise(resolveDone=>child.once("exit",resolveDone)),
      new Promise(resolveDone=>setTimeout(resolveDone,2000)),
    ]);
    rmSync(tmp,{recursive:true,force:true});
  }
});
