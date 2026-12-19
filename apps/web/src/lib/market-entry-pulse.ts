/**
 * Deterministic, fail-closed market research pulses for the mobile landing.
 * These are CONDITIONAL watchlists, never broker-executable orders.
 * Actual values only originate in existing server-verified EODHD routes.
 */
export type Pulse={
  status:"WATCH_BUY"|"WATCH_SELL"|"WAIT";
  label:string;reason:string;source:string;asOf:string|null;
  symbol:string|null;reference:number|null;validUntil:string|null;
  entry:number|null;stopLoss:number|null;takeProfit1:number|null;
  takeProfit2:number|null;score:number|null;
  entryReady:false;automaticOrders:false;
};
const record=(v:unknown):v is Record<string,unknown>=>
  !!v&&typeof v==="object"&&!Array.isArray(v);
const str=(v:unknown):string|null=>typeof v==="string"?v:null;
const num=(v:unknown):number|null=>typeof v==="number"&&Number.isFinite(v)?v:null;
const timestamp=(v:unknown):number=>{
  const s=str(v);return s?Date.parse(s):NaN;
};
const age=(v:unknown,now:Date,maxMs:number):boolean=>{
  const t=timestamp(v),delta=now.getTime()-t;
  return Number.isFinite(t)&&delta>=-30_000&&delta<=maxMs;
};
const waiting=(reason:string,source:string):Pulse=>({
  status:"WAIT",label:"WAIT",reason,source,asOf:null,symbol:null,
  reference:null,validUntil:null,entry:null,stopLoss:null,takeProfit1:null,takeProfit2:null,
  score:null,entryReady:false,automaticOrders:false,
});
const prices=(direction:"BUY"|"SELL",entry:number,sl:number,tp:number)=>
  entry>0&&sl>0&&tp>0&&
  (direction==="BUY"?(sl<entry&&entry<tp):(sl>entry&&entry>tp));

export function evaluateGoldEntryPulse(
  raw:unknown,news:unknown,now:Date=new Date(),
):Pulse{
  const source="EODHD Forex H1 · indicative (bukan HFM)";
  if(!record(raw)||raw.ok!==true||raw.entryReady!==false||
    !record(raw.quote)||!record(raw.plan)||!record(raw.macro))
    return waiting("Belum tersedia data kuotasi dan candle H1 yang sah.",source);
  const plan=raw.plan,q=raw.quote,macro=raw.macro;
  const direction=plan.decision;
  const reason=str((Array.isArray(plan.reasons)?plan.reasons:[])[0])??
    "Tidak ada retest terkonfirmasi pada candle H1.";
  if(direction!=="BUY"&&direction!=="SELL")
    return waiting(reason,source);
  if(plan.status!=="INDICATIVE_ONLY"||
    raw.mode!=="EODHD_DELAYED_INDICATIVE"||
    !age(q.asOf,now,180_000)||!age(plan.lastCompletedH1,now,4*3600_000)||
    !age(plan.priceAsOf,now,180_000)||
    !Number.isFinite(timestamp(plan.expiresAt))||
    timestamp(plan.expiresAt)<=now.getTime()||
    timestamp(plan.expiresAt)>now.getTime()+5*60_000||
    macro.status!=="AVAILABLE"||macro.risk!=="MONITOR")
    return waiting("Quote/H1 kedaluwarsa, mode data tidak valid, atau kalender makro belum aman.",source);
  // An independent, up-to-date high-impact official calendar is required.
  // Outages of one official agency must NOT be treated as a quiet window.
  // Narrow the nested payload before reading fields. Vercel production
  // TypeScript may otherwise infer `news.data` as unknown.
  const payload=record(news)?news.data:null;
  const hub=record(news)&&news.ok===true&&record(payload)?payload:null;
  const sources=hub&&record(hub.officialSourceHealth)?
    hub.officialSourceHealth:null;
  if(!hub||hub.officialCalendarStatus!=="AVAILABLE"||
    !age(hub.checkedAtUTC,now,20*60_000)||
    !sources||
    ["bls","fed","bea","census"].some(k=>sources[k]!=="AVAILABLE")||
    !Array.isArray(hub.events))
    return waiting("Kalendar high-impact belum lengkap: tidak ada izin entry dari berita yang belum terpantau.",source);
  const blackout=hub.events.some(e=>{
    if(!record(e))return true;
    const when=timestamp(e.releaseAtUTC);
    if(!Number.isFinite(when))return false;
    const diff=now.getTime()-when;
    // Treat even provider-only nearby high-impact events as possible risk.
    return e.allDayEastern===true?
      e.kind==="FOMC"&&e.phase==="BLACKOUT":
      diff>=-30*60_000&&diff<=45*60_000;
  });
  if(blackout)return waiting("NEWS BLACKOUT atau jadwal provider high-impact berdekatan.",source);
  const reference=num(q.last),entry=num(plan.entry),sl=num(plan.stopLoss),
    tp1=num(plan.takeProfit1),tp2=num(plan.takeProfit2);
  if(reference===null||reference<=0||entry===null||sl===null||
    tp1===null||tp2===null||!prices(direction,entry,sl,tp1)||
    (direction==="BUY"?tp2<=tp1:tp2>=tp1)||
    Math.abs(entry/reference-1)>0.01||
    ((direction==="BUY"&&plan.orderType!=="BUY_LIMIT")||
      (direction==="SELL"&&plan.orderType!=="SELL_LIMIT")))
    return waiting("Level pending dan risiko tidak membentuk setup yang valid dekat harga referensi.",source);
  return {
    status:direction==="BUY"?"WATCH_BUY":"WATCH_SELL",
    label:direction==="BUY"?"WATCH BUY LIMIT":"WATCH SELL LIMIT",
    reason:"Retest H1 lolos indikator dan kalender yang terhubung. Tetap wajib konfirmasi broker, spread, candle dan news tak terjadwal.",
    source,asOf:str(q.asOf),symbol:"XAUUSD",reference,validUntil:str(plan.expiresAt),
    entry,stopLoss:sl,takeProfit1:tp1,takeProfit2:tp2,score:null,
    entryReady:false,automaticOrders:false,
  };
}

export function evaluateIdxEntryPulse(
  raw:unknown,now:Date=new Date(),mode:"DISCOVERY"|"DAILY"="DISCOVERY",
):Pulse{
  const source="EODHD BEI · penutupan, bukan orderbook live";
  if(!record(raw))return waiting("Belum ada laporan saham terverifikasi.",source);
  let list:unknown[];
  let asOf:unknown;
  if(mode==="DAILY"){
    if(raw.status!=="READY"||!Array.isArray(raw.topCandidates))
      return waiting("Scanner harian belum aktif, tidak lengkap, atau tidak memiliki kandidat.",source);
    list=raw.topCandidates;asOf=raw.generatedAt;
    if(!age(asOf,now,96*3600_000))
      return waiting("Snapshot scanner BEI tidak segar.",source);
  }else{
    if(raw.version!=="IDX_AUTODISCOVERY_V2"||!Array.isArray(raw.topBuys)||
      !age(raw.generatedAt,now,30*60_000)||!Array.isArray(raw.errors))
      return waiting("Screener saham tidak tersedia atau cache sudah kedaluwarsa.",source);
    // A partial universe cannot justify a complete-universe entry claim.
    if(raw.errors.length>0)
      return waiting("Sebagian EODHD gagal diproses. Kandidat belum dapat dipercaya.",source);
    list=raw.topBuys;asOf=raw.generatedAt;
  }
  const candidate=list[0];
  if(!record(candidate))
    return waiting("Tidak ada emiten yang lolos fundamental, teknikal, dan likuiditas.",source);
  const item=mode==="DAILY"?candidate:
    record(candidate.summary)?candidate.summary:null;
  if(!record(item))
    return waiting("Struktur harga kandidat BEI tidak lengkap.",source);
  const symbol=str(candidate.symbol),close=num(mode==="DAILY"?candidate.close:item.close);
  const entry=num(item.entry),sl=num(item.stopLoss),tp=num(item.takeProfit1);
  const date=str(mode==="DAILY"?candidate.date:item.lastTradingDate);
  const tradingDate=date?Date.parse(date+"T00:00:00Z"):NaN;
  const daysSince=(now.getTime()-tradingDate)/86400_000;
  if(!symbol||!/^[A-Z0-9]{2,7}$/.test(symbol)||close===null||
    close<=50||entry===null||sl===null||tp===null||
    !prices("BUY",entry,sl,tp)||entry>=close||entry<close*0.92||
    !Number.isFinite(daysSince)||daysSince<0||daysSince>5)
    return waiting("Data penutupan, tanggal, atau struktur entry BEI tidak valid.",source);
  if(mode==="DISCOVERY"&&(
    candidate.eligibleBuy!==true||
    !record(candidate.fundamentals)||candidate.fundamentals.status!=="PASS"||
    item.decision!=="BUY"||item.staleByCalendarDays!==false||
    item.recentQuality!=="NO_FLAGS"||
    (num(candidate.estimated20DayTurnoverIdr)??0)<1e9))
    return waiting("Kriteria teknikal, nilai transaksi, atau fundamental belum lengkap.",source);
  const score=num(candidate.score);
  if(score===null||score<0||score>100)
    return waiting("Skor prioritas riset tidak valid.",source);
  return {
    status:"WATCH_BUY",label:"WATCH BUY · EOD",
    reason:"Kandidat lolos filter riset; konfirmasi harga sesi BEI, laporan terbaru, orderbook, ARA/ARB dan corporate action sebelum membeli.",
    source,asOf:str(asOf),symbol:symbol+".JK",reference:close,
    validUntil:new Date(Date.parse(str(asOf)??"")+
      (mode==="DAILY"?96*3600_000:30*60_000)).toISOString(),
    entry,stopLoss:sl,takeProfit1:tp,takeProfit2:null,score,
    entryReady:false,automaticOrders:false,
  };
}
