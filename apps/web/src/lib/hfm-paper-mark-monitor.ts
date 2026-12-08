/** Research-only mark-to-quote monitor for immutable HFM V2-A paper OPEN.
 *
 * This never creates or closes paper positions, infers broker fills,
 * or uses account balances/lot sizes. It uses the executable exit side:
 * BUY -> observed Bid, SELL -> observed Ask. R here is mark-to-quote
 * WITHOUT assumed exit slippage, commissions or swaps, not realized R.
 */
import type { HfmMt5Snapshot } from "./hfm-mt5-bridge";
import type { HfmResearchView } from "./hfm-v2-research";

export type PaperOpen = NonNullable<HfmResearchView["paper"]["openPosition"]>;

export type PaperMarkMonitor = {
  status: "NO_POSITION" | "WAIT_QUOTE" | "OBSERVED";
  reason: string;
  quoteSide: "Bid" | "Ask" | null;
  quotePrice: number | null;
  bid: number | null;
  ask: number | null;
  spread: number | null;
  tickAtUTC: string | null;
  tickAgeSeconds: number | null;
  moveInPrice: number | null;
  floatingMarkR: number | null;
  distanceToStopPrice: number | null;
  distanceToTargetPrice: number | null;
  progressPct: number | null;
  timeoutAtUTC: string | null;
  secondsUntilTimeout: number | null;
  deadlineExceeded: boolean;
  priceLevelCrossed: boolean;
};

function finitePositive(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/** Only trusted backend OPEN data may generate a countdown. */
export function assessPaperPosition(
  position: HfmResearchView["paper"]["openPosition"],
  snapshot: HfmMt5Snapshot | null,
  now: Date,
): PaperMarkMonitor {
  const nowMs = now.getTime();
  const timeout = position?.timeoutAtUTC ?? null;
  const expiryMs = timeout === null ? NaN : Date.parse(timeout);
  const validExpiry = Number.isFinite(nowMs) && Number.isFinite(expiryMs) &&
    position !== null && expiryMs > Date.parse(position.openedAtUTC);
  const remainingSeconds = validExpiry
    ? Math.max(0, Math.ceil((expiryMs - nowMs) / 1000)) : null;
  const base: PaperMarkMonitor = {
    status: position ? "WAIT_QUOTE" : "NO_POSITION",
    reason: position ? "Memeriksa kuotasi HFM terbaru." : "Tidak ada posisi paper terbuka.",
    quoteSide: null, quotePrice: null, bid: null, ask: null, spread: null,
    tickAtUTC: null, tickAgeSeconds: null, moveInPrice: null,
    floatingMarkR: null, distanceToStopPrice: null,
    distanceToTargetPrice: null, progressPct: null,
    timeoutAtUTC: validExpiry ? timeout : null,
    secondsUntilTimeout: remainingSeconds,
    deadlineExceeded: validExpiry && nowMs >= expiryMs,
    priceLevelCrossed: false,
  };
  if (!position) return base;
  if (!snapshot || !Number.isFinite(nowMs) ||
      snapshot.version !== "HFM_MT5_BRIDGE_V1" ||
      snapshot.platform !== "MT5" || snapshot.broker !== "HFM" ||
      snapshot.symbol !== "XAUUSDc" || snapshot.mode !== "LOCAL_READ_ONLY" ||
      snapshot.brokerVerified !== true || snapshot.status !== "LIVE" ||
      !snapshot.quote || !snapshot.specification) {
    return {...base, reason: "Kuotasi HFM belum LIVE/terverifikasi. Floating R disembunyikan."};
  }
  const {quote} = snapshot;
  const generated = Date.parse(snapshot.generatedAt);
  const tickAt = Date.parse(quote.tickAt);
  const calculatedTickAge = (nowMs - tickAt) / 1000;
  const generatedTickAge = (generated - tickAt) / 1000;
  const quoteValid = Number.isFinite(generated) && Number.isFinite(tickAt) &&
    generated <= nowMs + 5000 && nowMs - generated <= 12000 &&
    tickAt <= nowMs + 5000 && calculatedTickAge <= 15 &&
    Number.isFinite(quote.tickAgeSeconds) && quote.tickAgeSeconds >= -5 &&
    Math.abs(generatedTickAge - quote.tickAgeSeconds) <= 3 &&
    finitePositive(quote.bid) && finitePositive(quote.ask) &&
    quote.ask > quote.bid && Number.isFinite(quote.spread) &&
    quote.spread >= 0 && Math.abs(quote.spread - (quote.ask - quote.bid)) <= 0.1;
  if (!quoteValid) {
    return {...base, reason: "Timestamp atau Bid/Ask HFM stale/tidak konsisten; floating R dinonaktifkan."};
  }
  const risk = Math.abs(position.entryReference - position.stop);
  if (!finitePositive(risk) || !finitePositive(position.entryReference) ||
      !finitePositive(position.stop) || !finitePositive(position.target) ||
      !(position.side === "BUY"
        ? position.stop < position.entryReference && position.entryReference < position.target
        : position.target < position.entryReference && position.entryReference < position.stop)) {
    return {...base, reason: "Level paper OPEN tidak valid."};
  }
  const mark = position.side === "BUY" ? quote.bid : quote.ask;
  const move = position.side === "BUY" ? mark - position.entryReference :
    position.entryReference - mark;
  const distanceToStop = position.side === "BUY" ? mark - position.stop :
    position.stop - mark;
  const distanceToTarget = position.side === "BUY" ? position.target - mark :
    mark - position.target;
  const span = position.target - position.stop;
  const progress = position.side === "BUY"
    ? (mark - position.stop) / span : (position.stop - mark) / (-span);
  const observedValues = [mark, move, distanceToStop, distanceToTarget, progress, move/risk];
  if (!observedValues.every(Number.isFinite)) {
    return {...base, reason: "Perhitungan mark-to-quote tidak finite."};
  }
  return {
    ...base, status: "OBSERVED",
    reason: "Estimasi mark-to-quote dari harga broker; bukan hasil CLOSE dan belum termasuk slippage.",
    quoteSide: position.side === "BUY" ? "Bid" : "Ask",
    quotePrice: mark, bid: quote.bid, ask: quote.ask, spread: quote.spread,
    tickAtUTC: quote.tickAt,
    tickAgeSeconds: Math.max(0, calculatedTickAge),
    moveInPrice: move, floatingMarkR: move / risk,
    distanceToStopPrice: distanceToStop,
    distanceToTargetPrice: distanceToTarget,
    progressPct: Math.min(100, Math.max(0, progress*100)),
    priceLevelCrossed: distanceToStop <= 0 || distanceToTarget <= 0,
  };
}
