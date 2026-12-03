import { calculateIndicators, type Candle } from "./market-csv.ts";
import type { CandleQualityReport } from "./eod-chart-quality.ts";
import { idxTickPolicy, alignIdxPrice } from "./idx-tick-size.ts";

export type SetupDirection = "BUY" | "SELL";
export type EodTradeSetup = {
  direction: SetupDirection;
  market: "IDX" | "XAUUSD";
  type: "CONDITIONAL_STOP_ENTRY_NEXT_SESSION";
  entry: number;
  stopLoss: number;
  takeProfit1: number;
  takeProfit2: number;
  riskPerUnit: number;
  rewardRisk1: number;
  rewardRisk2: number;
  tickSizeIDR: number | null;
  activation: string;
  expiresOn: "NEXT_NEW_EOD_CANDLE";
};
export type EodExitAlert = {
  direction: "SELL_TO_EXIT_ONLY";
  belowPrice: number;
  takeProfit: null;
  explanation: string;
};
export type ConditionalTradePlan = {
  version: "CONDITIONAL_EOD_SETUP_V1";
  market: "IDX" | "XAUUSD";
  symbol: string;
  source: "EODHD";
  timeframe: "1day";
  isRealtime: false;
  referenceDate: string | null;
  referenceClose: number | null;
  currency: "IDR" | "USD_PER_TROY_OUNCE";
  decision: "BUY" | "SELL" | "WAIT";
  decisionBasis: "TECHNICAL_EOD_CONDITIONAL_NOT_EXECUTION_INSTRUCTION";
  mainSetup: EodTradeSetup | null;
  // May be visible as watch-only levels when the bias is unclear; not orders.
  buyWatch: EodTradeSetup | null;
  sellWatch: EodTradeSetup | null;
  stockExitAlert: EodExitAlert | null;
  vetoes: string[];
  rationale: string[];
  cautions: string[];
  nextAction: string;
  requiresManualConfirmation: true;
};

const dMs = 86_400_000;
const r = (n: number) => Math.round(n * 1000000) / 1000000;
const allFinite = (...n: number[]) => n.every(v => Number.isFinite(v) && v > 0);

function buildSetup(market: "IDX" | "XAUUSD", direction: SetupDirection,
  lastClose: number, highs: number[], lows: number[], atr: number): EodTradeSetup {
  const buffer = 0.1 * atr;
  const rawEntry = direction === "BUY"
    ? Math.max(lastClose, ...highs) + buffer
    : Math.min(lastClose, ...lows) - buffer;
  const rawStop = direction === "BUY" ? rawEntry - 1.5 * atr : rawEntry + 1.5 * atr;
  const tickSizeIDR=market==="IDX"?idxTickPolicy(lastClose).tickSizeIDR:null;
  // A tick group uses the preceding daily CLOSE throughout the following day.
  // Round away from entry for the stop so theoretical risk is not understated.
  const entry=tickSizeIDR===null?r(rawEntry):alignIdxPrice(rawEntry,tickSizeIDR,
    direction==="BUY"?"UP":"DOWN");
  const stop=tickSizeIDR===null?r(rawStop):alignIdxPrice(rawStop,tickSizeIDR,
    direction==="BUY"?"DOWN":"UP");
  const risk=Math.abs(entry-stop);
  const rawTp1=direction==="BUY"?entry+risk*1.5:entry-risk*1.5;
  const rawTp2=direction==="BUY"?entry+risk*2.5:entry-risk*2.5;
  const tp1=tickSizeIDR===null?r(rawTp1):alignIdxPrice(rawTp1,tickSizeIDR,
    direction==="BUY"?"UP":"DOWN");
  const tp2=tickSizeIDR===null?r(rawTp2):alignIdxPrice(rawTp2,tickSizeIDR,
    direction==="BUY"?"UP":"DOWN");
  return {
    direction, market, type: "CONDITIONAL_STOP_ENTRY_NEXT_SESSION",
    entry, stopLoss:stop,takeProfit1:tp1,takeProfit2:tp2,
    riskPerUnit:r(risk),
    rewardRisk1:r(Math.abs(tp1-entry)/risk),rewardRisk2:r(Math.abs(tp2-entry)/risk),
    tickSizeIDR,
    activation: direction === "BUY"
      ? "Berlaku hanya jika kuotasi broker berikutnya menembus ke ATAS entry, spread/tick memadai dan risiko telah dicek."
      : "Berlaku hanya jika kuotasi broker berikutnya menembus ke BAWAH entry, spread/tick memadai dan risiko telah dicek.",
    expiresOn: "NEXT_NEW_EOD_CANDLE",
  };
}

/**
 * Descriptive conditional EOD plan, not a broker order or calibrated probability.
 * The same genuine provider candle history is used by IDX and OTC XAUUSD.
 * BUY for IDX is LONG. SELL on IDX is only an exit alert, never short selling.
 */
export function generateConditionalEodPlan(
  market: "IDX" | "XAUUSD",
  symbol: string,
  candles: Candle[],
  quality: CandleQualityReport,
  now: Date = new Date(),
): ConditionalTradePlan {
  if (market !== "IDX" && market !== "XAUUSD") throw new Error("Jenis pasar tidak dikenal.");
  if (!Number.isFinite(now.getTime())) throw new Error("Waktu analisis tidak valid.");
  const last = candles.at(-1);
  const referenceDate = last?.time.slice(0,10) ?? null;
  const response: ConditionalTradePlan = {
    version: "CONDITIONAL_EOD_SETUP_V1",
    market, symbol, source: "EODHD", timeframe: "1day", isRealtime: false,
    referenceDate, referenceClose: last?.close ?? null,
    currency: market === "IDX" ? "IDR" : "USD_PER_TROY_OUNCE",
    decision: "WAIT",
    decisionBasis: "TECHNICAL_EOD_CONDITIONAL_NOT_EXECUTION_INSTRUCTION",
    mainSetup: null, buyWatch: null, sellWatch: null, stockExitAlert: null,
    vetoes: [], rationale: [], cautions: [
      "Angka entry, SL, TP1 dan TP2 adalah level bersyarat dari candle EOD, bukan quote yang dapat dieksekusi saat ini.",
      "Sinyal entry memakai breakout tertinggi/terendah 10 sesi SEBELUM candle terakhir dengan buffer 0,1 × ATR14.",
      "Stop teoritis 1,5 × ATR14; TP teoretis 1,5R/2,5R. Untuk BEI, level dibulatkan sesuai fraksi harga berdasar penutupan sebelumnya sehingga R aktual dapat berubah. Belum dikalibrasi out-of-sample.",
      "Stop loss tidak menjamin kerugian maksimum karena spread, slippage, gap, berita dan perubahan likuiditas.",
      "Seluruh level kedaluwarsa saat candle EOD baru tersedia. Periksa ulang spread, kalender ekonomi, dan tanggal data sebelum transaksi.",
      market === "IDX"
        ? "Saham BEI: SELL artinya keluar dari saham yang dimiliki, bukan short. Level mengikuti fraksi harga 2026 berdasarkan penutupan sebelumnya; papan khusus, ARA/ARB, sesi bursa dan harga fill belum diverifikasi."
        : "XAUUSD.FOREX adalah referensi spot OTC EOD, bukan bid/ask broker; SELL berarti skenario short yang memerlukan dukungan akun/broker.",
      market === "XAUUSD"
        ? "Kalender CPI/NFP/FOMC, DXY, US10Y, sesi London/New York dan spread broker belum diverifikasi otomatis."
        : "Informasi fundamental/laporan emiten belum menjadi bagian dari keputusan teknikal ini.",
    ],
    nextAction: "WAIT: data atau struktur belum mendukung level yang bisa digunakan dengan aman.",
    requiresManualConfirmation: true,
  };
  const veto = (message: string) => { response.vetoes.push(message); };
  if (!last || candles.length < 55) veto("Minimal 55 candle EOD terurut diperlukan untuk EMA50, RSI14, ATR14 dan level sebelumnya.");
  if (quality.status !== "NO_FLAGS") veto("Pemeriksaan kualitas OHLC memberi REVIEW; verifikasi corporate action atau anomali sebelum membuat skenario.");
  if (candles.some((bar, i) =>
    !Number.isFinite(bar.epoch)
    || !allFinite(bar.open,bar.high,bar.low,bar.close)
    || bar.high < Math.max(bar.open,bar.close,bar.low)
    || bar.low > Math.min(bar.open,bar.close,bar.high)
    || (i > 0 && bar.epoch <= candles[i-1].epoch))) {
    veto("Tanggal atau OHLC historis tidak valid atau tidak terurut.");
  }
  if (last) {
    const currentDay = Date.parse(now.toISOString().slice(0, 10) + "T00:00:00.000Z");
    const lastDay = Date.parse(last.time.slice(0,10) + "T00:00:00.000Z");
    if (!Number.isFinite(lastDay) || lastDay > currentDay) veto("Timestamp candle berada di masa depan/tidak valid.");
    else if ((currentDay-lastDay)/dMs > 7) veto("Candle EOD sudah lebih dari 7 hari kalender yang lalu.");
  }
  if (response.vetoes.length || !last) {
    response.nextAction = "WAIT: selesaikan temuan kualitas/tanggal data. Level entry/TP sengaja tidak ditampilkan.";
    return response;
  }

  const indicators = calculateIndicators(candles);
  const atr = indicators.atr14;
  const e20 = indicators.ema20;
  const e50 = indicators.ema50;
  const rsi = indicators.rsi14;
  if (atr === null || e20 === null || e50 === null || rsi === null
    || !allFinite(atr, e20, e50) || !Number.isFinite(rsi)) {
    response.vetoes.push("EMA20/EMA50, RSI14, atau ATR14 belum lengkap.");
    return response;
  }
  if (atr / last.close > 0.10) {
    response.vetoes.push("ATR14 lebih dari 10% harga terakhir: terlalu volatil untuk rencana EOD default.");
    return response;
  }

  const earlier = candles.slice(-11,-1);
  if (earlier.length !== 10) {
    response.vetoes.push("Riwayat 10 sesi sebelumnya untuk level breakout tidak tersedia.");
    return response;
  }
  const highs = earlier.map(x=>x.high);
  const lows = earlier.map(x=>x.low);
  const potentialBuy = buildSetup(market,"BUY",last.close,highs,lows,atr);
  const potentialSell = buildSetup(market,"SELL",last.close,highs,lows,atr);
  // Price must remain positive for entry, stops, both TPs.
  const buyValid = allFinite(potentialBuy.entry,potentialBuy.stopLoss,
    potentialBuy.takeProfit1,potentialBuy.takeProfit2)
    && potentialBuy.stopLoss < potentialBuy.entry;
  const sellValid = allFinite(potentialSell.entry,potentialSell.stopLoss,
    potentialSell.takeProfit1,potentialSell.takeProfit2)
    && potentialSell.stopLoss > potentialSell.entry;
  response.buyWatch = buyValid ? potentialBuy : null;
  response.sellWatch = market === "XAUUSD" && sellValid ? potentialSell : null;

  const bullish = last.close > e20 && e20 > e50 && rsi >= 50 && rsi <= 75;
  const bearish = last.close < e20 && e20 < e50 && rsi >= 25 && rsi <= 50;
  response.rationale = [
    "Penutupan EOD " + r(last.close) + ", EMA20 " + r(e20) + ", EMA50 " + r(e50) + ".",
    "RSI14 " + r(rsi) + ", ATR14 " + r(atr) + ".",
    "Rasio risiko/imbal hasil berasal dari jarak ATR, bukan peluang menang yang tervalidasi.",
  ];
  if (bullish && buyValid) {
    response.decision="BUY";
    response.mainSetup=potentialBuy;
    response.nextAction = "BUY bersyarat: pertimbangkan hanya jika entry breakout terpicu pada harga broker berikutnya, setelah memeriksa kalender berita dan biaya.";
  } else if (bearish && market === "XAUUSD" && sellValid) {
    response.decision="SELL";
    response.mainSetup=potentialSell;
    response.nextAction = "SELL bersyarat XAUUSD: pertimbangkan short hanya jika breakdown entry terpicu, spread broker, berita dan margin sudah diperiksa.";
  } else if (bearish && market === "IDX") {
    response.decision="SELL";
    response.stockExitAlert={
      direction:"SELL_TO_EXIT_ONLY",
      belowPrice:r(potentialSell.entry),
      takeProfit:null,
      explanation:"Jika harga jatuh di bawah level ini, tinjau penjualan saham yang sudah dimiliki. Bukan sinyal buka short; tidak ada TP posisi SELL.",
    };
    response.nextAction="SELL/EXIT bersyarat untuk posisi saham yang sudah dimiliki; tidak membuka posisi short saham BEI.";
  } else {
    response.nextAction = "WAIT: EMA dan RSI belum searah. Level BUY/SELL hanya untuk pemantauan breakout berikutnya, bukan order.";
  }
  return response;
}
