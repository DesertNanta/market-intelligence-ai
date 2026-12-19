/**
 * Bounded daily BEI research from the user's EXISTING EODHD entitlement.
 * Runs at most six EOD histories and three fundamental requests per scheduled
 * evaluation. Never manufactures a BUY when required feeds are unavailable.
 * This is after-market END-OF-DAY research, not an executable broker quote.
 */
import {discoverIdxUniverse} from "./idx-market-discovery.ts";
import {fetchIdxDailyCandles,MarketDataError} from "./eodhd-provider.ts";
import {fetchIdxFundamentals,evaluateIdxFundamentals,
  unavailableIdxFundamentals} from "./idx-fundamentals.ts";
import {rankIdxCandidate,selectIdxBuyCandidates,
  type RankedIdxCandidate} from "./idx-market-recommendations.ts";

export type CloudIdxCandidate={
  symbol:string;name:string;sector:string|null;score:number;
  date:string;close:number;entry:number;stopLoss:number;takeProfit1:number;
  rsi14:number|null;rvol20:number|null;
  turnover20IDR:number|null;roePercent:number|null;peTrailing:number|null;
};
export type CloudIdxReport={
  version:"IDX_DAILY_CLOUD_V1";
  source:"EODHD";
  generatedAt:string;
  status:"READY"|"WAIT"|"PARTIAL"|"UNAVAILABLE";
  mode:"EODHD_SCREENER"|"CURATED_IDX_SAMPLE"|"NONE";
  scope:string;
  selected:number;analyzed:number;technicallyEligible:number;
  fundamentallyPassed:number;fundamentalsRequested:number;
  errors:number;
  topCandidates:CloudIdxCandidate[];
  note:string;
};
export type IdxScanDependencies={
  discover:typeof discoverIdxUniverse;
  candles:typeof fetchIdxDailyCandles;
  fundamentals:typeof fetchIdxFundamentals;
};
const defaultDeps:IdxScanDependencies={
  discover:discoverIdxUniverse,
  candles:fetchIdxDailyCandles,
  fundamentals:fetchIdxFundamentals,
};
const conservative=(time:Date,status:CloudIdxReport["status"],note:string):CloudIdxReport=>({
  version:"IDX_DAILY_CLOUD_V1",source:"EODHD",generatedAt:time.toISOString(),
  status,mode:"NONE",scope:"Belum ada cakupan saham terverifikasi.",
  selected:0,analyzed:0,technicallyEligible:0,fundamentallyPassed:0,
  fundamentalsRequested:0,errors:0,topCandidates:[],note,
});
function compact(item:RankedIdxCandidate):CloudIdxCandidate{
  const s=item.summary;
  if(!item.eligibleBuy||item.fundamentals?.status!=="PASS"||
    s.decision!=="BUY"||s.entry===null||s.stopLoss===null||
    s.takeProfit1===null||s.close<=50||
    s.recentQuality!=="NO_FLAGS"||s.staleByCalendarDays||
    !(s.stopLoss<s.entry&&s.entry<s.takeProfit1&&
      s.entry<s.close&&s.entry>=s.close*0.92))
    throw new Error("IDX daily candidate has unverified prices or fundamentals");
  return {symbol:item.symbol,name:item.name.slice(0,100),
    sector:item.sector?.slice(0,70)??null,score:item.score,
    date:s.lastTradingDate,close:s.close,entry:s.entry,stopLoss:s.stopLoss,
    takeProfit1:s.takeProfit1,rsi14:s.rsi14,rvol20:s.relativeVolume20,
    turnover20IDR:item.estimated20DayTurnoverIdr,
    roePercent:item.fundamentals.roePercent,
    peTrailing:item.fundamentals.peTrailing};
}
/** All dependencies are injectable so testing never requires live or paid API. */
export async function calculateCloudIdxDailyResearch(
  now:Date=new Date(),
  deps:IdxScanDependencies=defaultDeps,
):Promise<CloudIdxReport>{
  if(!Number.isFinite(now.getTime()))throw Error("Invalid daily evaluation clock");
  let universe:Awaited<ReturnType<typeof discoverIdxUniverse>>;
  try{universe=await deps.discover();}
  catch(e){return conservative(now,"UNAVAILABLE",
    e instanceof MarketDataError&&e.code==="PROVIDER_QUOTA"
      ?"Kuota penyedia EODHD tercapai. Tidak ada daftar BUY.": 
      "EODHD Screener tidak dapat diverifikasi. Tidak ada daftar BUY.");}
  const selected=universe.candidates.slice(0,6);
  const report:CloudIdxReport={
    ...conservative(now,"WAIT","Tidak ada kandidat yang lolos seluruh filter."),
    mode:universe.mode,scope:universe.coverageNote,
    selected:selected.length,
  };
  if(!selected.length)return report;

  const rows:RankedIdxCandidate[]=[];
  let failures=0;
  let providerQuota=false;
  // Three simultaneous EOD requests maximum, no uncontrolled all-market scan.
  for(let index=0;index<selected.length;index+=3){
    const batch=await Promise.all(selected.slice(index,index+3).map(async candidate=>{
      try{
        const candles=await deps.candles(candidate.symbol);
        return {ok:true as const,item:rankIdxCandidate(candidate,candles,now)};
      }catch(e){
        return {ok:false as const,quota:e instanceof MarketDataError&&
          e.code==="PROVIDER_QUOTA"};
      }
    }));
    for(const result of batch){
      if(result.ok)rows.push(result.item);
      else{failures++;providerQuota ||= result.quota;}
    }
    if(providerQuota)break;
  }
  report.analyzed=rows.length;
  report.technicallyEligible=rows.filter(r=>r.eligibleBuy).length;
  report.errors=failures;
  // Hard cap three fundamentals requests per daily run; if more technical
  // setups qualify, extra setups remain WAIT rather than claiming PASS.
  const potential=rows.filter(r=>r.eligibleBuy)
    .sort((a,b)=>b.score-a.score||a.symbol.localeCompare(b.symbol));
  const financials=await Promise.all(potential.slice(0,3).map(async item=>{
    try{
      const payload=await deps.fundamentals(item.symbol);
      return {item,result:evaluateIdxFundamentals(payload,now,item.symbol)};
    }catch(e){
      if(e instanceof MarketDataError&&e.code==="PROVIDER_QUOTA")providerQuota=true;
      return {item,result:unavailableIdxFundamentals("Fundamental EODHD tidak terverifikasi.")};
    }
  }));
  report.fundamentalsRequested=financials.length;
  for(const {item,result} of financials){
    item.fundamentals=result;
    if(result.status!=="PASS"){
      item.eligibleBuy=false;
      item.eligibilityReasons.push("Fundamental wajib terverifikasi PASS.");
    }else report.fundamentallyPassed++;
  }
  for(const item of potential.slice(3))item.eligibleBuy=false;
  // A partial provider/quota response must never publish any BUY shortlist.
  if(providerQuota||failures>0){
    report.status="PARTIAL";
    report.note=providerQuota
      ?"Salah satu permintaan EODHD terkena batas kuota. Hasil otomatis WAIT."
      :"Sebagian data saham gagal divalidasi. Tidak ada kandidat BUY dipublikasikan.";
    return report;
  }
  report.topCandidates=selectIdxBuyCandidates(rows,3).map(compact);
  report.status=report.topCandidates.length?"READY":"WAIT";
  report.note=report.status==="READY"?
    "Kandidat BUY EOD bersyarat, wajib validasi broker, sesi, berita dan manajemen risiko. Bukan harga live atau jaminan hasil.":
    "Tidak ada saham yang memenuhi persyaratan EOD dan fundamental pada enam saham yang diperiksa.";
  return report;
}
