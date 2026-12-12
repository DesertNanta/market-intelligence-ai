import {NextRequest,NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {verifyIdxDiscoveryCache} from "@/lib/idx-discovery-cache";
import {selectIdxTechnicalWatch} from "@/lib/idx-discovery-diagnostics";
import {evaluateIdxFundamentals,fetchIdxFundamentals,unavailableIdxFundamentals} from "@/lib/idx-fundamentals";
import {MarketDataError} from "@/lib/eodhd-provider";
import {
  IDX_WATCH_FUNDAMENTAL_KEY_PREFIX,
  signIdxWatchFundamentalAudit,verifyIdxWatchFundamentalAudit,
  type WatchFundamentalAudit,
} from "@/lib/idx-watch-fundamental-cache";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"} as const;
const json=(value:unknown,status=200)=>NextResponse.json(value,{status,headers});
const discoveryKey="idx_auto_recommendations_v4_price_floor";

/** A manual-only research check; never adds or alters a BUY recommendation. */
export async function POST(request:NextRequest){
  const origin=request.headers.get("origin");
  if(!origin||origin!==request.nextUrl.origin)
    return json({ok:false,code:"ORIGIN_MISMATCH",message:"Permintaan harus berasal dari dashboard."},403);
  if(!request.headers.get("content-type")?.startsWith("application/json"))
    return json({ok:false,code:"BAD_REQUEST",message:"Format permintaan tidak valid."},415);
  const bodyLength=Number(request.headers.get("content-length")??0);
  if(!Number.isFinite(bodyLength)||bodyLength>256)
    return json({ok:false,code:"BAD_REQUEST",message:"Permintaan terlalu besar."},413);
  let symbol:string;
  try{
    const body:unknown=await request.json();
    if(!body||typeof body!=="object"||Array.isArray(body)||
      typeof (body as {symbol?:unknown}).symbol!=="string")
      throw Error("symbol");
    symbol=(body as {symbol:string}).symbol;
    if(!/^[A-Z0-9]{2,7}$/.test(symbol))throw Error("symbol");
  }catch{
    return json({ok:false,code:"INVALID_QUERY",message:"Kode saham BEI tidak valid."},422);
  }

  const client=await createClient();
  const {data:{user},error:authError}=await client.auth.getUser();
  if(authError||!user)
    return json({ok:false,code:"AUTH_REQUIRED",message:"Login diperlukan."},401);
  const uid=user.id,secret=process.env.EODHD_API_TOKEN;
  if(!secret||secret==="demo")
    return json({ok:false,code:"PROVIDER_NOT_CONFIGURED",message:"EODHD belum dikonfigurasi."},503);

  // Do not allow arbitrary ticker requests, including valid IDX codes.
  // Only the currently signed discovery result's top-3 WATCH candidates.
  const {data:discoveryRow,error:discoveryError}=await client.from("app_settings")
    .select("setting_value").eq("user_id",uid).eq("setting_key",discoveryKey).maybeSingle();
  if(discoveryError)
    return json({ok:false,code:"CACHE_UNAVAILABLE",message:"Cache penemuan saham tidak dapat diperiksa."},503);
  const snapshot=verifyIdxDiscoveryCache(discoveryRow?.setting_value,uid,secret);
  if(!snapshot)
    return json({ok:false,code:"SCAN_EXPIRED",message:"Perbarui daftar saham terlebih dahulu; hasil screener yang sah tidak lagi segar."},409);
  const watched=selectIdxTechnicalWatch(snapshot.candidates);
  if(!watched.some(item=>item.symbol===symbol))
    return json({ok:false,code:"NOT_WATCH_CANDIDATE",message:"Saham ini tidak termasuk kandidat WATCH pada hasil screener sekarang."},403);

  // User-owned RLS record is untrusted without HMAC. Replayed/fake PASS
  // is rejected even when written by the owner of the settings row.
  const cacheKey=IDX_WATCH_FUNDAMENTAL_KEY_PREFIX+symbol;
  const {data:cached,error:cacheError}=await client.from("app_settings")
    .select("setting_value").eq("user_id",uid).eq("setting_key",cacheKey).maybeSingle();
  if(cacheError)
    return json({ok:false,code:"CACHE_UNAVAILABLE",message:"Cache fundamental tidak dapat diperiksa."},503);
  const previous=verifyIdxWatchFundamentalAudit(cached?.setting_value,symbol,uid,secret);
  if(previous)return json({ok:true,cached:true,data:previous,decision:"WAIT"});

  let evaluation;
  try{
    const raw=await fetchIdxFundamentals(symbol,secret);
    evaluation=evaluateIdxFundamentals(raw,new Date(),symbol);
  }catch(error){
    evaluation=unavailableIdxFundamentals(error instanceof MarketDataError
      ?error.message:"Fundamental provider tidak dapat diverifikasi.");
  }
  const result:WatchFundamentalAudit={
    symbol,checkedAtUTC:new Date().toISOString(),fundamental:evaluation,
  };
  const envelope=signIdxWatchFundamentalAudit(result,uid,secret);
  const {error:writeError}=await client.from("app_settings").upsert({
    user_id:uid,setting_key:cacheKey,setting_value:envelope,
  },{onConflict:"user_id,setting_key"});
  return json({ok:true,cached:false,
    persistence:writeError?"NOT_SAVED":"SAVED",
    data:result,decision:"WAIT"});
}
