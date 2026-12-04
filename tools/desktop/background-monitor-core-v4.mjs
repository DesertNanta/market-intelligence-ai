/**
 * Shared, side-effect free decision engine used by the Windows background
 * monitor. Use exactly the same V4 paper analysis as the Gold web UI.
 * NEVER interpret an indicative paper quote as a filled broker order.
 */
import {evaluateHfmV4PaperSignal} from "../../apps/web/src/lib/hfm-v4-paper-signal.ts";
import {v4SignalAlertCandidate} from "../../apps/web/src/lib/hfm-v4-signal-alert.ts";

export const MONITOR_INTERVAL_MS=5000;
export const ACTIVE_BROWSER_MS=20000;

export function backgroundSignalDecision(snapshot,now,state,{
  browserActive=false,
}={}){
  const analysis=evaluateHfmV4PaperSignal(snapshot,now);
  const candidate=v4SignalAlertCandidate(analysis,now);
  if(!state.enabled||!candidate)
    return {analysis,candidate:null,notify:false,nextSeenId:state.lastSeenId??null};
  if(state.lastSeenId===candidate.id)
    return {analysis,candidate,notify:false,nextSeenId:state.lastSeenId};
  // First valid quote after initial opt-in can be the old/current candle:
  // baseline without sending a notification for a possibly stale setup.
  const first=typeof state.lastSeenId!=="string";
  const startedAt=Number.isFinite(state.enabledAtMs)?state.enabledAtMs:now.valueOf();
  const newCandle=Date.parse(candidate.candleAt)>=startedAt;
  return {
    analysis,candidate,
    notify:!browserActive&&(!first||newCandle),
    nextSeenId:candidate.id,
  };
}
export function allowedBrowserOrigin(origin){
  return origin==="http://localhost:3000"||
    origin==="http://127.0.0.1:3000";
}
export function validMonitorSettings(value){
  return value!==null&&typeof value==="object"&&!Array.isArray(value)&&
    typeof value.enabled==="boolean"&&
    (value.lastSeenId===null||
      typeof value.lastSeenId==="string"&&value.lastSeenId.length<=160);
}
