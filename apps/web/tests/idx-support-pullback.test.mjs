import test from "node:test";
import assert from "node:assert/strict";
import {analyzeIdxSupportPullback} from "../src/lib/idx-support-pullback.ts";
import {analyzeIdxEod} from "../src/lib/automatic-stock-analysis.ts";
import {inspectCandleQuality} from "../src/lib/eod-chart-quality.ts";
import {inspectRecentSignalQuality} from "../src/lib/recent-signal-quality.ts";
import {generateConditionalEodPlan} from "../src/lib/conditional-trade-plan.ts";
import {buildIdxDecisionBrief} from "../src/lib/idx-decision-brief.ts";

const MS=86_400_000;
function fixture(){
  const epoch=Date.UTC(2026,7,1);
  return Array.from({length:140},(_,i)=>{
    // Multiple real swing-low rebounds at a repeatable base followed by
    // a modest, oscillating uptrend, rather than fabricated constant bars.
    const close=i<110 ? 1024+23*Math.sin(i*0.43) :
      1020+(i-110)*0.9+7*Math.sin(i*.85);
    const time=new Date(epoch+i*MS).toISOString();
    return {time,epoch:epoch+i*MS,
      open:close-1,high:close+10,low:close-10,
      close,volume:850_000+i*1500};
  });
}
function calculate(bars=fixture(),clock=null){
  const now=clock??new Date(bars.at(-1).epoch+MS);
  const report=analyzeIdxEod("BBRI","Bank Rakyat Indonesia",bars,now);
  const full=inspectCandleQuality(bars);
  const quality=inspectRecentSignalQuality(bars,full);
  const breakout=generateConditionalEodPlan("IDX","BBRI",bars,quality.recent,now);
  const support=analyzeIdxSupportPullback("BBRI",bars,report,quality,now);
  const verdict=buildIdxDecisionBrief(report,breakout,quality,support);
  return {bars,report,quality,breakout,support,verdict};
}

test("confirmed support retests produce a lower-than-close pullback entry with RR-based stop and anchored TP1",()=>{
  const {bars,report,support,verdict,breakout}=calculate();
  assert.equal(report.trend,"UP");
  assert.equal(breakout.decision,"BUY");
  assert.equal(support.status,"WATCH_PULLBACK",JSON.stringify(support));
  assert.ok(support.touches>=2);
  assert.ok(support.touchDates.length>=2);
  assert.ok(support.zoneLow<support.entry);
  assert.ok(support.entry<=support.zoneHigh);
  assert.ok(support.zoneHigh<report.close);
  assert.ok(support.stopLoss<support.zoneLow);
  assert.ok(support.entry<support.takeProfit1);
  assert.ok(support.takeProfit1<support.takeProfit2);
  assert.ok(support.rewardRisk1>=1.48);
  assert.ok(support.rewardRisk2>=2.4);
  assert.ok(["CONFIRMED_SWING_RESISTANCE","RISK_MULTIPLE_PROJECTION"].includes(support.tp1Source));
  assert.equal(support.tp2Source,"RISK_MULTIPLE_PROJECTION");
  assert.ok(support.entry<breakout.mainSetup.entry);
  assert.equal(verdict.action,"WATCH_PULLBACK");
  assert.equal(verdict.waitAt,support.entry);
  assert.equal(verdict.pullbackPlan.status,"WATCH_PULLBACK");
  assert.equal(verdict.breakoutAlternative,null);
  assert.equal(verdict.orderReady,false);
  const t=support.tickSizeIDR;
  for(const value of [support.zoneLow,support.zoneHigh,support.entry,
    support.stopLoss,support.takeProfit1,support.takeProfit2])
    assert.equal(value%t,0);
  assert.equal(support.isRealtime,false);
  assert.equal(support.expiresOn,"NEXT_NEW_EOD_CANDLE");
  assert.equal(support.requiresManualConfirmation,true);
  assert.equal(bars.length,140);
});
test("trend down or RSI outside safe trend excludes buy on support rather than averaging down",()=>{
  const {bars}=calculate();
  const now=new Date(bars.at(-1).epoch+MS);
  const report=analyzeIdxEod("BBRI","Bank",bars,now);
  const quality=inspectRecentSignalQuality(bars);
  const negative=analyzeIdxSupportPullback("BBRI",bars,
    {...report,trend:"DOWN"},quality,now);
  assert.equal(negative.status,"NO_SETUP");
  assert.equal(negative.entry,null);
  const extreme=analyzeIdxSupportPullback("BBRI",bars,
    {...report,relativeVolume20:0.2},quality,now);
  assert.equal(extreme.status,"NO_SETUP");
  assert.equal(extreme.entry,null);
});
test("latest unconfirmed intraday-looking low cannot be treated as a confirmed pivot",()=>{
  const {bars}=calculate();
  const old=JSON.stringify(bars);
  const altered=bars.map(x=>({...x}));
  altered[altered.length-1]={...altered.at(-1),
    low:altered.at(-1).low-7};
  // Latest bar cannot be used as a swing without two RIGHT candles.
  const before=calculate(bars).support;
  const after=calculate(altered).support;
  assert.equal(before.status,after.status);
  assert.deepEqual(before.touchDates,after.touchDates);
  assert.equal(JSON.stringify(bars),old);
});
test("stale candles, OHLC-review and symbol mismatch fail closed without numeric support orders",()=>{
  const {bars,report,quality}=calculate();
  const tooLate=new Date(bars.at(-1).epoch+20*MS);
  const cases=[
    analyzeIdxSupportPullback("BBRI",bars,report,quality,tooLate),
    analyzeIdxSupportPullback("TLKM",bars,report,quality,new Date(bars.at(-1).epoch+MS)),
    analyzeIdxSupportPullback("BBRI",bars,report,
      {...quality,recent:{...quality.recent,status:"REVIEW"}},
      new Date(bars.at(-1).epoch+MS)),
  ];
  for(const result of cases){
    assert.equal(result.status,"BLOCKED");
    assert.equal(result.entry,null);
    assert.equal(result.stopLoss,null);
    assert.equal(result.takeProfit1,null);
  }
});
test("invalid prices, insufficient history and wrong direction cannot publish support entry",()=>{
  const {bars}=calculate();
  const bad=bars.map(x=>({...x}));
  bad[90]={...bad[90],low:bad[90].high+2};
  const now=new Date(bars.at(-1).epoch+MS);
  const {report,quality}=calculate(bars);
  const invalid=analyzeIdxSupportPullback("BBRI",bad,report,quality,now);
  assert.equal(invalid.status,"BLOCKED");
  const short=bars.slice(-35);
  const shortReport=analyzeIdxEod("BBRI","Bank",short,now);
  const shortQuality=inspectRecentSignalQuality(short);
  assert.equal(analyzeIdxSupportPullback("BBRI",short,shortReport,shortQuality,now).status,"BLOCKED");
});
test("refuses forged pullback levels when symbol, RR, or support chronology disagree",()=>{
  const {report,quality,breakout,support}=calculate();
  assert.equal(support.status,"WATCH_PULLBACK");
  const invalid=[
    {...support,symbol:"TLKM"},
    {...support,stopLoss:support.entry+5},
    {...support,touches:1},
    {...support,takeProfit1:support.entry-5},
  ];
  for(const p of invalid){
    const decision=buildIdxDecisionBrief(report,breakout,quality,p);
    assert.notEqual(decision.action,"WATCH_PULLBACK");
    assert.equal(decision.pullbackPlan?.status??null,"WATCH_PULLBACK");
  }
});


test("watch-zone evidence survives a liquidity veto without manufacturing entry, SL, or targets",()=>{
  const {bars,report,quality}=calculate();
  const now=new Date(bars.at(-1).epoch+MS);
  const weak={...report,relativeVolume20:0.25};
  const watch=analyzeIdxSupportPullback("BBRI",bars,weak,quality,now);
  assert.equal(watch.status,"NO_SETUP");
  assert.equal(watch.rejectionStage,"LIQUIDITY");
  assert.equal(watch.entry,null);
  assert.equal(watch.stopLoss,null);
  assert.equal(watch.takeProfit1,null);
  assert.ok(watch.observedSupport,"Expected a real confirmed swing, not an invented low");
  assert.equal(watch.observedSupport.type,"CONFIRMED_SWING_LOW");
  assert.ok(watch.observedSupport.high<report.close);
  const plan=generateConditionalEodPlan("IDX","BBRI",bars,quality.recent,now);
  const decision=buildIdxDecisionBrief(weak,plan,quality,watch);
  assert.equal(decision.action,"WATCH_SUPPORT");
  assert.equal(decision.waitAt,null);
  assert.equal(decision.mainLevels,null);
  assert.equal(decision.pullbackPlan?.observedSupport?.type,"CONFIRMED_SWING_LOW");
  assert.match(decision.waitInstruction,/area support|swing low/i);
});
test("liquidity and trend diagnostics are distinct from stale-data blocks",()=>{
  const {bars,report,quality}=calculate();
  const now=new Date(bars.at(-1).epoch+MS);
  const down=analyzeIdxSupportPullback("BBRI",bars,{...report,trend:"DOWN"},quality,now);
  assert.equal(down.rejectionStage,"TREND");
  assert.equal(down.status,"NO_SETUP");
  const old=analyzeIdxSupportPullback("BBRI",bars,report,quality,
    new Date(bars.at(-1).epoch+19*MS));
  assert.equal(old.rejectionStage,"DATA");
  assert.equal(old.observedSupport,null);
});
test("all published BUY setups preserve below-close entry and label projected TP separately",()=>{
  const {support,report}=calculate();
  assert.equal(support.status,"WATCH_PULLBACK");
  assert.ok(support.entry<report.close);
  assert.ok(["RETEST_CLUSTER","SWING_EMA20_CONFLUENCE"].includes(support.method));
  assert.ok(["CONFIRMED_SWING_RESISTANCE","RISK_MULTIPLE_PROJECTION"].includes(support.tp1Source));
  assert.ok(support.rewardRisk1>=1.48);
  assert.ok(support.stopLoss<support.zoneLow);
  assert.equal(support.orderReady,false);
});
