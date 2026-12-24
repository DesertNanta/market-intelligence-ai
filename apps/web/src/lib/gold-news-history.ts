import type {GoldNewsBrief,GoldNewsKind,NewsImpactFamily} from "./gold-high-impact-hub.ts";

export type GoldNewsHistoryMode="ALL"|"PAST"|"UPCOMING";
export type GoldNewsHistoryFilter={
  mode:GoldNewsHistoryMode;
  family:NewsImpactFamily|"ALL";
  kind:GoldNewsKind|"ALL";
  date:string;
};
const parts=(stamp:string,zone:string)=>{
  const d=new Date(stamp);
  if(!Number.isFinite(d.getTime()))return null;
  const pts=new Intl.DateTimeFormat("en-GB",{
    timeZone:zone,day:"2-digit",month:"2-digit",year:"numeric",
  }).formatToParts(d);
  const find=(kind:string)=>pts.find(x=>x.type===kind)?.value;
  const y=find("year"),m=find("month"),day=find("day");
  return y&&m&&day?y+"-"+m+"-"+day:null;
};
/**
 * Completed news clocks are displayed as WITA calendar dates. FOMC
 * all-day meeting dates are displayed in US Eastern instead of a
 * fabricated statement time in WITA. No browser local TZ dependence.
 */
export function goldNewsDateKey(event:GoldNewsBrief):string|null{
  return parts(event.releaseAtUTC,event.allDayEastern?
    "America/New_York":"Asia/Makassar");
}
export function selectGoldNewsEvents(
  events:readonly GoldNewsBrief[],filter:GoldNewsHistoryFilter,
  now:Date=new Date(),
):GoldNewsBrief[]{
  const t=now.getTime();
  if(!Number.isFinite(t))return [];
  const selected=events.filter(e=>{
    const at=Date.parse(e.releaseAtUTC);
    if(!Number.isFinite(at))return false;
    if(filter.mode==="PAST"&&at>t)return false;
    if(filter.mode==="UPCOMING"&&at<=t)return false;
    if(filter.kind!=="ALL"&&e.kind!==filter.kind)return false;
    if(filter.family!=="ALL"&&
      (e.kind==="CPI"||e.kind==="PPI"||e.kind==="PCE"?
        "INFLATION":e.kind==="FOMC"?"FED":
        e.kind==="NFP"||e.kind==="UNEMPLOYMENT"||e.kind==="JOLTS"||
        e.kind==="ECI"||e.kind==="JOBLESS_CLAIMS"||e.kind==="ADP"?
          "LABOR":e.kind==="GDP"||e.kind==="RETAIL_SALES"||
          e.kind==="ISM_MANUFACTURING"||e.kind==="ISM_SERVICES"||
          e.kind==="DURABLE_GOODS"?"ACTIVITY":
          e.kind==="FED_SPEECH"?"FED":"RISK")!==filter.family)return false;
    if(filter.date&&goldNewsDateKey(e)!==filter.date)return false;
    return true;
  });
  // Recent historical news first, then future schedules nearest first.
  // Every category uses identical ordering/selection.
  return selected.sort((a,b)=>{
    const x=Date.parse(a.releaseAtUTC),y=Date.parse(b.releaseAtUTC);
    const pastX=x<=t,pastY=y<=t;
    return pastX!==pastY?(pastX?-1:1):
      pastX?(y-x||a.kind.localeCompare(b.kind)):
      (x-y||a.kind.localeCompare(b.kind));
  });
}
