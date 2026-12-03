import { NextRequest,NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { fetchIdxDailyCandles,MarketDataError } from "@/lib/eodhd-provider";
import {
  pickIdxWatchlistTargets,summarizeIdxWatchlistCandle,
  MAX_AUTO_SCAN_STOCKS,type WatchlistAutoScanSummary,
} from "@/lib/watchlist-auto-scanner";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"} as const;
const json=(payload:unknown,status=200)=>NextResponse.json(payload,{status,headers});

export type ScanRow=
  | {ok:true;symbol:string;summary:WatchlistAutoScanSummary}
  | {ok:false;symbol:string;code:string;message:string};

async function scanOne(symbol:string,now:Date):Promise<ScanRow>{
  try {
    const candles=await fetchIdxDailyCandles(symbol);
    return {ok:true,symbol,summary:summarizeIdxWatchlistCandle(symbol,candles,now)};
  }catch(e){
    if(e instanceof MarketDataError)
      return {ok:false,symbol,code:e.code,message:e.message};
    return {ok:false,symbol,code:"ANALYSIS_UNAVAILABLE",
      message:"Data EOD tidak dapat dianalisis saat ini."};
  }
}

export async function GET(){
  return json({ok:false,code:"METHOD_NOT_ALLOWED",
    message:"Scanner berjalan hanya ketika pengguna menekan tombol Scan melalui POST."},405);
}

export async function POST(req:NextRequest) {
  // Browser-triggered only; no arbitrary ticker input and no prefetch GET.
  const origin=req.headers.get("origin");
  if(origin&&origin!==req.nextUrl.origin) {
    return json({ok:false,code:"INVALID_ORIGIN",
      message:"Permintaan lintas situs tidak diizinkan."},403);
  }
  try{
    const supabase=await createClient();
    const {data:auth,error:authError}=await supabase.auth.getUser();
    if(authError||!auth.user)
      return json({ok:false,code:"AUTH_REQUIRED",
        message:"Silakan masuk ke akun dahulu."},401);
    // Only read personal symbols owned by current user; RLS is a second barrier.
    const {data,error}=await supabase.from("app_settings")
      .select("setting_value")
      .eq("user_id",auth.user.id)
      .eq("setting_key","personal_symbols_v1").maybeSingle();
    if(error)throw Error("Watchlist tidak bisa dibaca.");
    const targets=pickIdxWatchlistTargets(data?.setting_value);
    if(targets.length===0){
      return json({ok:true,scannedAt:new Date().toISOString(),rows:[],
        source:"EODHD",maxPerClick:MAX_AUTO_SCAN_STOCKS,
        message:"Tidak ada saham BEI valid dalam watchlist. Tambahkan saham seperti BBCA.JK."});
    }
    const now=new Date();
    const rows:ScanRow[]=[];
    // At most 2 concurrent EODHD provider calls per user-triggered run.
    for(let i=0;i<targets.length;i+=2){
      const batch=await Promise.all(targets.slice(i,i+2).map(symbol=>scanOne(symbol,now)));
      rows.push(...batch);
    }
    return json({
      ok:true,scannedAt:now.toISOString(),rows,source:"EODHD",
      maxPerClick:MAX_AUTO_SCAN_STOCKS,watchlistHadMore:targets.length===MAX_AUTO_SCAN_STOCKS,
      notes:[
        "Manual sekali klik; memindai maksimum lima ticker BEI milik watchlist tanpa CSV.",
        "Data EODHD adalah candle historis harian, bukan broker quote streaming.",
        "SELL saham hanya exit dari saham milik sendiri, bukan membuka short.",
        "Skenario BUY/SELL adalah pemantauan breakout, bukan order atau probabilitas kemenangan.",
      ],
    });
  }catch{
    return json({ok:false,code:"SCANNER_UNAVAILABLE",
      message:"Pemindaian watchlist tidak tersedia. Periksa autentikasi dan koneksi Supabase."},503);
  }
}
