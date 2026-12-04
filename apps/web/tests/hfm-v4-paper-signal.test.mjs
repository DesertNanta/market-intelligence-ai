import test from "node:test";
import assert from "node:assert/strict";
import {evaluateHfmV4PaperSignal} from "../src/lib/hfm-v4-paper-signal.ts";
import {
  appendV4ForwardEntry,createV4ForwardEntry,reviewV4ForwardEntry,
  v4ForwardStats,readV4ForwardRecords,v4StorageKey,
} from "../src/lib/hfm-v4-forward-journal.ts";
import {inspectHfmMt5Snapshot} from "../src/lib/hfm-mt5-bridge.ts";

const now=new Date("2026-12-04T13:00:00Z");
const intervals={M5:300,M15:900,H1:3600,H4:14400};
const spec={digits:2,point:.01,tickSize:.01,stopsLevelPoints:0,
  minimumStopDistancePrice:0,contractSizePerLot:1,
  volumeMin:.01,volumeStep:.01};
function bars(sec,tf){
  return Array.from({length:240},(_,i)=>{
    const slope=tf==="H4"?.8:tf==="H1"?.45:tf==="M15"?.08:.2;
    const wave=tf==="M15"?1.5*Math.sin(i*.35+1):0;
    const close=3759+(i-239)*slope+wave;
    const gap=tf==="M15"?4:tf==="H4"?3:2;
    const body=i===239&&tf==="M5"?1.5:.4;
    return {
      time:new Date(now.getTime()-(240-i)*sec*1000).toISOString(),
      open:close-body,high:close+gap,low:close-gap,
      close,tickVolume:100+i,
    };
  });
}
function snapshot(){
  const candles=Object.fromEntries(Object.entries(intervals).map(([tf,sec])=>[
    tf,bars(sec,tf),
  ]));
  candles.M5[238].high=candles.M5[238].close+.05;
  const bid=candles.M5.at(-1).close+.06,ask=bid+.34;
  return {
    version:"HFM_MT5_BRIDGE_V1",broker:"HFM",platform:"MT5",
    symbol:"XAUUSDc",mode:"LOCAL_READ_ONLY",brokerVerified:true,
    status:"LIVE",generatedAt:now.toISOString(),
    quote:{
      bid,ask,spread:.34,
      tickAt:new Date(now.getTime()-1000).toISOString(),
      tickAgeSeconds:1,
    },
    specification:{...spec},
    timeframes:Object.fromEntries(Object.entries(intervals).map(([tf,sec])=>[
      tf,{
        intervalSeconds:sec,
        volumeKind:"MT5_TICK_VOLUME_NOT_TRADED_LOTS",
        lastCompletedAt:candles[tf].at(-1).time,
        lastCompletedAgeSeconds:0,bars:candles[tf],
      },
    ])),warnings:[],
  };
}
test("V4 only generates an indicative market BUY from a fresh HFM quote and closed candles",()=>{
  const raw=snapshot();
  assert.equal(inspectHfmMt5Snapshot(raw,now).dataReady,true);
  const result=evaluateHfmV4PaperSignal(raw,now);
  assert.equal(result.status,"PAPER_SIGNAL",JSON.stringify(result));
  assert.equal(result.side,"BUY");
  assert.equal(result.entry,raw.quote.ask);
  assert.equal(result.orderType,"MARKET_REFERENCE_ONLY");
  assert.ok(result.stopLoss<result.entry);
  assert.ok(result.takeProfit>result.entry);
  assert.ok(result.plannedRr>=1.99);
  assert.equal(result.execution,"NONE");
  assert.equal(result.newsRisk,"NOT_CHECKED");
  assert.ok(result.plannedRr>=3.99);

  assert.equal("orderSend" in result,false);
});
test("V4 06.00-22.00 WITA boundaries check fresh shifted market data",()=>{
  const raw=snapshot();
  for(const [when,expected] of [
    ["2026-12-03T21:59:00Z","WAIT"], // 05.59 WITA
    ["2026-12-03T22:00:00Z","PAPER_SIGNAL"], // 06.00 WITA
    ["2026-12-04T13:59:00Z","PAPER_SIGNAL"], // 21.59 WITA
    ["2026-12-04T14:00:00Z","WAIT"], // 22.00 WITA
  ]){
    const at=new Date(when),ms=at.valueOf()-now.valueOf();
    const move=t=>new Date(Date.parse(t)+ms).toISOString();
    const moved={...raw,generatedAt:move(raw.generatedAt),
      quote:{...raw.quote,tickAt:move(raw.quote.tickAt)},
      timeframes:Object.fromEntries(Object.entries(raw.timeframes).map(([tf,v])=>[
        tf,{...v,lastCompletedAt:move(v.lastCompletedAt),
          bars:v.bars.map(b=>({...b,time:move(b.time)}))},
      ])),
    };
    assert.equal(inspectHfmMt5Snapshot(moved,at).dataReady,true);
    assert.equal(evaluateHfmV4PaperSignal(moved,at).status,expected,when);
  }
});
test("V4 bearish mirrored source produces a SELL with broker BID entry",()=>{
  const base=snapshot(),reflect=v=>2*3759-v;
  const flipped=Object.fromEntries(Object.entries(base.timeframes).map(([tf,x])=>[
    tf,{...x,bars:x.bars.map(b=>({
      ...b,open:reflect(b.open),high:reflect(b.low),
      low:reflect(b.high),close:reflect(b.close),
    }))},
  ]));
  const raw={...base,timeframes:flipped,quote:{
    ...base.quote,bid:reflect(base.quote.ask),ask:reflect(base.quote.bid),
  }};
  const signal=evaluateHfmV4PaperSignal(raw,now);
  assert.equal(signal.status,"PAPER_SIGNAL",JSON.stringify(signal));
  assert.equal(signal.side,"SELL");
  assert.equal(signal.entry,raw.quote.bid);
  assert.ok(signal.stopLoss>signal.entry);
  assert.ok(signal.takeProfit<signal.entry);
});
test("V4 rejects an otherwise live quote outside 06-22 WITA",()=>{
  const raw=snapshot();
  const offset=-4*3600*1000; // 13:00 UTC to 17:00 UTC (01.00 WITA)
  const move=t=>new Date(Date.parse(t)-offset).toISOString();
  const moved={
    ...raw,generatedAt:move(raw.generatedAt),
    quote:{...raw.quote,tickAt:move(raw.quote.tickAt)},
    timeframes:Object.fromEntries(Object.entries(raw.timeframes).map(([tf,v])=>[
      tf,{...v,lastCompletedAt:move(v.lastCompletedAt),
        bars:v.bars.map(b=>({...b,time:move(b.time)}))},
    ])),
  };
  const prior=new Date(now.getTime()-offset);
  assert.equal(inspectHfmMt5Snapshot(moved,prior).dataReady,true);
  const out=evaluateHfmV4PaperSignal(moved,prior);
  assert.equal(out.status,"WAIT");
  assert.ok(out.reason.includes("Di luar jam analisis"));
});
test("V4 accepts a live daytime quote at 06.00 WITA after UTC midnight conversion",()=>{
  const source=snapshot();
  const offset=15*3600*1000; // 13:00 UTC -> previous day 22:00 UTC = 06 WITA
  const move=t=>new Date(Date.parse(t)-offset).toISOString();
  const moved={
    ...source,generatedAt:move(source.generatedAt),
    quote:{...source.quote,tickAt:move(source.quote.tickAt)},
    timeframes:Object.fromEntries(Object.entries(source.timeframes).map(([tf,v])=>[
      tf,{...v,lastCompletedAt:move(v.lastCompletedAt),
        bars:v.bars.map(b=>({...b,time:move(b.time)}))},
    ])),
  };
  const at=new Date(now.getTime()-offset);
  assert.equal(inspectHfmMt5Snapshot(moved,at).dataReady,true);
  assert.equal(evaluateHfmV4PaperSignal(moved,at).status,"PAPER_SIGNAL");
});
test("V4 never signals when source is stale, wrong broker, disconnected or old",()=>{
  const base=snapshot();
  for(const raw of [
    null,{...base,status:"STALE"},
    {...base,brokerVerified:false},
    {...base,symbol:"XAUUSD"},
    {...base,quote:{...base.quote,spread:5,
      ask:base.quote.bid+5}},
    {...base,generatedAt:new Date(now.getTime()-60000).toISOString()},
  ]){
    const result=evaluateHfmV4PaperSignal(raw,now);
    assert.equal(result.status,"WAIT");
    assert.equal(result.entry,null);
    assert.equal(result.stopLoss,null);
    assert.equal(result.takeProfit,null);
  }
  assert.equal(evaluateHfmV4PaperSignal(base,
    new Date(now.getTime()+20000)).status,"WAIT");
});
test("new paper recommendation freezes first quote once per M5 and cannot be duplicated",()=>{
  const raw=snapshot(),signal=evaluateHfmV4PaperSignal(raw,now);
  const created=createV4ForwardEntry(signal,now);
  assert.ok(created);
  assert.equal(created.entry,raw.quote.ask);
  assert.equal(created.outcome,"PENDING");
  const first=appendV4ForwardEntry([],created);
  const second=appendV4ForwardEntry(first,created);
  assert.equal(second.length,1);
  const moved={...signal,entry:signal.entry+1};
  assert.equal(appendV4ForwardEntry(second,createV4ForwardEntry(moved,now)).length,1);
  assert.equal(createV4ForwardEntry(signal,new Date(now.getTime()+20000)),null);
  assert.equal(createV4ForwardEntry(
    evaluateHfmV4PaperSignal({...raw,status:"STALE"},now),now),null);
});
test("results are user-reported only; skipped or pending never inflate win rate",()=>{
  const signal=evaluateHfmV4PaperSignal(snapshot(),now);
  const a=createV4ForwardEntry(signal,now);
  const b={...a,id:a.id+":other",candleAt:
    new Date(Date.parse(a.candleAt)+300000).toISOString()};
  const entries=[a,b];
  assert.equal(v4ForwardStats(entries).winRate,null);
  assert.equal(v4ForwardStats(entries).pending,2);
  const before=reviewV4ForwardEntry(entries,a.id,{
    outcome:"REVIEWED",exitPrice:a.takeProfit,
  },new Date(now.getTime()+50000));
  assert.deepEqual(before,entries,"cannot settle at signal issuance time");
  const closed=reviewV4ForwardEntry(entries,a.id,{
    outcome:"REVIEWED",exitPrice:a.takeProfit,
  },new Date(now.getTime()+120000));
  let stats=v4ForwardStats(closed);
  assert.equal(stats.wins,1);
  assert.equal(stats.reviewed,1);
  assert.equal(stats.pending,1);
  assert.equal(stats.winRate,1);
  const skipped=reviewV4ForwardEntry(closed,b.id,{outcome:"SKIPPED"},
    new Date(now.getTime()+120000));
  stats=v4ForwardStats(skipped);
  assert.equal(stats.skipped,1);
  assert.equal(stats.reviewed,1);
  assert.equal(stats.winRate,1);
  const correction=reviewV4ForwardEntry(skipped,a.id,{
    outcome:"REVIEWED",exitPrice:a.stopLoss,
  },new Date(now.getTime()+180000));
  assert.deepEqual(correction,skipped,"reviewed record is immutable");
});
test("gross PF and drawdown use all reviewed outcomes, not just winning reports",()=>{
  const baseline=createV4ForwardEntry(evaluateHfmV4PaperSignal(snapshot(),now),now);
  const samples=[
    {...baseline,id:"1",outcome:"REVIEWED",exitPrice:baseline.takeProfit,pnlR:2},
    {...baseline,id:"2",outcome:"REVIEWED",exitPrice:baseline.stopLoss,pnlR:-1},
    {...baseline,id:"3",outcome:"REVIEWED",exitPrice:baseline.takeProfit,pnlR:.5},
    {...baseline,id:"4",outcome:"PENDING"},
    {...baseline,id:"5",outcome:"SKIPPED"},
  ];
  const result=v4ForwardStats(samples);
  assert.equal(result.signals,5);
  assert.equal(result.reviewed,3);
  assert.equal(result.winRate,2/3);
  assert.equal(result.netR,1.5);
  assert.equal(result.profitFactor,2.5);
  assert.equal(result.maxDrawdownR,1);
  assert.equal(result.pending,1);
  assert.equal(result.skipped,1);
});

test("per-user local journal storage is namespaced and rejects malformed imports",()=>{
  const id1="123e4567-e89b-12d3-a456-426614174000";
  const id2="123e4567-e89b-12d3-a456-426614174001";
  assert.notEqual(v4StorageKey(id1),v4StorageKey(id2));
  assert.throws(()=>v4StorageKey(""),/tidak valid/);
  const raw=createV4ForwardEntry(
    evaluateHfmV4PaperSignal(snapshot(),now),now);
  const actual=readV4ForwardRecords(JSON.stringify([raw,raw,
    {...raw,strategy:"OTHER"}, {garbage:true},
  ]));
  assert.equal(actual.length,1);
  assert.equal(v4ForwardStats(actual).pending,1);
  assert.deepEqual(readV4ForwardRecords("{bad"),[]);
});
