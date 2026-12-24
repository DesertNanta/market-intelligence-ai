import { NextRequest,NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  fetchIdxDailyCandles,fetchXauusdDailyCandles,MarketDataError,
} from "@/lib/eodhd-provider";
import { inspectCandleQuality } from "@/lib/eod-chart-quality";
import { inspectRecentSignalQuality } from "@/lib/recent-signal-quality";
import { generateConditionalEodPlan } from "@/lib/conditional-trade-plan";
import {
  signalPrefix,maximumSavedSignals,
  createSavedSignalSnapshot,readSavedSignalSnapshot,
  evaluateSavedSignalSnapshot,normalizeSignalTarget,signalKey,
  type SavedSignalSnapshot,type SignalAsset,
} from "@/lib/saved-signal-lifecycle";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"} as const;
const json=(payload:unknown,status=200)=>
  NextResponse.json(payload,{status,headers});
type DatabaseClient=Awaited<ReturnType<typeof createClient>>;
const keyParts=(key:string)=>{
  const match=/^signalmonitorv1:(IDX|XAUUSD):([A-Z0-9]{2,7}):(\d{4}-\d{2}-\d{2})$/.exec(key);
  if(!match)return null;
  try {
    if(signalKey(match[1] as SignalAsset,match[2],match[3])!==key)return null;
    return {market:match[1] as SignalAsset,symbol:match[2],key};
  }catch{return null;}
};
async function authorize() {
  const supabase=await createClient();
  const {data,error}=await supabase.auth.getUser();
  return {supabase,uid:!error?data.user?.id:null};
}
async function candlesFor(market:SignalAsset,symbol:string) {
  return market==="IDX" ? fetchIdxDailyCandles(symbol) : fetchXauusdDailyCandles();
}
async function findSaved(supabase:DatabaseClient,uid:string,key:string) {
  const {data,error}=await supabase.from("app_settings")
    .select("setting_value").eq("user_id",uid).eq("setting_key",key).maybeSingle();
  if(error)throw Error("Tidak dapat membaca snapshot akun.");
  return data?readSavedSignalSnapshot(data.setting_value):null;
}

export async function GET() {
  try {
    const {supabase,uid}=await authorize();
    if(!uid)return json({ok:false,code:"AUTH_REQUIRED",message:"Silakan login dahulu."},401);
    const {data,error}=await supabase.from("app_settings")
      .select("setting_value,setting_key,updated_at")
      .eq("user_id",uid).like("setting_key",signalPrefix+"%")
      .order("updated_at",{ascending:false}).limit(maximumSavedSignals);
    if(error)throw Error("Data riwayat sinyal tidak bisa dibaca.");
    const valid=(data??[]).map(row=>readSavedSignalSnapshot(row.setting_value))
      .filter((x):x is SavedSignalSnapshot=>x!==null);
    return json({ok:true,snapshots:valid,count:valid.length,
      warnings:[
        "Snapshot tersimpan per akun Supabase; belum ada worker yang memantau harga secara otomatis.",
        "Status evaluasi hanya diperbarui ketika pengguna menekan Periksa EOD berikutnya.",
        "Sentuhan TP tidak membuktikan fill atau keuntungan nyata.",
      ]});
  }catch {
    return json({ok:false,code:"SIGNAL_HISTORY_UNAVAILABLE",
      message:"Riwayat pribadi tidak dapat dibaca saat ini."},503);
  }
}

export async function POST(request:NextRequest) {
  const {supabase,uid}=await authorize();
  if(!uid)return json({ok:false,code:"AUTH_REQUIRED",message:"Silakan login dahulu."},401);
  let payload:Record<string,unknown>;
  try {
    if(Number(request.headers.get("content-length")??"0")>2048)
      return json({ok:false,code:"INVALID_INPUT",message:"Permintaan terlalu besar."},413);
    const parsed=await request.json() as unknown;
    if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))
      return json({ok:false,code:"INVALID_INPUT",message:"Format permintaan salah."},400);
    payload=parsed as Record<string,unknown>;
  }catch{return json({ok:false,code:"INVALID_INPUT",message:"JSON permintaan tidak valid."},400);}
  try {
    if(payload.action==="SAVE") {
      const target=normalizeSignalTarget(payload);
      if(!target)return json({ok:false,code:"INVALID_SYMBOL",
        message:"Gunakan ticker IDX resmi (misalnya BBCA) atau XAUUSD."},422);
      // Never accept plan, price, entry, SL or TP submitted by the browser.
      // Rebuild the plan using ONLY the authenticated server's genuine EODHD response.
      const candles=await candlesFor(target.market,target.symbol);
      const quality=inspectRecentSignalQuality(candles,inspectCandleQuality(candles));
      const plan=generateConditionalEodPlan(
        target.market,target.symbol,candles,quality.recent);
      let record:SavedSignalSnapshot;
      try{record=createSavedSignalSnapshot(plan);}catch{
        return json({ok:false,code:"NO_ACTIONABLE_SETUP",
          message:"Skenario WAIT atau data tidak valid tidak dapat disimpan sebagai sinyal BUY/SELL."},422);
      }
      const existing=await findSaved(supabase,uid,record.key);
      if(existing)return json({ok:true,snapshot:existing,existing:true});
      const {count,error:countError}=await supabase.from("app_settings")
        .select("setting_key",{count:"exact",head:true})
        .eq("user_id",uid).like("setting_key",signalPrefix+"%");
      if(countError)throw Error("Gagal memeriksa batas snapshot.");
      if((count??0)>=maximumSavedSignals)
        return json({ok:false,code:"SIGNAL_LIMIT_REACHED",
          message:"Maksimal 40 snapshot per akun. Hapus yang tidak diperlukan sebelum menyimpan."},409);
      const {error:writeError}=await supabase.from("app_settings").insert({
        user_id:uid,setting_key:record.key,setting_value:record,
      });
      if(writeError){
        // Concurrent same-day save: return original, never overwrite its plan.
        if(writeError.code==="23505"){
          const saved=await findSaved(supabase,uid,record.key);
          if(saved)return json({ok:true,snapshot:saved,existing:true});
        }
        throw Error("Gagal menyimpan snapshot.");
      }
      return json({ok:true,snapshot:record,existing:false},201);
    }
    if(payload.action==="REVIEW") {
      const key=typeof payload.key==="string"?keyParts(payload.key):null;
      if(!key)return json({ok:false,code:"INVALID_KEY",message:"Identitas sinyal salah."},422);
      const current=await findSaved(supabase,uid,key.key);
      if(!current)return json({ok:false,code:"SIGNAL_NOT_FOUND",message:"Sinyal tidak ditemukan."},404);
      const elapsed=current.lastCheckedAt?Date.now()-Date.parse(current.lastCheckedAt):Infinity;
      if(Number.isFinite(elapsed)&&elapsed>=0&&elapsed<15*60_000)
        return json({ok:true,snapshot:current,recentlyChecked:true});
      const candles=await candlesFor(current.market,current.symbol);
      const updated=evaluateSavedSignalSnapshot(current,candles);
      const {error:writeError}=await supabase.from("app_settings").update({
        setting_value:updated,
      }).eq("user_id",uid).eq("setting_key",key.key);
      if(writeError)throw Error("Gagal memperbarui evaluasi sinyal.");
      return json({ok:true,snapshot:updated,recentlyChecked:false});
    }
    return json({ok:false,code:"INVALID_ACTION",message:"Aksi tidak dikenal."},400);
  }catch(error){
    if(error instanceof MarketDataError)
      return json({ok:false,code:error.code,message:error.message},error.status);
    return json({ok:false,code:"SIGNAL_STORAGE_UNAVAILABLE",
      message:"Sinyal tidak dapat disimpan/diperiksa saat ini. Tidak ada transaksi yang dibuat."},503);
  }
}

export async function DELETE(request:NextRequest) {
  const {supabase,uid}=await authorize();
  if(!uid)return json({ok:false,code:"AUTH_REQUIRED",message:"Silakan login dahulu."},401);
  const key=request.nextUrl.searchParams.get("key")??"";
  if(!keyParts(key))return json({ok:false,code:"INVALID_KEY",message:"Identitas sinyal salah."},422);
  const {error}=await supabase.from("app_settings").delete()
    .eq("user_id",uid).eq("setting_key",key);
  if(error)return json({ok:false,code:"SIGNAL_DELETE_FAILED",
    message:"Tidak dapat menghapus snapshot."},503);
  return json({ok:true,deleted:true});
}
