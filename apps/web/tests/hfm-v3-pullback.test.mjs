import test from "node:test";
import assert from "node:assert/strict";
import {
  V3_VARIANT,runHfmV3ResearchBacktest,v3ExitBar,
} from "../src/lib/hfm-v3-pullback.ts";

const finish=new Date("2026-12-03T15:00:00Z");
const begin=new Date(finish.valueOf()-120*86400000);
const counts={M5:4000,M15:1300,H1:400,H4:270};
const intervals={M5:300,M15:900,H1:3600,H4:14400};
const spec={digits:2,point:.01,tickSize:.01,stopsLevelPoints:0,
  minimumStopDistancePrice:0,contractSizePerLot:1,volumeMin:.01,volumeStep:.01};
function flat(){
  const timeframes=Object.fromEntries(Object.entries(counts).map(([tf,n])=>[
    tf,Array.from({length:n},(_,i)=>({
      time:new Date(finish.valueOf()-(n-i)*intervals[tf]*1000).toISOString(),
      open:3800,high:3801,low:3799,close:3800,
      tickVolume:200,spreadPoints:34,
    })),
  ]));
  return {
    version:"HFM_MT5_HISTORY_V1",broker:"HFM",platform:"MT5",
    symbol:"XAUUSDc",mode:"LOCAL_READ_ONLY",status:"HISTORICAL_ONLY",
    brokerVerified:true,generatedAt:finish.toISOString(),
    daysRequested:120,from:begin.toISOString(),to:finish.toISOString(),
    specification:spec,timeframes,warnings:[],
  };
}
const bar=(x={})=>({
  time:finish.toISOString(),open:3800,high:3810,low:3790,
  close:3803,tickVolume:200,spreadPoints:34,...x,
});

test("HFM V3 hardcodes research-only variant and no brokerage execution",async()=>{
  const x=await runHfmV3ResearchBacktest(flat());
  assert.equal(x.engine,"HFM_V3_US_PULLBACK_CLOSED_BAR_V1");
  assert.equal(x.researchVariant,V3_VARIANT);
  assert.equal(x.releaseStatus,"RESEARCH_ONLY");
  assert.equal(x.isTickAccurate,false);
  assert.equal(x.all.trades,0,"flat OHLC cannot fabricate bullish or bearish trades");
  assert.equal(x.all.winRate,null);
  assert.equal(x.all.profitFactor,null);
  assert.equal(x.signals,0);
  assert.equal(x.pendingAtEnd,0);
  assert.equal(x.openAtEnd,0);
  assert.ok(x.warnings.some(z=>z.includes("IN-SAMPLE")));
  assert.ok(x.warnings.some(z=>z.includes("MARKET")));
  assert.equal("orderSend" in x,false);
  assert.equal("password" in x,false);
});

test("V3 buy and sell exits conservatively choose SL when both SL/TP touch",()=>{
  assert.deepEqual(v3ExitBar("BUY",bar(),.5,3797,3808,.05),{
    exit:3796.95,exitReason:"STOP",
  });
  assert.deepEqual(v3ExitBar("SELL",bar(),.5,3805,3794,.05),{
    exit:3805.05,exitReason:"STOP",
  });
});

test("V3 broker spread and opening gaps are adverse, never favorable",()=>{
  assert.deepEqual(v3ExitBar("SELL",bar({
    open:3808,high:3811,low:3803,
  }),.7,3805,3792,.05),{
    exit:3808.75,exitReason:"STOP",
  });
  assert.deepEqual(v3ExitBar("BUY",bar({
    open:3790,high:3800,low:3789,
  }),.7,3797,3810,.05),{
    exit:3789.95,exitReason:"STOP",
  });
  assert.equal(v3ExitBar("BUY",bar({
    open:3800,high:3810,low:3799.9,
  }),.34,3797,3808,.05)?.exitReason,"TARGET");
  assert.equal(v3ExitBar("SELL",bar({
    open:3800,high:3802,low:3789,
  }),.34,3805,3792,.05)?.exitReason,"TARGET");
});

test("V3 rejects unverified or mismatched broker and invalid execution assumptions",async()=>{
  await assert.rejects(()=>runHfmV3ResearchBacktest({
    ...flat(),broker:"Another",
  }),/HFM/);
  await assert.rejects(()=>runHfmV3ResearchBacktest(flat(),undefined,{
    spreadFloorPoints:999,
  }),/tidak valid/);
  await assert.rejects(()=>runHfmV3ResearchBacktest(flat(),undefined,{
    commissionPrice:-1,
  }),/tidak valid/);
  await assert.rejects(()=>runHfmV3ResearchBacktest(flat(),undefined,{
    slippagePrice:Number.NaN,
  }),/tidak valid/);
});

test("five-year label is not awarded to incomplete bars; progress reaches last candle",async()=>{
  const sample={
    ...flat(),
    from:"2021-12-04T15:00:00Z",
    daysRequested:1826,periodYears:5,
  };
  let p;
  const report=await runHfmV3ResearchBacktest(sample,x=>p=x);
  assert.equal(report.daysRequested,1826);
  assert.equal(report.fullRequestedPeriodAvailable,false);
  assert.equal(report.all.trades,0);
  assert.ok(report.firstEligibleAt===null||
    Date.parse(report.firstEligibleAt)>=
      Date.parse(sample.from)+179*86400000,
    "Historical eligibility uses time and completed bars, not claimed coverage.");
  assert.ok(report.firstEligibleAt===null||
    Date.parse(report.firstEligibleAt)<=Date.parse(sample.to));
  assert.equal(p.processed,counts.M5);
});
