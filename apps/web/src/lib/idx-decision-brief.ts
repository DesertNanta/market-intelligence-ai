import type {AutomaticStockAnalysis} from "./automatic-stock-analysis.ts";
import type {ConditionalTradePlan,EodTradeSetup} from "./conditional-trade-plan.ts";
import type {RecentSignalQuality} from "./recent-signal-quality.ts";
import type {IdxSupportPullbackPlan} from "./idx-support-pullback.ts";

/**
 * A plain-language conclusion derived exclusively from the validated EOD
 * research already returned by /api/market/analyze. This is NOT a full
 * fundamental verdict or an instruction to submit an IDX broker order.
 */
export type IdxDecisionBrief={
  version:"IDX_DECISION_BRIEF_V1";
  symbol:string;asOf:string;referenceClose:number;
  condition:"BAGUS_TEKNIKAL"|"BURUK_TEKNIKAL"|"NETRAL"|"DATA_PERLU_CEK";
  conditionLabel:string;conditionReason:string;
  action:"WATCH_BUY"|"WATCH_PULLBACK"|"WATCH_SUPPORT"|"WAIT"|"REVIEW_EXIT";
  actionLabel:string;actionReason:string;
  waitAt:number|null;waitInstruction:string;
  mainLevels:EodTradeSetup|null;
  watchOnlyLevels:EodTradeSetup|null;
  pullbackPlan:IdxSupportPullbackPlan|null;
  breakoutAlternative:EodTradeSetup|null;
  exitBelow:number|null;
  support:number|null;resistance:number|null;
  explanations:string[];blockers:string[];
  indicatorAudit:{label:string;actual:string;requirement:string;
    status:"PASS"|"FAIL"|"NO_DATA"}[];
  lastDayChangePercent:number|null;
  fundamentalsVerified:false;liveBrokerQuote:false;orderReady:false;
  expiry:"NEXT_NEW_EOD_CANDLE";
};
const finite=(x:number|null):x is number=>
  x!==null&&Number.isFinite(x)&&x>0;
const currency=(n:number)=>"Rp"+n.toLocaleString("id-ID",{
  maximumFractionDigits:2,
});
function validBuy(x:EodTradeSetup|null,close:number):x is EodTradeSetup{
  return x!==null&&x.market==="IDX"&&x.direction==="BUY"&&
    x.type==="CONDITIONAL_STOP_ENTRY_NEXT_SESSION"&&
    x.expiresOn==="NEXT_NEW_EOD_CANDLE"&&
    [x.entry,x.stopLoss,x.takeProfit1,x.takeProfit2,x.riskPerUnit]
      .every(n=>Number.isFinite(n)&&n>0)&&
    x.stopLoss<x.entry&&x.entry<x.takeProfit1&&
    x.takeProfit1<x.takeProfit2&&x.entry>close;
}

export function buildIdxDecisionBrief(
  report:AutomaticStockAnalysis,
  plan:ConditionalTradePlan,
  signalQuality:RecentSignalQuality,
  pullback:IdxSupportPullbackPlan|null=null,
):IdxDecisionBrief{
  const blockers:string[]=[];
  if(report.source!=="EODHD"||report.exchange!=="IDX"||
    report.currency!=="IDR"||report.isRealtime!==false||
    report.pricing!=="UNADJUSTED_OHLC"||
    !finite(report.close)||report.candlesUsed<55)
    blockers.push("Riwayat EOD, mata uang, atau sumber tidak lengkap.");
  if(plan.market!=="IDX"||plan.symbol!==report.symbol||
    plan.referenceDate!==report.lastTradingDate||
    plan.referenceClose!==report.close||
    plan.source!=="EODHD"||plan.isRealtime!==false)
    blockers.push("Tanggal, kode, atau harga referensi tidak cocok antar analisis.");
  if(report.staleByCalendarDays||report.lastTradeDateAgeDays<0||
    report.lastTradeDateAgeDays>7)
    blockers.push("Penutupan terakhir sudah terlalu lama untuk rencana entry.");
  if(signalQuality.recent.status!=="NO_FLAGS")
    blockers.push("Anomali OHLC pada 30 sesi terakhir perlu diperiksa.");
  blockers.push(...plan.vetoes);
  // Preserve honest fundamentals status. Technical EOD says nothing about
  // income statements, corporate actions, free float or issuer valuation.
  const explanations=[
    report.summary[0]??"Struktur EMA belum tersedia.",
    report.rsi14===null?"RSI14 tidak tersedia.":
      "RSI14 "+report.rsi14.toFixed(1)+".",
    report.relativeVolume20===null?
      "RVOL20 tidak tersedia; kualitas transaksi belum terukur lengkap.":
      "RVOL20 "+report.relativeVolume20.toFixed(2)+
      "× rata-rata volume 20 sesi sebelumnya.",
    "Fundamental, berita emiten, orderbook, ARA/ARB dan likuiditas intraday belum diverifikasi di analisis kode tunggal.",
  ];
  const readable=(value:number|null|undefined,prefix="")=>
    value===null||value===undefined||!Number.isFinite(value)?"—":
      prefix+value.toLocaleString("id-ID",{maximumFractionDigits:2});
  const check=(label:string,actual:number|null|undefined,requirement:string,valid:boolean|null)=>
    ({label,actual:readable(actual,label.startsWith("RSI")?"":"Rp"),
      requirement,status:(valid===null?"NO_DATA":valid?"PASS":"FAIL") as
        "PASS"|"FAIL"|"NO_DATA"});
  const rsi14=report.rsi14;
  const ema20=report.ema20,ema50=report.ema50;
  const indicatorAudit=[
    check("Close > EMA20",report.close,"Close harus lebih tinggi dari EMA20",
      finite(ema20)?report.close>ema20:null),
    check("EMA20 > EMA50",ema20,"EMA20 harus lebih tinggi dari EMA50",
      finite(ema20)&&finite(ema50)?ema20>ema50:null),
    check("RSI14",rsi14,"RSI14 untuk setup 45–75; kategori BAGUS mensyaratkan 50–75",
      rsi14===null||!Number.isFinite(rsi14)?null:rsi14>=45&&rsi14<=75),
    check("RVOL20",report.relativeVolume20,"RVOL20 minimum 0,60× untuk setup pullback",
      report.relativeVolume20===null||!Number.isFinite(report.relativeVolume20)?
        null:report.relativeVolume20>=0.6),
  ];
  indicatorAudit[3].actual=readable(report.relativeVolume20)+"×";
  const failed=indicatorAudit.filter(x=>x.status==="FAIL").map(x=>x.label);
  const unavailable=indicatorAudit.filter(x=>x.status==="NO_DATA").map(x=>x.label);
  const indicatorsDescription=failed.length?
    "Filter belum lolos: "+failed.join(", ")+
      (unavailable.length?". Indikator belum tersedia: "+unavailable.join(", "):"")+". ":
    unavailable.length?
      "Indikator belum tersedia: "+unavailable.join(", ")+". ":
      "Indikator inti tercatat; interpretasi tren dan risiko tetap diperlukan. ";
  const movement=Number.isFinite(report.changePercent)?
    "Perubahan sesi terakhir "+(report.changePercent>0?"+":"")+
    readable(report.changePercent)+"%; satu hari positif belum membuktikan struktur uptrend.":
    "Perubahan harga sesi terakhir belum tersedia.";
  const base:IdxDecisionBrief={
    version:"IDX_DECISION_BRIEF_V1",
    symbol:report.symbol,asOf:report.lastTradingDate,
    referenceClose:report.close,
    condition:"NETRAL",conditionLabel:"NETRAL · TEKNIKAL",
    conditionReason:"Indikator belum memberikan kesimpulan tren yang konsisten.",
    action:"WAIT",actionLabel:"WAIT · JANGAN ENTRY SEKARANG",
    actionReason:"Belum ada setup BUY yang memenuhi syarat.",
    waitAt:null,
    waitInstruction:"Periksa penutupan EOD dan ulangi analisis setelah sesi berikutnya.",
    mainLevels:null,watchOnlyLevels:null,
    pullbackPlan:null,breakoutAlternative:null,exitBelow:null,
    support:finite(report.support20)?report.support20:null,
    resistance:finite(report.resistance20)?report.resistance20:null,
    explanations,blockers,indicatorAudit,
    lastDayChangePercent:Number.isFinite(report.changePercent)?report.changePercent:null,
    fundamentalsVerified:false,liveBrokerQuote:false,orderReady:false,
    expiry:"NEXT_NEW_EOD_CANDLE",
  };
  if(blockers.length>0){
    return {...base,condition:"DATA_PERLU_CEK",
      conditionLabel:"DATA PERLU DIVERIFIKASI",
      conditionReason:"Kualitas atau kesesuaian data belum memenuhi syarat.",
      actionReason:"Ada pemeriksaan data yang gagal. Level entry, SL dan TP sengaja ditahan.",
      waitInstruction:"Jangan memakai harga EOD lama. Perbaiki temuan data dan analisis ulang.",
      support:null,resistance:null};
  }
  if(report.trend==="UP"&&report.rsi14!==null&&
    report.rsi14>=50&&report.rsi14<=75){
    base.condition="BAGUS_TEKNIKAL";
    base.conditionLabel="BAGUS · TEKNIKAL";
    base.conditionReason="EMA menunjukkan tren naik dan RSI mendukung; fundamental perusahaan belum diperiksa.";
  }else if(report.trend==="DOWN"&&report.rsi14!==null&&
    report.rsi14>=25&&report.rsi14<=50){
    base.condition="BURUK_TEKNIKAL";
    base.conditionLabel="BURUK · TEKNIKAL";
    base.conditionReason="EMA dan RSI menunjukkan tekanan turun; ini bukan penilaian kualitas bisnis.";
  }else{
    base.conditionReason=indicatorsDescription+movement+
      " Kondisi NETRAL bukan berarti fundamental emiten buruk.";
  }

  // The user's stock-entry policy is SUPPORT ONLY: a breakout above close
  // must NEVER become the primary recommendation, nor a secondary trigger.
  // An unconfirmed support is WAIT, not a fabricated lower entry.
  const strongSupport=Boolean(
    pullback&&pullback.status==="WATCH_PULLBACK"&&
    pullback.symbol===report.symbol&&pullback.asOf===report.lastTradingDate&&
    pullback.referenceClose===report.close&&pullback.isRealtime===false&&
    pullback.orderReady===false&&
    ((pullback.touches>=2&&pullback.method!=="SWING_EMA20_CONFLUENCE")||
      (pullback.touches===1&&pullback.method==="SWING_EMA20_CONFLUENCE"))&&
    finite(pullback.zoneLow)&&finite(pullback.zoneHigh)&&
    finite(pullback.support)&&finite(pullback.entry)&&
    finite(pullback.stopLoss)&&finite(pullback.takeProfit1)&&
    finite(pullback.takeProfit2)&&
    ["CONFIRMED_SWING_RESISTANCE","RISK_MULTIPLE_PROJECTION"]
      .includes(pullback.tp1Source)&&
    pullback.tp2Source==="RISK_MULTIPLE_PROJECTION"&&
    pullback.stopLoss<pullback.zoneLow&&
    pullback.zoneLow<=pullback.entry&&
    pullback.entry<=pullback.zoneHigh&&
    pullback.zoneHigh<report.close&&
    pullback.entry<pullback.takeProfit1&&
    pullback.takeProfit1<pullback.takeProfit2&&
    pullback.rewardRisk1!==null&&pullback.rewardRisk1>=1.48&&
    pullback.distanceFromClosePct!==null&&
    pullback.distanceFromClosePct>=0&&pullback.distanceFromClosePct<=8&&
    report.trend==="UP"&&plan.vetoes.length===0
  );
  if(strongSupport&&pullback){
    base.action="WATCH_PULLBACK";
    base.actionLabel="PANTAU BELI DI SUPPORT · BELUM TERKONFIRMASI";
    base.actionReason=pullback.method==="SWING_EMA20_CONFLUENCE"?
      "Satu swing low terkonfirmasi berkonfluensi dengan EMA20 bullish, dengan SL dan target risiko terukur. Entry tetap menunggu konfirmasi pantulan aktual.":
      "Zona support EOD memiliki minimal dua pantulan swing terkonfirmasi, tren bullish, dan rasio imbal hasil/risiko memadai.";
    if(pullback.tp1Source==="RISK_MULTIPLE_PROJECTION")
      base.actionReason+=" TP1 adalah proyeksi 1,6R, bukan resistance historis terverifikasi.";
    base.pullbackPlan=pullback;
    base.waitAt=pullback.entry;
    base.waitInstruction="Pantau zona support "+currency(pullback.zoneLow!)+
      "–"+currency(pullback.zoneHigh!)+". Entry indikatif "+
      currency(pullback.entry!)+" hanya jika harga kembali ke zona dan memantul"+
      " dengan konfirmasi sesi terbaru, volume dan broker. Jangan beli langsung di harga EOD.";
    return base;
  }
  // Keep diagnostic reasons visible, but do not expose any breakout levels.
  base.pullbackPlan=pullback&&pullback.status!=="BLOCKED"?pullback:null;
  if(plan.decision==="SELL"&&plan.stockExitAlert&&
    finite(plan.stockExitAlert.belowPrice)&&
    plan.stockExitAlert.belowPrice<report.close){
    base.action="REVIEW_EXIT";
    base.actionLabel="WASPADA · EVALUASI POSISI";
    base.actionReason="Tren teknikal melemah. SELL hanya untuk saham yang sudah dimiliki, bukan membuka short BEI.";
    base.exitBelow=plan.stockExitAlert.belowPrice;
    base.waitInstruction="Jika sudah memiliki saham, tinjau risiko saat harga turun di bawah "+
      currency(base.exitBelow)+". Tidak ada setup BUY support yang valid.";
  }else if(report.trend!=="DOWN"&&pullback?.status==="NO_SETUP"&&
    pullback.observedSupport&&pullback.observedSupport.high<report.close){
    base.action="WATCH_SUPPORT";
    base.actionLabel="PANTAU SUPPORT · ENTRY BELUM VALID";
    base.actionReason="Support swing low historis teridentifikasi. Karena "+
      (report.trend==="MIXED"?"EMA belum membentuk struktur uptrend konsisten, ":"")+
      "syarat BUY belum lengkap, statusnya hanya area observasi. Bukan izin entry.";
    base.waitInstruction="Area support terpantau "+
      currency(pullback.observedSupport.low)+"–"+
      currency(pullback.observedSupport.high)+
      " dari swing low "+pullback.observedSupport.date+
      ". Belum ada rekomendasi entry/SL/TP: "+
      (pullback.reasons?.[0]??"konfirmasi belum cukup.")+
      " Tunggu pantulan dan hitung ulang setelah candle EOD berikutnya.";
  }else{
    base.action="WAIT";
    base.actionLabel="WAIT · BELUM ADA SETUP BUY VALID";
    base.actionReason="Belum ada setup BUY di support yang lolos validasi. "+
      indicatorsDescription+"Area harga historis tetap tersedia sebagai observasi, bukan order.";
    base.waitInstruction=pullback?.reasons?.[0]??
      pullback?.vetoes?.[0]??
      "Belum ada zona support terkonfirmasi. Tunggu pembentukan swing low/pantulan berikutnya dan analisis ulang setelah EOD baru.";
  }
  return base;
}
