/**
 * Safety-only presentation gate for HFM closed-candle research. Does NOT
 * make any technical setup an executable broker trade.
 */
import type {UsNewsGuard} from "./us-macro-high-impact.ts";

export type HfmGoldDisplayStatus=
  "WAIT_DATA"|"WAIT_TECHNICAL"|"WAIT_NEWS"|"RESEARCH_ONLY";
export function assessHfmGoldDisplayGate(
  dataReady:boolean,technicalSetup:boolean,newsGuard:UsNewsGuard,
):{status:HfmGoldDisplayStatus;showLevels:boolean}{
  if(!dataReady)return {status:"WAIT_DATA",showLevels:false};
  if(!technicalSetup)return {status:"WAIT_TECHNICAL",showLevels:false};
  if(newsGuard.status!=="NO_BLACKOUT_DETECTED")
    return {status:"WAIT_NEWS",showLevels:false};
  // Even with all checks passed, this is only a research visualization.
  return {status:"RESEARCH_ONLY",showLevels:true};
}
