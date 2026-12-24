import test from "node:test";
import assert from "node:assert/strict";
import {runGoldTikTokPilotBacktest} from "../src/lib/gold-tiktok-pilot-backtest.ts";
const STEP=300000;
const b=(ts,o,h,l,c,spreadPoints=20)=>({
  time:new Date(ts).toISOString(),open:o,high:h,low:l,close:c,
  tickVolume:250,spreadPoints,
});
const spec={digits:2,point:.01,tickSize:.01,stopsLevelPoints:0,
  minimumStopDistancePrice:0,contractSizePerLot:100,volumeMin:.01,volumeStep:.01};
function session(day="2026-12-14",dir="UP",both=false){
  const base=Date.parse(day+"T14:30:00.000Z");
  const rows=[];
  for(let i=0;i<=78;i++){
    let open=100,hi=100.5,lo=99.5,close=100;
    if(i===0){hi=101;lo=99;close=100;}
    if(i===1){hi=100.4;lo=99.6;close=100;}
    if(i===2){hi=103;lo=99.6;close=102.5;}
    if(i===3){hi=104.5;lo=100.5;close=104;}
    if(i===4){open=104;hi=105;lo=104;close=104.5;}
    if(i===5){open=104.5;hi=118;lo=104;close=115;}
    if(both&&i===3){hi=108;lo=97;close=100;}
    if(dir==="DOWN"){
      const reflect=x=>200-x;
      const h=hi,low=lo;
      open=reflect(open);hi=reflect(low);lo=reflect(h);close=reflect(close);
    }
    // Prices near $3,800/oz keep 0.3% stops realistic relative to spreads.
    rows.push(b(base+i*STEP,open*38,hi*38,lo*38,close*38));
  }
  return rows;
}
function history(rows){
  return {version:"HFM_MT5_HISTORY_V1",broker:"HFM",platform:"MT5",
    symbol:"XAUUSDc",mode:"LOCAL_READ_ONLY",status:"HISTORICAL_ONLY",
    brokerVerified:true,generatedAt:"2026-12-15T00:00:00Z",
    daysRequested:120,from:"2026-09-01T00:00:00Z",
    to:"2026-12-15T00:00:00Z",specification:spec,
    timeframes:{M5:rows,M15:[],H1:[],H4:[]},warnings:[]};
}
test("pilot produces only research reports, with no live trade clearance",async()=>{
  const report=await runGoldTikTokPilotBacktest(history(session()));
  assert.equal(report.engine,"GOLD_TIKTOK_CLOSED_M5_OHLC_PILOT_V1");
  assert.equal(report.tickAccurate,false);
  assert.equal(report.historicNewsVerified,false);
  assert.equal(report.tradeReady,false);
  assert.equal(report.automaticOrders,false);
  assert.equal(report.summaries.length,3);
  assert.equal(report.summaries[0].strategy,"NY_M15_ORB");
  assert.equal(report.summaries[1].strategy,"NY_M5_FVG");
  assert.equal(report.summaries[2].strategy,"NY_M30_BUY");
  assert.ok(report.warnings.some(x=>x.includes("news historis")));
});
test("M15 ORB only considers orders AFTER 09:45 anchor and stops conservatively",async()=>{
  const report=await runGoldTikTokPilotBacktest(history(session()));
  const r=report.summaries[0];
  assert.equal(r.signals,1);
  assert.equal(r.ambiguous,0);
  assert.equal(r.all.trades,1);
  const trade=report.trades.find(x=>x.strategy==="NY_M15_ORB");
  assert.equal(trade.direction,"BUY");
  assert.equal(trade.entryAt,"2026-12-14T14:45:00.000Z");
  assert.ok(trade.entry>103);
  // On the entry bar the intrabar path is unknown. Conservative stop wins.
  assert.equal(trade.exitReason,"STOP");
});
test("same M5 bar touches both pending stop boundaries: no hindsight side selection",async()=>{
  const report=await runGoldTikTokPilotBacktest(history(session("2026-12-14","UP",true)));
  const s=report.summaries[0];
  assert.equal(s.ambiguous,1);
  assert.equal(s.all.trades,0);
});
test("bearish session can produce short rather than blind buy-only",async()=>{
  const report=await runGoldTikTokPilotBacktest(history(session("2026-12-14","DOWN")));
  const t=report.trades.find(x=>x.strategy==="NY_M15_ORB");
  assert.equal(t?.direction,"SELL");
});
test("cost stress cannot improve same trade profit purely by increasing spread floor",async()=>{
  const data=history(session());
  const low=await runGoldTikTokPilotBacktest(data,undefined,
    {spreadFloorPoints:20});
  const high=await runGoldTikTokPilotBacktest(data,undefined,
    {spreadFloorPoints:80});
  assert.ok(high.summaries[0].all.netR<=low.summaries[0].all.netR+1e-9);
});
test("invalid broker source or impossible cost assumptions fail loudly",async()=>{
  await assert.rejects(runGoldTikTokPilotBacktest({
    ...history(session()),symbol:"XAUUSD",
  }),/HFM/);
  await assert.rejects(runGoldTikTokPilotBacktest(history(session()),
    undefined,{slippagePrice:-1}),/tidak valid/);
});
test("result still honors chronological split, not selected winner period",async()=>{
  const a=session("2026-12-10");
  const c=session("2026-12-11");
  const d=session("2026-12-14");
  const report=await runGoldTikTokPilotBacktest(history([...a,...c,...d]));
  assert.equal(report.sessionCount,3);
  assert.equal(report.splitAt,"2026-12-14");
  const x=report.summaries[0];
  assert.equal(x.all.trades,x.first70Pct.trades+x.last30Pct.trades);
});

test("NY M30 buy-only opening range has time exit and NO invented TP",async()=>{
  const base=Date.parse("2026-12-14T14:30:00Z");
  const rows=Array.from({length:79},(_,i)=>{
    let o=3800,hi=3838,lo=3762,c=3800;
    if(i>=6&&i<78){o=3800;hi=3990;lo=3800;c=3970;}
    if(i===78){o=3970;hi=3990;lo=3960;c=3970;}
    return b(base+i*STEP,o,hi,lo,c);
  });
  const report=await runGoldTikTokPilotBacktest(history(rows));
  const trade=report.trades.find(x=>x.strategy==="NY_M30_BUY");
  assert.equal(trade?.direction,"BUY");
  assert.equal(trade?.target,null);
  assert.equal(trade?.exitReason,"SESSION_CLOSE");
  assert.equal(trade?.entryAt,"2026-12-14T15:00:00.000Z");
});
