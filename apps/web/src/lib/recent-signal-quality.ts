import { inspectCandleQuality, type CandleQualityReport } from "./eod-chart-quality.ts";
import type { Candle } from "./market-csv.ts";

export type RecentSignalQuality = {
  basis: "LAST_30_EOD_SESSIONS_WITH_PRIOR_COMPARISON";
  startDate: string | null;
  endDate: string | null;
  reviewedSessions: number;
  recent: CandleQualityReport;
  historicalFlagsOutsideWindow: number;
  explanatoryNote: string;
};

/**
 * Signal readiness concerns only the last 30 completed EOD bars. A single
 * preceding candle is used solely to measure the first window bar's gap and
 * close change. Older corporate actions are still disclosed, not erased.
 */
export function inspectRecentSignalQuality(
  candles: Candle[],
  fullReport?: CandleQualityReport,
): RecentSignalQuality {
  const full = fullReport ?? inspectCandleQuality(candles);
  const reviewed = candles.slice(-30);
  const input = candles.slice(-31);
  const report = inspectCandleQuality(input);
  const preceding = input.length > reviewed.length
    ? inspectCandleQuality(input.slice(0, 1))
    : null;
  const firstDate = reviewed.at(0)?.time.slice(0, 10) ?? null;
  const flags = report.flags.filter(flag => firstDate === null || flag.date >= firstDate);
  const recentCount = Math.max(0, report.totalFlags - (preceding?.totalFlags ?? 0));
  const recent: CandleQualityReport = {
    ...report,
    totalFlags: recentCount,
    status: recentCount > 0 ? "REVIEW" : "NO_FLAGS",
    flags: flags.slice(-20),
    truncated: recentCount > flags.length,
  };
  return {
    basis: "LAST_30_EOD_SESSIONS_WITH_PRIOR_COMPARISON",
    startDate: firstDate,
    endDate: reviewed.at(-1)?.time.slice(0, 10) ?? null,
    reviewedSessions: reviewed.length,
    recent,
    historicalFlagsOutsideWindow: Math.max(0, full.totalFlags - recentCount),
    explanatoryNote:
      "Hanya anomali 30 candle EOD terakhir memblokir rencana teknikal baru. " +
      "Anomali lebih lama tetap dilaporkan dalam QC historis terpisah. " +
      "Pemeriksaan ini tidak memverifikasi aksi korporasi, suspensi, atau kalender resmi.",
  };
}
