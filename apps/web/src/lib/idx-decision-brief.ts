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
  action:"WATCH_BUY"|"WATCH_PULLBACK"|"WAIT"|"REVIEW_EXIT";
  actionLabel:string;actionReason:string;
  waitAt:number|null;waitInstruction:string;
  mainLevels:EodTradeSetup|null;
  watchOnlyLevels:EodTradeSetup|null;
  pullbackPlan:IdxSupportPullbackPlan|null;
  breakoutAlternative:EodTradeSetup|null;
  exitBelow:number|null;
  support:number|null;resistance:number|null;
  explanations:string[];blockers:string[];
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
    explanations,blockers,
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
    base.conditionReason="EMA dan RSI campuran, belum lengkap, atau momentum sudah ekstrem.";
  }

  const main=validBuy(plan.mainSetup,report.close)&&plan.decision==="BUY"
    ?plan.mainSetup:null;
  const watch=validBuy(plan.buyWatch,report.close)?plan.buyWatch:null;
  const strongSupport=Boolean(
    pullback&&pullback.status==="WATCH_PULLBACK"&&
    pullback.symbol===report.symbol&&
    pullback.asOf===report.lastTradingDate&&
    pullback.referenceClose===report.close&&
    pullback.isRealtime===false&&pullback.orderReady===false&&
    pullback.touches>=2&&
    finite(pullback.zoneLow)&&finite(pullback.zoneHigh)&&
    finite(pullback.support)&&finite(pullback.entry)&&
    finite(pullback.stopLoss)&&finite(pullback.takeProfit1)&&
    finite(pullback.takeProfit2)&&
    pullback.tp1Source==="CONFIRMED_SWING_RESISTANCE"&&
    pullback.tp2Source==="RISK_MULTIPLE_PROJECTION"&&
    pullback.stopLoss<pullback.zoneLow&&
    pullback.zoneLow<=pullback.entry&&
    pullback.entry<=pullback.zoneHigh&&
    pullback.zoneHigh<report.close&&
    pullback.entry<pullback.takeProfit1&&
    pullback.takeProfit1<pullback.takeProfit2&&
    pullback.rewardRisk1!==null&&pullback.rewardRisk1>=1.48&&
    pullback.distanceFromClosePct!==null&&
    pullback.distanceFromClosePct>=0&&
    pullback.distanceFromClosePct<=8&&
    report.trend==="UP"&&plan.decision==="BUY"&&
    plan.vetoes.length===0
  );
  if(strongSupport&&pullback){
    base.action="WATCH_PULLBACK";
    base.actionLabel="PANTAU BUY DI SUPPORT · BUKAN BELI SEKARANG";
    base.actionReason="Ada zona support historis dengan ≥2 pantulan terkonfirmasi, tren EMA bullish, dan potensi TP1 ke swing resistance. Tetap harus menunggu reaksi harga pada sesi baru.";
    base.pullbackPlan=pullback;
    base.breakoutAlternative=main??watch;
    base.waitAt=pullback.entry;
    base.waitInstruction="Utamakan pantau zona support "+currency(pullback.zoneLow!)+
      "–"+currency(pullback.zoneHigh!)+
      ". Entry indikatif "+currency(pullback.entry!)+
      " hanya setelah harga kembali ke zona dan memantul dengan konfirmasi broker/volume. Jangan pasang order otomatis di support.";
    return base;
  }
  base.pullbackPlan=pullback&&pullback.status!=="BLOCKED"?pullback:null;
  if(main){
    base.action="WATCH_BUY";
    base.actionLabel="PANTAU BUY · BELUM TERPICU";
    base.actionReason="Setup teknikal BUY bersyarat tersedia, tetapi belum ada validasi harga broker, fundamental dan sesi perdagangan.";
    base.waitAt=main.entry;
    base.waitInstruction="Tunggu penembusan ke atas "+currency(main.entry)+
      " pada sesi berikutnya, lalu verifikasi harga ask, volume, berita dan risiko. Bukan beli sekarang.";
    base.mainLevels=main;
  }else if(plan.decision==="SELL"&&plan.stockExitAlert&&
    finite(plan.stockExitAlert.belowPrice)&&
    plan.stockExitAlert.belowPrice<report.close){
    base.action="REVIEW_EXIT";
    base.actionLabel="WASPADA · TINJAU EXIT";
    base.actionReason="Tekanan teknikal turun. SELL hanya untuk pemegang saham yang sudah memiliki posisi, bukan membuka short BEI.";
    base.exitBelow=plan.stockExitAlert.belowPrice;
    base.waitInstruction="Pemegang saham: tinjau risiko jika harga turun di bawah "+
      currency(base.exitBelow)+". Tidak ada rencana entry BUY aktif.";
    if(watch){
      base.waitAt=watch.entry;
      base.watchOnlyLevels=watch;
    }
  }else{
    base.actionReason=plan.nextAction;
    if(watch){
      base.waitAt=watch.entry;
      base.watchOnlyLevels=watch;
      base.waitInstruction="Tunggu konfirmasi bullish dan penembusan "+
        currency(watch.entry)+
        ". Zona di bawah hanya skenario pemantauan, bukan instruksi entry atau SL/TP aktif.";
    }
  }
  return base;
}
