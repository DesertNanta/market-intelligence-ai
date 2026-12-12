import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {assessUsNewsGuard} from "../src/lib/us-macro-high-impact.ts";
import {assessHfmGoldDisplayGate} from "../src/lib/hfm-gold-display-gate.ts";

const now=new Date("2026-12-12T12:00:00Z");
function calendar(overrides={}){
  return {
    source:"OFFICIAL_BLS_FED",status:"AVAILABLE",reason:null,
    fetchedAtUTC:"2026-12-12T11:59:30Z",
    fromUTC:"2026-12-11T00:00:00Z",
    throughUTC:"2026-12-30T00:00:00Z",
    supplementaryCoverage:{bea:"AVAILABLE",census:"AVAILABLE"},
    events:[],...overrides,
  };
}
test("HFM technical entry visuals remain hidden unless fresh broker AND official calendar",()=>{
  const clear=assessUsNewsGuard(calendar(),now);
  assert.equal(clear.status,"NO_BLACKOUT_DETECTED");
  assert.deepEqual(assessHfmGoldDisplayGate(true,true,clear),
    {status:"RESEARCH_ONLY",showLevels:true});
  assert.deepEqual(assessHfmGoldDisplayGate(false,true,clear),
    {status:"WAIT_DATA",showLevels:false});
  assert.deepEqual(assessHfmGoldDisplayGate(true,false,clear),
    {status:"WAIT_TECHNICAL",showLevels:false});
  assert.deepEqual(assessHfmGoldDisplayGate(true,true,assessUsNewsGuard(null,now)),
    {status:"WAIT_NEWS",showLevels:false});
});
test("missing supplementary official coverage blocks old under-specified source",()=>{
  const missing=calendar({supplementaryCoverage:undefined});
  assert.equal(assessUsNewsGuard(missing,now).status,"CALENDAR_UNVERIFIED");
  const incomplete=calendar({supplementaryCoverage:{bea:"AVAILABLE",census:"UNVERIFIED"}});
  assert.equal(assessUsNewsGuard(incomplete,now).status,"CALENDAR_UNVERIFIED");
  const expired=calendar({fetchedAtUTC:"2026-12-12T11:00:00Z"});
  assert.equal(assessUsNewsGuard(expired,now).status,"CALENDAR_UNVERIFIED");
});
test("official known blackout overrides complete calendars in both Gold panels",()=>{
  const event={
    id:"BLS:CPI:2026-12-12T12:20:00.000Z",kind:"CPI",
    label:"Consumer Price Index",atUTC:"2026-12-12T12:20:00.000Z",
    actual:null,estimate:null,previous:null,period:null,country:"US",
    priority:"HIGH_CATEGORY_HEURISTIC",
  };
  const risk=assessUsNewsGuard(calendar({events:[event]}),now);
  assert.equal(risk.status,"BLACKOUT");
  assert.deepEqual(assessHfmGoldDisplayGate(true,true,risk),
    {status:"WAIT_NEWS",showLevels:false});
});
test("HFM technical chart, level cards and M5 scanner share the same parent-owned news calendar",()=>{
  const parent=readFileSync(new URL("../src/components/hfm-mt5-readonly-panel.tsx",import.meta.url),"utf8");
  const child=readFileSync(new URL("../src/components/hfm-intraday-opportunity-panel.tsx",import.meta.url),"utf8");
  const hook=readFileSync(new URL("../src/lib/use-hfm-official-us-calendar.ts",import.meta.url),"utf8");
  assert.match(parent,/const newsCalendar=useHfmOfficialUsCalendar\(enabled\)/);
  assert.match(parent,/const displayGate=assessHfmGoldDisplayGate\(/);
  assert.match(parent,/plan=\{displayGate\.showLevels\?\{/);
  assert.match(parent,/\{displayGate\.showLevels&&\(\s*<div/);
  assert.match(parent,/enabled=\{enabled\} newsCalendar=\{newsCalendar\}/);
  assert.match(child,/newsCalendar: UsMacroCalendar \| null/);
  assert.doesNotMatch(child,/fetch\("\/api\/macro\/us-high-impact"/);
  assert.match(hook,/payload\.tradeReady!==false\|\|payload\.liveReleaseFeed!==false/);
  assert.match(hook,/if\(alive\)setCalendar\(null\)/);
});
