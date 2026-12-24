import type { RankedIdxCandidate } from "./idx-market-recommendations.ts";

export type ScreeningRejection = {
  reason: string;
  stocks: number;
};

/**
 * Group documented reasons across the bounded EOD universe.
 * These are per-stock rejection counts, not a number of failed
 * transactions or a claim about the whole IDX universe.
 * A stock can fail several filters.
 */
export function summarizeIdxScreenRejections(
  candidates: Pick<RankedIdxCandidate,"symbol"|"eligibleBuy"|"eligibilityReasons">[],
): ScreeningRejection[] {
  const byReason=new Map<string,Set<string>>();
  for(const candidate of candidates){
    if(candidate.eligibleBuy)continue;
    for(const reason of new Set(candidate.eligibilityReasons)){
      if(!reason.trim())continue;
      const stocks=byReason.get(reason)??new Set<string>();
      stocks.add(candidate.symbol);
      byReason.set(reason,stocks);
    }
  }
  return [...byReason].map(([reason,stocks])=>({reason,stocks:stocks.size}))
    .sort((a,b)=>b.stocks-a.stocks||a.reason.localeCompare(b.reason));
}


/**
 * Non-actionable watch-only candidates: the existing BUY plan passed every
 * local technical veto EXCEPT relative volume. Fundamental data remains
 * explicitly unverified; these are never eligible buys or orders.
 *
 * No price/quote requests. Uses only authenticated discovery response.
 */
export function selectIdxTechnicalWatch(
  candidates: RankedIdxCandidate[],max=3,
):RankedIdxCandidate[]{
  if(!Number.isInteger(max)||max<1||max>5)
    throw Error("Batas daftar pengamatan harus 1–5.");
  const rvolVeto="RVOL20 di bawah 0,70× atau tidak tersedia.";
  return candidates.filter(row=>
    !row.eligibleBuy &&
    row.fundamentals===null &&
    row.eligibilityReasons.length===1 &&
    row.eligibilityReasons[0]===rvolVeto &&
    row.summary.decision==="BUY" &&
    row.summary.recentQuality==="NO_FLAGS" &&
    row.summary.staleByCalendarDays===false &&
    Number.isFinite(row.summary.close) && row.summary.close>50 &&
    Number.isFinite(row.summary.entry) &&
    Number.isFinite(row.summary.stopLoss) &&
    Number.isFinite(row.summary.takeProfit1) &&
    row.summary.entry!==null && row.summary.stopLoss!==null &&
    row.summary.takeProfit1!==null &&
    row.summary.entry>=row.summary.close &&
    row.summary.stopLoss<row.summary.entry &&
    row.summary.takeProfit1>row.summary.entry &&
    row.estimated20DayTurnoverIdr!==null &&
    Number.isFinite(row.estimated20DayTurnoverIdr) &&
    row.estimated20DayTurnoverIdr>=1_000_000_000
  ).sort((a,b)=>
    // Valid but still below-threshold RVOL ranks closer to the gate first;
    // missing RVOL remains last, never imputed as zero in the display.
    (b.summary.relativeVolume20??-1)-(a.summary.relativeVolume20??-1) ||
    (b.estimated20DayTurnoverIdr??0)-(a.estimated20DayTurnoverIdr??0) ||
    a.symbol.localeCompare(b.symbol)
  ).slice(0,max);
}
