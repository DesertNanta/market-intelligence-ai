import type { Candle } from "./market-csv";

/** Descriptive data-quality flags: none of these prove a vendor error. */
export type CandleQualityFlag = {
  date: string;
  code: "LARGE_CLOSE_MOVE" | "LARGE_OPEN_GAP" | "LONG_CALENDAR_BREAK" | "FLAT_ZERO_VOLUME";
  detail: string;
  magnitudePct: number | null;
};

export type CandleQualityReport = {
  status: "REVIEW" | "NO_FLAGS";
  totalFlags: number;
  flags: CandleQualityFlag[];
  truncated: boolean;
  basis: "UNADJUSTED_PROVIDER_EOD";
};

export type ChartBar = {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
};

export type WeeklyBar = ChartBar & {
  lastSessionDate: string;
  sessions: number;
  currentCalendarWeek: boolean;
};

function validateAscending(candles: Candle[]): void {
  let prior = Number.NEGATIVE_INFINITY;
  for (const candle of candles) {
    if (
      !Number.isFinite(candle.epoch) ||
      candle.epoch <= prior ||
      !Number.isFinite(candle.open) || !Number.isFinite(candle.high) ||
      !Number.isFinite(candle.low) || !Number.isFinite(candle.close) ||
      candle.low <= 0 || candle.high < Math.max(candle.open, candle.close, candle.low) ||
      candle.low > Math.min(candle.open, candle.close, candle.high)
    ) {
      throw new Error("Candle input tidak valid atau tidak berurutan.");
    }
    prior = candle.epoch;
  }
}

export function toChartBars(candles: Candle[], count: number): ChartBar[] {
  validateAscending(candles);
  return candles.slice(-count).map((r) => ({
    date: r.time.slice(0, 10),
    open: r.open,
    high: r.high,
    low: r.low,
    close: r.close,
    volume: r.volume,
  }));
}

function isoWeekMonday(epoch: number): string {
  const d = new Date(epoch);
  const weekday = d.getUTCDay();
  d.setUTCDate(d.getUTCDate() - ((weekday + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/**
 * Weekly OHLCV derived from provided daily bars, NOT a separate provider feed.
 * The current calendar week may be incomplete and must be labeled as such.
 */
export function aggregateCalendarWeeks(candles: Candle[], now: Date = new Date()): WeeklyBar[] {
  validateAscending(candles);
  const currentWeek = isoWeekMonday(now.getTime());
  const result: WeeklyBar[] = [];
  for (const candle of candles) {
    const week = isoWeekMonday(candle.epoch);
    const prev = result[result.length - 1];
    if (!prev || prev.date !== week) {
      result.push({
        date: week,
        lastSessionDate: candle.time.slice(0, 10),
        open: candle.open,
        high: candle.high,
        low: candle.low,
        close: candle.close,
        volume: candle.volume,
        sessions: 1,
        currentCalendarWeek: week === currentWeek,
      });
    } else {
      prev.high = Math.max(prev.high, candle.high);
      prev.low = Math.min(prev.low, candle.low);
      prev.close = candle.close;
      // Null means volume is incomplete, not a fabricated zero.
      prev.volume = prev.volume === null || candle.volume === null
        ? null : prev.volume + candle.volume;
      prev.sessions++;
      prev.lastSessionDate = candle.time.slice(0, 10);
    }
  }
  return result;
}

/**
 * Thresholds are screening heuristics, NOT IDX exchange limits.
 * Unadjusted stock history can legitimately move sharply for corporate actions,
 * illiquidity, suspension, or actual trading, so never automatically replace bars.
 */
export function inspectCandleQuality(candles: Candle[]): CandleQualityReport {
  validateAscending(candles);
  const all: CandleQualityFlag[] = [];
  const flag = (date: string, code: CandleQualityFlag["code"], detail: string, magnitudePct: number | null) => {
    all.push({ date, code, detail, magnitudePct });
  };
  for (let i = 0; i < candles.length; i++) {
    const row = candles[i];
    const date = row.time.slice(0, 10);
    if (row.volume === 0 && row.open === row.close && row.high === row.low) {
      flag(date, "FLAT_ZERO_VOLUME", "Tidak ada volume dan seluruh OHLC sama; periksa status perdagangan atau data penyedia.", null);
    }
    if (i === 0) continue;
    const prev = candles[i - 1];
    const closeMove = Math.abs((row.close / prev.close - 1) * 100);
    const openGap = Math.abs((row.open / prev.close - 1) * 100);
    const calendarGap = (row.epoch - prev.epoch) / 86_400_000;
    if (closeMove >= 20) {
      flag(date, "LARGE_CLOSE_MOVE", "Perubahan penutupan harian ≥20%; periksa pergerakan pasar dan aksi korporasi.", closeMove);
    }
    if (openGap >= 20) {
      flag(date, "LARGE_OPEN_GAP", "Gap open terhadap close sebelumnya ≥20%; periksa corporate action atau keabsahan sumber.", openGap);
    }
    if (calendarGap > 9) {
      flag(date, "LONG_CALENDAR_BREAK", "Tidak ada candle selama lebih dari 9 hari kalender; mungkin suspensi/libur/data terputus.", null);
    }
  }
  const visible = all.slice(-20);
  return {
    status: all.length ? "REVIEW" : "NO_FLAGS",
    totalFlags: all.length,
    flags: visible,
    truncated: all.length > visible.length,
    basis: "UNADJUSTED_PROVIDER_EOD",
  };
}
