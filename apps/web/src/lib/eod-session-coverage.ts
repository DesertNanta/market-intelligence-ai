import type { Candle } from "./market-csv.ts";

/**
 * Date-only screening of gaps between EOD candles.
 *
 * Excludes Saturday/Sunday only. It has NO official IDX holiday/suspension
 * calendar, so weekdays without candles are candidates for manual review,
 * never verified missing trading sessions or provider errors.
 */
export type EodWeekdayGap = {
  previousCandleDate: string;
  nextCandleDate: string;
  weekdaysWithoutBar: number;
  firstWeekdayDate: string;
  lastWeekdayDate: string;
};

export type EodSessionCoverage = {
  status: "NO_WEEKDAY_CANDIDATES" | "REVIEW_MARKET_CALENDAR" | "INSUFFICIENT";
  candleCount: number;
  intervalCount: number;
  gapIntervalCount: number;
  weekdayDatesWithoutBar: number;
  gaps: EodWeekdayGap[];
  truncated: boolean;
  basis: "UTC_WEEKDAYS_EXCLUDING_WEEKENDS_HOLIDAYS_UNVERIFIED";
};

const dayMs = 86_400_000;
const maxVisibleGaps = 12;

function dayStart(candle: Candle): number {
  if (!Number.isFinite(candle.epoch)) throw new Error("Tanggal candle EOD tidak valid.");
  const d = new Date(candle.epoch);
  const time = d.toISOString().slice(0, 10);
  if (candle.time.slice(0, 10) !== time) {
    throw new Error("Tanggal candle EOD tidak konsisten.");
  }
  return Date.parse(time + "T00:00:00.000Z");
}

function isWeekday(epoch: number): boolean {
  const day = new Date(epoch).getUTCDay();
  return day >= 1 && day <= 5;
}

/**
 * Returns conservative candidate gap spans. Does not query third-party
 * calendars, change candle history, or use additional EODHD quota.
 */
export function inspectEodSessionCoverage(candles: Candle[]): EodSessionCoverage {
  const gaps: EodWeekdayGap[] = [];
  let weekdayDatesWithoutBar = 0;
  let prevDate: number | null = null;
  let prevLabel = "";

  for (const candle of candles) {
    const date = dayStart(candle);
    const label = new Date(date).toISOString().slice(0, 10);
    if (prevDate !== null) {
      if (date <= prevDate) {
        throw new Error("Tanggal candle EOD harus unik dan terurut.");
      }
      let count = 0;
      let first = "";
      let last = "";
      for (let day = prevDate + dayMs; day < date; day += dayMs) {
        if (!isWeekday(day)) continue;
        const missingDate = new Date(day).toISOString().slice(0, 10);
        if (!first) first = missingDate;
        last = missingDate;
        count++;
      }
      if (count > 0) {
        gaps.push({
          previousCandleDate: prevLabel,
          nextCandleDate: label,
          weekdaysWithoutBar: count,
          firstWeekdayDate: first,
          lastWeekdayDate: last,
        });
        weekdayDatesWithoutBar += count;
      }
    }
    prevDate = date;
    prevLabel = label;
  }

  const status = candles.length < 2 ? "INSUFFICIENT"
    : gaps.length > 0 ? "REVIEW_MARKET_CALENDAR" : "NO_WEEKDAY_CANDIDATES";
  return {
    status,
    candleCount: candles.length,
    intervalCount: Math.max(0, candles.length - 1),
    gapIntervalCount: gaps.length,
    weekdayDatesWithoutBar,
    gaps: gaps.slice(-maxVisibleGaps),
    truncated: gaps.length > maxVisibleGaps,
    basis: "UTC_WEEKDAYS_EXCLUDING_WEEKENDS_HOLIDAYS_UNVERIFIED",
  };
}
