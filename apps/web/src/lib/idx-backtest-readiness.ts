import type { ChartBar } from "./eod-chart-quality.ts";

export type EodBacktestProvenance = {
  symbol: string;
  source: string;
  currency: string;
  pricing: string;
  isRealtime: boolean;
  lastTradingDate: string;
  close: number;
};
export type BacktestDataFinding = {
  code: "INSUFFICIENT_HISTORY" | "INVALID_CANDLE" | "CHRONOLOGY" |
    "PROVENANCE" | "LATEST_MISMATCH" | "FUTURE_CANDLE" |
    "STALE_EOD" | "EXTREME_CLOSE_MOVE" | "EXTREME_OPEN_GAP" |
    "LONG_CALENDAR_INTERVAL";
  date: string | null;
  severity: "BLOCK" | "REVIEW";
  description: string;
};
export type BacktestDataReadiness = {
  status: "BLOCKED" | "REVIEW" | "READY";
  checkedCandles: number;
  totalFindings: number;
  findings: BacktestDataFinding[];
  findingsTruncated: boolean;
  latestTradingDate: string | null;
  scope: "UNADJUSTED_EOD_INTEGRITY_NOT_CORPORATE_ACTION_VERIFICATION";
};

const dayMs = 86_400_000;
const dateEpoch = (date: string): number | null => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const time = Date.parse(date + "T00:00:00.000Z");
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === date
    ? time : null;
};
const sameNumber = (a: number, b: number) =>
  Number.isFinite(a) && Number.isFinite(b)
  && Math.abs(a - b) <= Math.max(1e-8, Math.abs(b)*1e-9);

/**
 * Read-only preflight for a historical EOD research backtest.
 * No quote replacement, no assumed exchange calendar, no external provider calls.
 * A REVIEW is a potential *real* price event or corporate action, not proof of bad data.
 */
export function assessEodBacktestReadiness(
  bars: ChartBar[], provenance: EodBacktestProvenance, now: Date = new Date(),
): BacktestDataReadiness {
  const all: BacktestDataFinding[] = [];
  const add = (code: BacktestDataFinding["code"], severity: BacktestDataFinding["severity"],
    description: string, date: string | null = null) => {
    all.push({ code, severity, description, date });
  };
  if (bars.length < 60 || bars.length > 2000) {
    add("INSUFFICIENT_HISTORY","BLOCK","Backtest memerlukan 60–2.000 candle harian asli.");
  }
  if (provenance.source !== "EODHD" || provenance.pricing !== "UNADJUSTED_OHLC"
    || provenance.currency !== "IDR" || provenance.isRealtime !== false
    || !/^[A-Z0-9]{2,7}$/.test(provenance.symbol)) {
    add("PROVENANCE", "BLOCK", "Sumber/currency/timeframe tidak sesuai kontrak riset IDX.");
  }
  if (!Number.isFinite(now.getTime())) {
    add("PROVENANCE", "BLOCK", "Jam verifikasi tidak valid.");
  }
  const today = Number.isFinite(now.getTime())
    ? Date.parse(now.toISOString().slice(0,10) + "T00:00:00.000Z") : null;
  let previous: ChartBar | null = null;
  let prevEpoch: number | null = null;
  for (const bar of bars) {
    const epoch = dateEpoch(bar.date);
    if (epoch === null || ![bar.open,bar.high,bar.low,bar.close].every(
        v => Number.isFinite(v) && v > 0)
      || bar.high < Math.max(bar.open,bar.low,bar.close)
      || bar.low > Math.min(bar.open,bar.high,bar.close)
      || (bar.volume !== null && (!Number.isSafeInteger(bar.volume) || bar.volume < 0))) {
      add("INVALID_CANDLE", "BLOCK", "Candle atau volume tidak valid.", bar.date);
      previous = null; prevEpoch = epoch;
      continue;
    }
    if (prevEpoch !== null && epoch <= prevEpoch) {
      add("CHRONOLOGY","BLOCK","Timestamp candle harus unik dan terurut.",bar.date);
    }
    if (today !== null && epoch > today) {
      add("FUTURE_CANDLE","BLOCK","Candle bertanggal lebih baru dari tanggal pemeriksaan.",bar.date);
    }
    if (previous && prevEpoch !== null && epoch > prevEpoch) {
      const closeChange = Math.abs(bar.close / previous.close - 1)*100;
      const openGap = Math.abs(bar.open / previous.close - 1)*100;
      if (closeChange >= 20) {
        add("EXTREME_CLOSE_MOVE","REVIEW",
          "Perubahan penutupan >=20%; bisa merupakan aksi korporasi atau pergerakan asli.",bar.date);
      }
      if (openGap >= 20) {
        add("EXTREME_OPEN_GAP","REVIEW",
          "Gap pembukaan >=20%; perlu cek split/dividen/suspensi.",bar.date);
      }
      if ((epoch-prevEpoch)/dayMs > 9) {
        add("LONG_CALENDAR_INTERVAL","REVIEW",
          "Jeda antarcandle >9 hari kalender; belum dibandingkan dengan kalender BEI.",bar.date);
      }
    }
    previous = bar;
    prevEpoch = epoch;
  }
  const latest = bars.at(-1);
  if (!latest || latest.date !== provenance.lastTradingDate
    || !sameNumber(latest.close, provenance.close)) {
    add("LATEST_MISMATCH","BLOCK","Penutupan/tanggal analisis tidak sesuai dengan candle backtest terbaru.");
  }
  if (latest && today !== null) {
    const end = dateEpoch(latest.date);
    if (end !== null && today-end > 7*dayMs) {
      add("STALE_EOD","REVIEW",
        "Penutupan terakhir lebih dari tujuh hari kalender sebelum pemeriksaan.",latest.date);
    }
  }
  const status = all.some(x=>x.severity==="BLOCK") ? "BLOCKED"
    : all.some(x=>x.severity==="REVIEW") ? "REVIEW" : "READY";
  return {
    status, checkedCandles: bars.length, totalFindings: all.length,
    findings: all.slice(-16), findingsTruncated: all.length>16,
    latestTradingDate:latest?.date??null,
    scope:"UNADJUSTED_EOD_INTEGRITY_NOT_CORPORATE_ACTION_VERIFICATION",
  };
}
