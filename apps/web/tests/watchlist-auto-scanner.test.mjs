import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_AUTO_SCAN_STOCKS,pickIdxWatchlistTargets,summarizeIdxWatchlistCandle,
} from "../src/lib/watchlist-auto-scanner.ts";

const entry=(asset,symbol)=>({asset,symbol,createdAt:"2026-12-03T00:00:00.000Z"});
function history(drift=1.5,origin=2700,length=120) {
  return Array.from({length},(_,i)=>{
    const epoch=Date.UTC(2026,7,5+i);
    const close=origin+drift*i+10*Math.sin(i*.9);
    return {time:new Date(epoch).toISOString(),epoch,open:close-.5,
      high:close+15,low:close-15,close,volume:100000+i};
  });
}
const now=new Date("2026-12-03T06:00:00Z");

test("server picks only authenticated account's stock watchlist, strips .JK and rejects other assets",()=>{
  const rows=[
    entry("STOCK","BBCA.JK"),entry("GOLD","XAUUSD"),
    entry("STOCK","BBRI"),entry("STOCK","TLKM.JK"),
    entry("STOCK","BBCA"),entry("STOCK","../../"),
    entry("STOCK","TOOLONGTICKER"),entry("STOCK","ASII"),
  ];
  assert.deepEqual(pickIdxWatchlistTargets(rows),["BBCA","BBRI","TLKM","ASII"]);
  assert.deepEqual(pickIdxWatchlistTargets(rows,2),["BBCA","BBRI"]);
  assert.deepEqual(pickIdxWatchlistTargets(null),[]);
  assert.deepEqual(pickIdxWatchlistTargets({symbols:rows}),[]);
  assert.equal(MAX_AUTO_SCAN_STOCKS,5);
});

test("a malicious or excessively large watchlist cannot exceed five provider targets",()=>{
  const rows=Array.from({length:120},(_,i)=>
    entry("STOCK","AB"+String(i).padStart(3,"0")));
  const selected=pickIdxWatchlistTargets(rows);
  assert.deepEqual(selected,["AB000","AB001","AB002","AB003","AB004"]);
  assert.equal(selected.length,5);
  for(const value of [0,6,-2,1.1,Infinity,NaN]){
    assert.throws(()=>pickIdxWatchlistTargets(rows,value),/1–5/);
  }
});

test("a bullish trend that qualifies must show support BUY below close rather than breakout above",()=>{
  const candles=history();
  const before=JSON.stringify(candles);
  const scan=summarizeIdxWatchlistCandle("BBCA",candles,now);
  assert.equal(scan.symbol,"BBCA");
  assert.equal(scan.source,"EODHD");
  assert.equal(scan.timeframe,"1day");
  assert.equal(scan.isRealtime,false);
  assert.equal(scan.decision,"BUY");
  assert.equal(scan.stockExitOnly,false);
  assert.ok(scan.entry<scan.close);
  assert.ok(scan.takeProfit1>scan.entry);
  assert.ok(scan.stopLoss<scan.entry);
  assert.equal(scan.lastTradingDate,"2026-12-02");
  assert.ok(Number.isFinite(scan.ema20)&&Number.isFinite(scan.ema50));
  assert.ok(Number.isFinite(scan.relativeVolume20));
  assert.ok(!("dailyBars" in scan));
  assert.ok(!("fullCandles" in scan));
  assert.equal(JSON.stringify(candles),before);
});

test("negative EOD trend gives SELL / EXIT only, not fictitious short TP",()=>{
  const scan=summarizeIdxWatchlistCandle("BBRI",history(-1.5),now);
  assert.equal(scan.decision,"SELL");
  assert.equal(scan.stockExitOnly,true);
  assert.ok(scan.entry>0);
  assert.equal(scan.stopLoss,null);
  assert.equal(scan.takeProfit1,null);
  assert.equal(scan.takeProfit2,null);
  assert.ok(scan.comment.includes("SELL/EXIT"));
});

test("stale EOD and recent price anomaly produce WAIT with no actionable levels",()=>{
  const stale=summarizeIdxWatchlistCandle("TLKM",history(),new Date("2027-01-20T00:00:00Z"));
  assert.equal(stale.decision,"WAIT");
  assert.equal(stale.entry,null);
  assert.equal(stale.staleByCalendarDays,true);
  const rows=history();
  rows[115]={...rows[115],open:5000,high:5050,low:4950,close:5000};
  const flagged=summarizeIdxWatchlistCandle("TLKM",rows,now);
  assert.equal(flagged.recentQuality,"REVIEW");
  assert.equal(flagged.decision,"WAIT");
  assert.equal(flagged.entry,null);
});

test("invalid names and too short data cannot silently become recommendations",()=>{
  const candles=history();
  for(const symbol of ["bbca","BBCA.JK","XAU/USD","../../etc",""]){
    assert.throws(()=>summarizeIdxWatchlistCandle(symbol,candles,now));
  }
  assert.throws(()=>summarizeIdxWatchlistCandle("BBCA",candles.slice(0,1),now));
});

test("two independent support retests produce BUY below close with valid stop and target",()=>{
  const start=Date.UTC(2026,7,1);
  const candles=Array.from({length:140},(_,i)=>{
    const close=i<110?1024+23*Math.sin(i*.43):
      1020+(i-110)*.9+7*Math.sin(i*.85);
    const epoch=start+i*86400000;
    return {time:new Date(epoch).toISOString(),epoch,open:close-1,
      high:close+10,low:close-10,close,volume:850000+i*1500};
  });
  const result=summarizeIdxWatchlistCandle("BBRI",candles,
    new Date(candles.at(-1).epoch+86400000));
  assert.equal(result.decision,"BUY",result.comment);
  assert.ok(result.entry<result.close);
  assert.ok(result.stopLoss<result.entry);
  assert.ok(result.entry<result.takeProfit1);
  assert.match(result.comment,/SUPPORT/);
});
