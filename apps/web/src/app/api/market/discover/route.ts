import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { fetchIdxDailyCandles,MarketDataError } from "@/lib/eodhd-provider";
import {fetchIdxFundamentals,evaluateIdxFundamentals,unavailableIdxFundamentals} from "@/lib/idx-fundamentals";
import {
  discoverIdxUniverse,type DiscoveryUniverse,
} from "@/lib/idx-market-discovery";
import {
  rankIdxCandidate,selectIdxBuyCandidates,type RankedIdxCandidate,
} from "@/lib/idx-market-recommendations";
import {signIdxDiscoveryCache,verifyIdxDiscoveryCache} from "@/lib/idx-discovery-cache";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"} as const;
const json=(x:unknown,status=200)=>NextResponse.json(x,{status,headers});
// app_settings is user-writable: only accept HMAC-signed SERVER-produced
// snapshots, bound to the authenticated user and current private EODHD key.
// Change policy => invalidate prior signed snapshots that applied Rp5,000 cap.
const cacheKey="idx_auto_recommendations_v5_support_only";
type CandidateError={symbol:string;code:string;message:string};
export type AutomaticIdxDiscoveryResponse={
  version:"IDX_AUTODISCOVERY_V2";
  generatedAt:string;
  mode:DiscoveryUniverse["mode"];
  coverageNote:string;
  source:DiscoveryUniverse["source"];
  providerCreditsPerDiscovery:number;
  priceHistoryRequests:number;
  fundamentalRequests:number;
  candidateUniverseCount:number;
  testedCount:number;
  candidates:RankedIdxCandidate[];
  topBuys:RankedIdxCandidate[];
  funnel:{
    universeSelected:number;historyAnalyzed:number;
    technicalEligible:number;fundamentalsPassed:number;
    fundamentalsUnavailable:number;finalEligible:number;
    shortlisted:number;
  };
  errors:CandidateError[];
  notes:string[];
};
export async function GET(request:NextRequest){
  // Reading the precomputed signed snapshot must NEVER trigger paid discovery.
  // The on-open Market Pulse uses this path; explicit screener requests use normal GET.
  const cachedOnly=request.nextUrl.searchParams.get("mode")==="cache";
  let client:Awaited<ReturnType<typeof createClient>>;
  let uid:string;
  try{
    client=await createClient();
    const {data,error}=await client.auth.getUser();
    if(error||!data.user)
      return json({ok:false,code:"AUTH_REQUIRED",message:"Login diperlukan."},401);
    uid=data.user.id;
  }catch{
    return json({ok:false,code:"AUTH_REQUIRED",message:"Login diperlukan."},401);
  }
  try{
    // Per-user RLS, server-side TTL to limit paid screener/price-history calls
    // even when users refresh the recommendations page.
    const {data:cached,error:readError}=await client.from("app_settings")
      .select("setting_value")
      .eq("user_id",uid).eq("setting_key",cacheKey).maybeSingle();
    if(readError)throw Error("Supabase tidak dapat membaca cache rekomendasi.");
    const previous=verifyIdxDiscoveryCache(cached?.setting_value,uid,
      process.env.EODHD_API_TOKEN,Date.now());
    if(previous)return json({ok:true,cached:true,data:previous});
    if(cachedOnly)return json({ok:false,code:"SCAN_NOT_RUN",
      message:"Belum ada hasil screener BEI tersimpan. Buka menu Saham BEI dan jalankan screener secara manual; pencarian kode saham tetap dapat digunakan."},404);

    const universe=await discoverIdxUniverse();
    const rows:RankedIdxCandidate[]=[];
    const errors:CandidateError[]=[];
    let priceHistoryRequests=0;
    const now=new Date();
    const selected=universe.candidates.slice(0,8);
    // Bounded parallelism avoids 20 simultaneous EODHD requests.
    for(let index=0;index<selected.length;index+=2){
      priceHistoryRequests+=selected.slice(index,index+2).length;
      const batch=await Promise.all(selected.slice(index,index+2).map(async candidate=>{
        try {
          const candles=await fetchIdxDailyCandles(candidate.symbol);
          return {ok:true as const,result:rankIdxCandidate(candidate,candles,now)};
        }catch(error){
          const reason=error instanceof MarketDataError
            ?{code:error.code,message:error.message}
            :{code:"DATA_UNUSABLE",message:"Riwayat EOD tidak dapat diverifikasi."};
          return {ok:false as const,error:{symbol:candidate.symbol,...reason}};
        }
      }));
      for(const result of batch){
        if(result.ok)rows.push(result.result);
        else errors.push(result.error);
      }
      if(errors.some(e=>e.code==="PROVIDER_QUOTA"))break;
    }
    const technicalEligibleCount=rows.filter(row=>row.eligibleBuy).length;
    let fundamentalRequests=0;
    // A price/volume BUY candidate is NOT published as fundamental-qualified
    // before real, positive financial statements have been checked.
    for(const item of rows.filter(row=>row.eligibleBuy)){
      try{
        fundamentalRequests++;
        const financials=await fetchIdxFundamentals(item.symbol);
        item.fundamentals=evaluateIdxFundamentals(financials,now,item.symbol);
      }catch(error){
        const description=error instanceof MarketDataError
          ?error.message:"Fundamental dari vendor tidak dapat diverifikasi.";
        item.fundamentals=unavailableIdxFundamentals(description);
        if(error instanceof MarketDataError&&error.code==="PROVIDER_QUOTA"){
          // Don't silently use older saved fundamentals after a quota failure.
          item.eligibleBuy=false;
          item.eligibilityReasons.push("Fundamental tidak tersedia karena kuota provider.");
          break;
        }
      }
      if(item.fundamentals.status!=="PASS"){
        item.eligibleBuy=false;
        item.eligibilityReasons.push(...item.fundamentals.reasons);
      }
    }
    // Any unverified name remains excluded from the final BUY shortlist.
    for(const item of rows){
      if(item.eligibleBuy&&item.fundamentals?.status!=="PASS"){
        item.eligibleBuy=false;
        item.fundamentals=unavailableIdxFundamentals("Fundamental belum dapat diverifikasi.");
        item.eligibilityReasons.push("Fundamental wajib ada sebelum menjadi kandidat BUY.");
      }
    }
    const topBuys=selectIdxBuyCandidates(rows);
    const response:AutomaticIdxDiscoveryResponse={
      version:"IDX_AUTODISCOVERY_V2",generatedAt:now.toISOString(),
      mode:universe.mode,source:universe.source,coverageNote:universe.coverageNote,
      providerCreditsPerDiscovery:universe.providerCreditsPerDiscovery,
      priceHistoryRequests,fundamentalRequests,
      candidateUniverseCount:universe.candidateUniverseCount,
      testedCount:rows.length,
      candidates:rows,topBuys,errors,
      funnel:{
        universeSelected:selected.length,historyAnalyzed:rows.length,
        technicalEligible:technicalEligibleCount,
        fundamentalsPassed:rows.filter(row=>row.fundamentals?.status==="PASS").length,
        fundamentalsUnavailable:rows.filter(row=>row.fundamentals?.status==="UNAVAILABLE").length,
        finalEligible:rows.filter(row=>row.eligibleBuy).length,
        shortlisted:topBuys.length,
      },
      notes:[
        "Kandidat BUY hanya pada support kuat di BAWAH penutupan EOD; menunggu pullback dan konfirmasi pantulan. BUKAN order broker.",
        "Skor 0–100 adalah heuristik pemeringkatan lokal dari EMA/RSI/volume/liquiditas dan tidak dilatih dengan hasil transaksi.",
        "Screener memfilter penutupan di atas Rp50 tanpa batas maksimum harga serta aktivitas volume, kemudian semua kandidat final harus lolos dua tahun laba, ROE, EPS, margin dan P/E dari API fundamental asli.",
        "Laba dan valuasi dinilai heuristik dengan laporan tahunan; tidak setara riset mendalam, koreksi corporate action dan rekomendasi finansial personal.",
        "Pencarian awal mengambil maksimal 8 saham dan menampilkan sampai 5 kandidat. Tanpa support valid hasil WAIT. Ini bukan pemeriksaan seluruh BEI.",
        "Chart pihak ketiga memiliki sumber dan latensi terpisah dari EODHD; harga dapat berbeda.",
        "Jika tidak ada saham yang memenuhi semua syarat, daftar kosong adalah hasil yang benar (WAIT pasar sampel).",
        "Cache per akun dibatasi 30 menit dan ditandatangani server agar isi setting yang diubah lewat browser tidak menyamar sebagai Fundamental PASS.",
      ],
    };
    // User-writable app_settings cannot be a trusted source of BUY results.
    // Sign with server-only token; token itself is never persisted or returned.
    const signed=signIdxDiscoveryCache(response,uid,process.env.EODHD_API_TOKEN??"");
    const {error:writeError}=await client.from("app_settings").upsert({
      user_id:uid,setting_key:cacheKey,setting_value:signed,
    },{onConflict:"user_id,setting_key"});
    if(writeError){
      // Still show a genuine result, but explicitly report that cache failed.
      return json({ok:true,cached:false,persistence:"NOT_SAVED",data:response});
    }
    return json({ok:true,cached:false,persistence:"SAVED",data:response});
  }catch(error){
    if(error instanceof MarketDataError)
      return json({ok:false,code:error.code,message:error.message},error.status);
    return json({ok:false,code:"DISCOVERY_UNAVAILABLE",
      message:"Kandidat pasar belum dapat dihitung dari EODHD/Supabase. Tidak ada rekomendasi simulasi."},503);
  }
}
