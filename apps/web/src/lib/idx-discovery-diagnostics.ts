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
