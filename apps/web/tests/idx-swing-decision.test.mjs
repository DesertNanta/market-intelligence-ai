import test from "node:test";
import assert from "node:assert/strict";
import {analyzeIdxSwingDecision} from "../src/lib/idx-swing-decision.ts";
import {analyzeIdxEod} from "../src/lib/automatic-stock-analysis.ts";
import {analyzeIdxSupportPullback} from "../src/lib/idx-support-pullback.ts";
import {generateConditionalEodPlan} from "../src/lib/conditional-trade-plan.ts";
import {inspectRecentSignalQuality} from "../src/lib/recent-signal-quality.ts";
import {buildIdxDecisionBrief} from "../src/lib/idx-decision-brief.ts";

const DAY=86_400_000;
const fixture=()=>{
  const start=Date.UTC(2026,7,1);
  return Array.from({length:140},(_,i)=>{
    const close=i<110?1024+23*Math.sin(i*.43):
      1020+(i-110)*.9+7*Math.sin(i*.85);
    const epoch=start+i*DAY;
    return {time:new Date(epoch).toISOString(),epoch,
      open:close-1,high:close+10,low:close-10,
      close,volume:850_000+i*1500};
  });
};
const analyze=(bars=fixture(),rOverrides={})=>{
  const now=new Date(bars.at(-1).epoch+DAY);
  const report={...analyzeIdxEod("BBRI","Bank Rakyat Indonesia",bars,now),...rOverrides};
  const quality=inspectRecentSignalQuality(bars);
  const pull=analyzeIdxSupportPullback("BBRI",bars,report,quality,now);
  const swing=analyzeIdxSwingDecision(bars,report,pull,quality,now);
  const original=generateConditionalEodPlan("IDX","BBRI",bars,quality.recent,now);
  const brief=buildIdxDecisionBrief(report,original,quality,pull,swing);
  return {bars,now,report,pull,swing,brief,quality};
};

test("weekly/daily stage1 candidate maintains a below-close support entry and long-only risk ladder",()=>{
  const {report,pull,swing,brief}=analyze();
  assert.equal(pull.status,"WATCH_PULLBACK");
  assert.equal(swing.version,"IDX_SWING_EOD_V1");
  assert.ok(["WATCH_BUY","BUY_CONFIRMED_EOD"].includes(swing.status),JSON.stringify(swing));
  assert.ok(swing.weeklyWeeks>=13);
  assert.ok(swing.weeklyLastDate);
  assert.ok(swing.supportLow<=swing.entry&&swing.entry<=swing.supportHigh);
  assert.ok(swing.stopLoss<swing.supportLow);
  assert.ok(swing.supportHigh<report.close);
  assert.ok(swing.entry<swing.takeProfit1&&swing.takeProfit1<swing.takeProfit2);
  assert.ok(swing.rewardRisk1>=1.48);
  assert.equal(swing.isRealtime,false);
  assert.equal(swing.orderReady,false);
  assert.equal(swing.requiresManualConfirmation,true);
  assert.equal(brief.swingDecision.status,swing.status);
  assert.ok(brief.waitAt<brief.referenceClose);
  assert.equal(brief.mainLevels,null);
  assert.equal(brief.breakoutAlternative,null);
});
test("neutral daily trend with genuinely observed swing can expose hypothetical entry SL TP without publishing confirmed BUY",()=>{
  const original=analyze();
  assert.ok(original.pull.observedSupport);
  const report={...original.report,trend:"MIXED"};
  const pull=analyzeIdxSupportPullback("BBRI",original.bars,report,original.quality,original.now);
  assert.equal(pull.status,"NO_SETUP");
  assert.ok(pull.observedSupport);
  const swing=analyzeIdxSwingDecision(original.bars,report,pull,original.quality,original.now);
  assert.equal(swing.method,"NEUTRAL_SWING_PIVOT");
  assert.equal(swing.status,"WATCH_BUY");
  assert.ok(swing.entry<report.close);
  assert.ok(swing.stopLoss<swing.entry);
  assert.ok(swing.entry<swing.takeProfit1);
  assert.equal(swing.orderReady,false);
  const plan=generateConditionalEodPlan("IDX","BBRI",original.bars,original.quality.recent,original.now);
  const brief=buildIdxDecisionBrief(report,plan,original.quality,pull,swing);
  assert.equal(brief.action,"WATCH_PULLBACK");
  assert.match(brief.actionLabel,/PANTAU BUY/);
  assert.equal(brief.waitAt,swing.entry);
});
test("no true pivot support or an invalid stale source never manufactures neutral entry",()=>{
  const orig=analyze();
  const report={...orig.report,trend:"MIXED"};
  const none={...orig.pull,status:"NO_SETUP",observedSupport:null,
    entry:null,zoneLow:null,zoneHigh:null,stopLoss:null,takeProfit1:null,takeProfit2:null};
  const wait=analyzeIdxSwingDecision(orig.bars,report,none,orig.quality,orig.now);
  assert.equal(wait.status,"WAIT");
  assert.equal(wait.entry,null);
  const stale=analyzeIdxSwingDecision(orig.bars,
    {...report,staleByCalendarDays:true},orig.pull,orig.quality,orig.now);
  assert.equal(stale.status,"WAIT");
  assert.equal(stale.entry,null);
});
test("a data review veto remains WAIT and prevents entering a fabricated scenario",()=>{
  const original=analyze();
  const q={...original.quality,recent:{...original.quality.recent,status:"REVIEW"}};
  const output=analyzeIdxSwingDecision(original.bars,original.report,original.pull,q,original.now);
  assert.equal(output.status,"WAIT");
  assert.equal(output.entry,null);
  assert.equal(output.orderReady,false);
});
test("weekly calculation excludes current partial week instead of calling it a completed 1W signal",()=>{
  const bars=fixture(),now=new Date(bars.at(-1).epoch+DAY);
  const {report,pull,quality}=analyze(bars);
  const decision=analyzeIdxSwingDecision(bars,report,pull,quality,now);
  const lastDay=new Date(bars.at(-1).epoch).getUTCDay();
  if(lastDay!==0&&lastDay!==6)
    assert.ok(decision.weeklyLastDate<=report.lastTradingDate);
  assert.equal(decision.expiresOn,"NEXT_NEW_EOD_CANDLE");
  assert.equal(decision.isRealtime,false);
});
