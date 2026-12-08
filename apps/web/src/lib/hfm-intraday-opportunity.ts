/**
 * Experimental intraday opportunity screener, separate from frozen V2-A.
 * Uses ONLY HFM read-only bridge validated CLOSED bars; NEVER sends orders.
 *
 * This is not a demonstrated profitable strategy, an entry instruction,
 * or a promise to generate any daily minimum of tradeable setups.
 */
import {
  inspectHfmMt5Snapshot, type HfmMt5Snapshot, type HfmMt5Bar,
} from "./hfm-mt5-bridge.ts";
import {atr14, emaSeries, rsi14} from "./hfm-mt5-technical.ts";

export type IntradayCandidate = {
  id: string;
  side: "BUY" | "SELL";
  pattern: "M5_PULLBACK" | "M5_BREAKOUT" | "M5_CONTINUATION";
  confirmedM5AtUTC: string;
  observedAtUTC: string;
  expiresAtUTC: string;
  indicativeEntry: number;
  stopLoss: number;
  takeProfit: number;
  riskPrice: number;
  riskRewardGross: number;
  spreadAtObservation: number;
  rsiM5: number;
  atrM5: number;
  notes: string[];
};

export type IntradayScan = {
  status: "WAIT" | "CANDIDATE";
  reason: string;
  candidate: IntradayCandidate | null;
  checkedAtUTC: string;
  dataSource: "HFM_XAUUSDc_LOCAL_READ_ONLY_CLOSED_M5";
  strategyStatus: "EXPERIMENTAL_NOT_BACKTESTED";
};

const blank = (now: Date, reason: string): IntradayScan => ({
  status: "WAIT", reason, candidate: null,
  checkedAtUTC: now.toISOString(),
  dataSource: "HFM_XAUUSDc_LOCAL_READ_ONLY_CLOSED_M5",
  strategyStatus: "EXPERIMENTAL_NOT_BACKTESTED",
});
const last = (items: number[]) => items[items.length - 1];
const finite = (v: number) => Number.isFinite(v) && v > 0;
const tickRound = (v: number, tick: number, digits: number, mode: "DOWN" | "UP") => {
  const factor = v / tick;
  const snapped = (mode === "DOWN"
    ? Math.floor(factor + 1e-8) : Math.ceil(factor - 1e-8)) * tick;
  return Number(snapped.toFixed(digits));
};
function trend(bars: HfmMt5Bar[]): "BUY" | "SELL" | null {
  if (bars.length < 65) return null;
  const closes = bars.map(b => b.close);
  const e20 = last(emaSeries(closes, 20));
  const e50 = last(emaSeries(closes, 50));
  const current = last(closes);
  if (![e20,e50,current].every(Number.isFinite)) return null;
  if (current > e20 && e20 > e50) return "BUY";
  if (current < e20 && e20 < e50) return "SELL";
  return null;
}
function patternForSide(
  bars: HfmMt5Bar[], side: "BUY" | "SELL", atr: number,
  ema: number[], rsi: number,
): IntradayCandidate["pattern"] | null {
  const bull = side === "BUY";
  const latest = bars.at(-1)!;
  const prev = bars.at(-2)!;
  const before = bars.at(-3)!;
  const eNow = ema.at(-1)!;
  const ePrev = ema.at(-2)!;
  const body = Math.abs(latest.close - latest.open);
  const direction = bull ? latest.close > latest.open : latest.close < latest.open;
  const rsiOK = bull ? rsi >= 49 && rsi <= 76 : rsi >= 24 && rsi <= 51;
  if (!direction || !rsiOK || body < 0.22 * atr ||
      body > 1.9 * atr ||
      (bull ? latest.close <= eNow : latest.close >= eNow)) return null;
  const pullback = bull
    ? prev.low <= ePrev + 0.12 * atr && latest.close > prev.close && latest.close > eNow
    : prev.high >= ePrev - 0.12 * atr && latest.close < prev.close && latest.close < eNow;
  if (pullback) return "M5_PULLBACK";
  const recent = bars.slice(-9, -1);
  const breached = bull
    ? latest.close > Math.max(...recent.map(b => b.high))
    : latest.close < Math.min(...recent.map(b => b.low));
  if (breached && body >= 0.34 * atr) return "M5_BREAKOUT";
  const continuation = bull
    ? prev.close > before.close && latest.close > prev.high &&
      prev.low <= ePrev + 0.4 * atr
    : prev.close < before.close && latest.close < prev.low &&
      prev.high >= ePrev - 0.4 * atr;
  return continuation ? "M5_CONTINUATION" : null;
}

/**
 * One candidate at most per completed M5 bar, at most in its first 120
 * seconds. Scanning earlier bars as if live trades is forbidden.
 * A daily count is not a frequency or win-rate guarantee.
 */
export function scanHfmIntradayOpportunity(
  payload: HfmMt5Snapshot | null | undefined, now: Date = new Date(),
): IntradayScan {
  if (!Number.isFinite(now.getTime())) throw Error("Waktu scan tidak valid.");
  const wait = (reason: string) => blank(now, reason);
  if (!payload) return wait("Bridge HFM belum tersedia.");
  const result = inspectHfmMt5Snapshot(payload, now);
  if (!result.dataReady || !result.snapshot?.quote ||
      !result.snapshot.specification)
    return wait(result.blockers[0] ?? "Data tidak lolos validasi.");
  const {quote, specification, timeframes} = result.snapshot;
  const m5 = timeframes.M5?.bars, m15 = timeframes.M15?.bars,
    h1 = timeframes.H1?.bars;
  if (!m5 || !m15 || !h1 || m5.length < 65 || m15.length < 65 || h1.length < 65)
    return wait("Candle selesai M5/M15/H1 tidak cukup.");
  const lastM5 = m5.at(-1)!;
  const closedAtMs = Date.parse(lastM5.time) + 5 * 60_000;
  const age = now.getTime() - closedAtMs;
  if (age < 0 || age > 120_000)
    return wait("Tidak ada setup M5 baru dalam 120 detik setelah candle ditutup.");
  const m15Bias = trend(m15), h1Bias = trend(h1);
  if (!m15Bias || !h1Bias || m15Bias !== h1Bias)
    return wait("Tren EMA20/EMA50 M15 dan H1 belum searah.");
  const side = m15Bias;
  const closes = m5.map(b => b.close);
  const ema20 = emaSeries(closes, 20), atr = atr14(m5), rsi = rsi14(closes);
  if (!atr || !rsi || !ema20.length || atr < specification.tickSize * 8)
    return wait("ATR/RSI/EMA M5 belum valid.");
  if (quote.spread > atr * 0.25 ||
      quote.spread > Math.max(specification.minimumStopDistancePrice, atr * 0.25))
    return wait("Spread HFM terlalu lebar dibanding ATR M5.");
  const p = patternForSide(m5, side, atr, ema20, rsi);
  if (!p) return wait("Candle M5 terbaru belum mengonfirmasi pullback, breakout, atau kelanjutan tren.");
  const entryRaw = side === "BUY" ? quote.ask : quote.bid;
  // Reject chasing prices far from the candle that actually triggered the setup.
  if (Math.abs(entryRaw - lastM5.close) > Math.max(atr * 0.45, quote.spread * 2))
    return wait("Harga broker sudah terlalu jauh dari candle konfirmasi M5.");
  const entry = tickRound(entryRaw, specification.tickSize, specification.digits,
    side === "BUY" ? "UP" : "DOWN");
  const recent = m5.slice(-7);
  const swing = side === "BUY"
    ? Math.min(...recent.map(b => b.low))
    : Math.max(...recent.map(b => b.high));
  const riskFloor = Math.max(atr * 1.05,
    specification.minimumStopDistancePrice + quote.spread + specification.tickSize * 2,
    quote.spread * 3);
  const stopReference = side === "BUY"
    ? Math.min(swing - 0.12 * atr, entry - riskFloor)
    : Math.max(swing + 0.12 * atr, entry + riskFloor);
  const sl = tickRound(stopReference, specification.tickSize, specification.digits,
    side === "BUY" ? "DOWN" : "UP");
  const risk = Math.abs(entry - sl);
  if (!finite(risk) || risk > atr * 3.2)
    return wait("Stop struktural terlalu jauh; risiko tidak layak pada M5.");
  const tp = tickRound(entry + (side === "BUY" ? 1 : -1) * risk * 1.6,
    specification.tickSize, specification.digits,
    side === "BUY" ? "UP" : "DOWN");
  const rr = Math.abs(tp - entry) / risk;
  if (!finite(rr) || rr < 1.59 ||
      (side === "BUY" ? !(sl < entry && entry < tp) : !(tp < entry && entry < sl)))
    return wait("Pembulatan tick menghasilkan level yang tidak konsisten.");

  // Current price is an indicative quote, NOT a fill, spread/slippage may move.
  const confirmedM5AtUTC = new Date(closedAtMs).toISOString();
  const patternNames = {
    M5_PULLBACK: "Rebound dari EMA20 M5 setelah retracement.",
    M5_BREAKOUT: "Penembusan ekstrem delapan candle M5 sebelumnya.",
    M5_CONTINUATION: "Kelanjutan momentum M5 di sekitar EMA20.",
  } as const;
  const candidate: IntradayCandidate = {
    id: confirmedM5AtUTC + ":" + side + ":" + p,
    side, pattern: p, confirmedM5AtUTC,
    observedAtUTC: now.toISOString(),
    expiresAtUTC: new Date(closedAtMs + 120_000).toISOString(),
    indicativeEntry: entry, stopLoss: sl, takeProfit: tp,
    riskPrice: Number(risk.toFixed(specification.digits)),
    riskRewardGross: Number(rr.toFixed(2)),
    spreadAtObservation: quote.spread, rsiM5: Number(rsi.toFixed(2)),
    atrM5: Number(atr.toFixed(3)),
    notes: [
      "Tren EMA20/EMA50 M15 dan H1 searah " + side + ".",
      patternNames[p],
      "Entry indikatif = " + (side === "BUY" ? "Ask" : "Bid") +
        " HFM ketika diamati; tidak berlaku setelah kedaluwarsa.",
      "SL struktur M5/ATR dengan jarak minimum broker; TP indikatif 1.6R gross.",
      "Berita ekonomi, biaya transaksi, dan kemampuan fill belum diverifikasi.",
    ],
  };
  return {
    status: "CANDIDATE", reason: patternNames[p],
    candidate, checkedAtUTC: now.toISOString(),
    dataSource: "HFM_XAUUSDc_LOCAL_READ_ONLY_CLOSED_M5",
    strategyStatus: "EXPERIMENTAL_NOT_BACKTESTED",
  };
}
