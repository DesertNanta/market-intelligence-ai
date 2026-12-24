import test from "node:test";
import assert from "node:assert/strict";
import {
  parseHfmHistory,runHfmHistoricalBacktest,
  historicalLimitTouched,historicalBarExit,
} from "../src/lib/hfm-mt5-backtest.ts";

const to=new Date("2026-12-03T18:00:00Z");
const start=new Date(to.getTime()-120*86400_000);
const interval={M5:300,M15:900,H1:3600,H4:14400};
const count={M5:3500,M15:1000,H1:300,H4:240};
const spec={digits:2,point:.01,tickSize:.01,stopsLevelPoints:0,
  minimumStopDistancePrice:0,contractSizePerLot:1,volumeMin:.01,volumeStep:.01};
function fixture(){
  const timeframes=Object.fromEntries(Object.entries(interval).map(([tf,secs])=>[
    tf,Array.from({length:count[tf]},(_,i)=>{
      const stamp=to.getTime()-(count[tf]-i)*secs*1000;
      const close=3759;
      return {time:new Date(stamp).toISOString(),open:close,high:3760,
        low:3758,close,tickVolume:100,spreadPoints:34};
    }),
  ]));
  return {version:"HFM_MT5_HISTORY_V1",broker:"HFM",platform:"MT5",
    symbol:"XAUUSDc",mode:"LOCAL_READ_ONLY",status:"HISTORICAL_ONLY",
    brokerVerified:true,daysRequested:120,from:start.toISOString(),
    to:to.toISOString(),generatedAt:to.toISOString(),specification:spec,
    timeframes,warnings:[]};
}
const buy={side:"BUY",orderType:"BUY_LIMIT",entry:3759,
  stopLoss:3757,takeProfit:3765,signaledAt:to.toISOString()};
const sell={side:"SELL",orderType:"SELL_LIMIT",entry:3759,
  stopLoss:3761,takeProfit:3753,signaledAt:to.toISOString()};
const candle=(overrides={})=>({time:to.toISOString(),open:3759,
  high:3766,low:3756,close:3760,tickVolume:125,
  spreadPoints:34,...overrides});

test("only actual HFM verified closed-bar history is accepted; reject bad source, forged future, spread",()=>{
  const valid=fixture();
  assert.equal(parseHfmHistory(valid).timeframes.M5.length,3500);
  assert.throws(()=>parseHfmHistory({...valid,broker:"Another"}),/HFM/);
  assert.throws(()=>parseHfmHistory({...valid,status:"LIVE"}),/HFM/);
  assert.throws(()=>parseHfmHistory({...valid,daysRequested:1}),/HFM/);
  const bad=structuredClone(valid);
  bad.timeframes.M5[400].spreadPoints=-1;
  assert.throws(()=>parseHfmHistory(bad),/spread/);
  const duplicate=structuredClone(valid);
  duplicate.timeframes.M15[3].time=duplicate.timeframes.M15[2].time;
  assert.throws(()=>parseHfmHistory(duplicate),/duplikat/);
  const future=structuredClone(valid);
  future.timeframes.H4.at(-1).time=new Date(to.getTime()+14400_000).toISOString();
  assert.throws(()=>parseHfmHistory(future),/masa depan/);
});

test("1/3/5y research source is parsed but short actual MT5 coverage is flagged",async()=>{
  for(const years of [1,3,5]){
    const original=fixture();
    const baseDate=new Date(original.to);
    const from=new Date(baseDate);
    from.setUTCFullYear(baseDate.getUTCFullYear()-years);
    const historyPayload={...original,
      from:from.toISOString(),
      periodYears:years,
      daysRequested:Math.round(
        (Date.parse(original.to)-from.getTime())/86400000),
    };
    const history=parseHfmHistory(historyPayload);
    assert.equal(history.periodYears,years);
    assert.equal(history.daysRequested,historyPayload.daysRequested);
    const report=await runHfmHistoricalBacktest(history);
    assert.equal(report.fullRequestedPeriodAvailable,false,
      "Do not claim five-year coverage from short synthetic candles");
    assert.ok(report.observedCoverageStart>report.start);
    assert.equal(report.annualWindows.reduce((sum,w)=>sum+w.stats.trades,0),
      report.all.trades);
    assert.equal(report.last12Months.trades,0);
  }
  const invalid=fixture();
  invalid.periodYears=6;
  invalid.daysRequested=1826;
  assert.throws(()=>parseHfmHistory(invalid),/HFM/);
});

test("BUY LIMIT triggers on ASK LOW, SELL LIMIT on BID HIGH — not midprice",()=>{
  assert.equal(historicalLimitTouched(buy,candle({low:3758.8}),.34),false);
  assert.equal(historicalLimitTouched(buy,candle({low:3758.66}),.34),true);
  assert.equal(historicalLimitTouched(sell,candle({high:3758.8}),.34),false);
  assert.equal(historicalLimitTouched(sell,candle({high:3759}),.34),true);
});

test("intrabar SL wins over TP; opening gap worsens stop, spread affects short",()=>{
  const both=candle({open:3759,high:3766,low:3756});
  assert.deepEqual(historicalBarExit(buy,both,.34,.05),{
    exit:3756.95,reason:"STOP"});
  assert.deepEqual(historicalBarExit(sell,both,.34,.05),{
    exit:3761.05,reason:"STOP"});
  const gapDown=candle({open:3754,high:3760,low:3753,close:3755});
  const stop=historicalBarExit(buy,gapDown,.34,.05);
  assert.equal(stop.exit,3753.95);
  const onlyTP=candle({open:3759,high:3766,low:3758.7,close:3762});
  assert.equal(historicalBarExit(buy,onlyTP,.34,.05)?.reason,"TARGET");
  assert.equal(historicalBarExit(buy,onlyTP,.34,.05,false),null,
    "TP on limit-fill candle cannot be proven after fill without tick path");
});

test("120d replay produces honest ZERO trades on flat synthetic bars; never fake win rate",async()=>{
  const history=parseHfmHistory(fixture());
  let lastProgress=null;
  const result=await runHfmHistoricalBacktest(history,progress=>{
    lastProgress=progress;
  });
  assert.equal(result.source,"LOCAL_HFM_MT5_HISTORICAL_OHLC");
  assert.equal(result.isTickAccurate,false);
  assert.equal(result.checkedClosedBars>0,true);
  assert.ok(result.firstEligibleAt===null||
    Date.parse(result.firstEligibleAt)>=Date.parse(result.start));
  assert.ok(result.chronologicalSplitAt===null||
    Date.parse(result.chronologicalSplitAt)>=Date.parse(result.firstEligibleAt));
  assert.equal(result.first70Pct.trades+result.last30Pct.trades,
    result.all.trades);
  if(result.firstEligibleAt!==null){
    const expected=new Date(Date.parse(result.firstEligibleAt)+
      .7*(Date.parse(history.to)-Date.parse(result.firstEligibleAt)))
      .toISOString();
    assert.equal(result.chronologicalSplitAt,expected,
      "Split must ignore all four-timeframe indicator warm-up candles.");
  }
  assert.equal(result.signals,0);
  assert.equal(result.all.trades,0);
  assert.equal(result.all.winRate,null);
  assert.equal(result.all.profitFactor,null);
  assert.equal(result.last30Pct.trades,0);
  assert.equal(result.trades.length,0);
  assert.equal(lastProgress.processed,3500);
  assert.ok(result.warnings.some(w=>w.includes("OHLC")));
  assert.equal("account" in result,false);
  assert.equal("password" in result,false);
});

test("5-year trend caching is equivalent to original reference evaluator on every completed bar",async()=>{
  const history=parseHfmHistory(fixture());
  const fast=await runHfmHistoricalBacktest(history,undefined,{
    spreadFloorPoints:50,
  });
  const reference=await runHfmHistoricalBacktest(history,undefined,{
    spreadFloorPoints:50,disableTrendPrefilter:true,
  });
  assert.deepEqual(fast,reference,
    "Performance cache cannot change WAIT reasons, readiness, or any trading result");
});

test("invalid backtest assumptions reject rather than produce attractive projections",async()=>{
  const h=parseHfmHistory(fixture());
  await assert.rejects(()=>runHfmHistoricalBacktest(h,null,{
    spreadFloorPoints:-1,
  }),/tidak valid/);
  await assert.rejects(()=>runHfmHistoricalBacktest(h,null,{
    commissionPrice:-5,
  }),/tidak valid/);
});
