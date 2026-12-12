import { NextRequest,NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { MarketDataError } from "@/lib/eodhd-provider";
import {
  fetchGoldHourlyCandles,fetchGoldDelayedQuote,
  type GoldQuoteSnapshot,
} from "@/lib/gold-intraday-provider";
import {
  analyzeGoldRetest,validateBrokerGoldQuote,
  type GoldBrokerInput,
} from "@/lib/gold-intraday-retest";
import {loadOfficialMacroCalendar} from "@/lib/official-macro-calendar";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const h={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"} as const;
const json=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:h});

async function isAuthorized(){
  const supabase=await createClient();
  const {data,error}=await supabase.auth.getUser();
  return !error&&Boolean(data.user);
}
async function compute(quote:GoldQuoteSnapshot,now:Date){
  const [bars,calendar]=await Promise.all([
    fetchGoldHourlyCandles(undefined,fetch,now),
    loadOfficialMacroCalendar(now),
  ]);
  const technical=analyzeGoldRetest(bars,quote,now);
  const macroPass=calendar.status==="AVAILABLE"&&calendar.risk==="MONITOR";
  return {
    ok:true,
    version:"XAUUSD_RETEST_RESPONSE_V1",
    mode:quote.source==="USER_ENTERED_BROKER_UNVERIFIED"
      ?"MANUAL_QUOTE_UNVERIFIED":"EODHD_DELAYED_INDICATIVE",
    plan:technical,
    quote,
    macro:{
      status:calendar.status,risk:calendar.risk,
      checkedAt:calendar.checkedAt,
      blackoutEvents:calendar.blackoutEvents,
    },
    entryReady:false,
    blockingReasons:[
      ...(technical.decision==="WAIT"?technical.reasons:[]),
      ...(!macroPass?["Kalender CPI/NFP/PPI/FOMC tidak lengkap atau dalam blackout."]:[]),
      "Tidak ada konfirmasi live dari broker, validasi stop-level/spread/kontrak atau eksekusi order.",
    ],
    warnings:[
      "Sell Limit hanya di atas ask dan Buy Limit hanya di bawah bid; struktur H1 harus mendukung dan jarak maksimal 1% dari harga referensi.",
      "Kuotasi EODHD sekitar satu menit tertunda dan berbeda dari bid/ask broker. Bid/ask manual hanya input pengguna dan tidak diverifikasi server broker.",
      "Bukan perintah menempatkan order. Re-evaluasi setiap perubahan harga atau candle baru.",
    ],
  };
}
const errorResponse=(e:unknown)=>{
  if(e instanceof MarketDataError)
    return json({ok:false,code:e.code,message:e.message,
      note:"Tidak ada data intraday yang valid untuk menurunkan Entry SELL LIMIT atau BUY LIMIT terbaru."},
      e.status);
  return json({ok:false,code:"GOLD_INTRADAY_UNAVAILABLE",
    message:"Kalkulasi XAUUSD H1 tidak tersedia. Jangan gunakan level EOD lama untuk order saat ini."},503);
};

export async function GET(){
  try{
    if(!await isAuthorized())
      return json({ok:false,code:"AUTH_REQUIRED",message:"Silakan login dahulu."},401);
    const now=new Date();
    const quote=await fetchGoldDelayedQuote(undefined,fetch,now);
    return json(await compute(quote,now));
  }catch(e){return errorResponse(e);}
}

export async function POST(request:NextRequest){
  try{
    if(!await isAuthorized())
      return json({ok:false,code:"AUTH_REQUIRED",message:"Silakan login dahulu."},401);
    const origin=request.headers.get("origin");
    if(origin&&origin!==request.nextUrl.origin)
      return json({ok:false,code:"INVALID_ORIGIN",message:"Permintaan lintas situs ditolak."},403);
    if(Number(request.headers.get("content-length")??"0")>1200)
      return json({ok:false,code:"INVALID_INPUT",message:"JSON terlalu besar."},413);
    const body=await request.json() as unknown;
    if(!body||typeof body!=="object"||Array.isArray(body))
      return json({ok:false,code:"INVALID_INPUT",message:"Format bid/ask salah."},422);
    const obj=body as Record<string,unknown>;
    if(Object.keys(obj).some(x=>!["bid","ask","observedAt"].includes(x)))
      return json({ok:false,code:"INVALID_INPUT",message:"Hanya bid/ask/timestamp diterima."},422);
    const values:GoldBrokerInput={
      bid:typeof obj.bid==="number"?obj.bid:NaN,
      ask:typeof obj.ask==="number"?obj.ask:NaN,
      observedAt:typeof obj.observedAt==="string"?obj.observedAt:"",
    };
    let quote:GoldQuoteSnapshot;
    try{quote=validateBrokerGoldQuote(values,new Date());}
    catch(e){return json({ok:false,code:"INVALID_BROKER_QUOTE",
      message:e instanceof Error?e.message:"Quote broker tidak valid."},422);}
    return json(await compute(quote,new Date()));
  }catch(e){return errorResponse(e);}
}
