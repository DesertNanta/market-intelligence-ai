import test from "node:test";
import assert from "node:assert/strict";
import {MarketDataError} from "../src/lib/eodhd-provider.ts";
import {
  parseGoldDelayedQuote,parseGoldHourlyCandles,
  fetchGoldDelayedQuote,fetchGoldHourlyCandles,
} from "../src/lib/gold-intraday-provider.ts";
import {
  validateBrokerGoldQuote,analyzeGoldRetest,
} from "../src/lib/gold-intraday-retest.ts";

const now=new Date("2026-12-03T13:00:00.000Z");
const epoch=Math.floor(now.getTime()/1000);
const fixture=(drift=-.35,phase=0)=>Array.from({length:150},(_,i)=>{
  const t=epoch-(151-i)*3600;
  const close=3772+drift*(i-149)+7*Math.sin(i*.48+phase);
  return {timestamp:t,open:close-.15,high:close+1.3,
    low:close-1.3,close,volume:"0"};
});
const bars=()=>parseGoldHourlyCandles(fixture(),now);
const delayed=(last=3772,timestamp=epoch-70)=>parseGoldDelayedQuote({
  code:"XAUUSD.FOREX",close:last,timestamp,
},now);

test("EODHD forex delayed quote exposes actual timestamp and never fakes a broker bid/ask",()=>{
  const q=delayed();
  assert.equal(q.last,3772);
  assert.equal(q.bid,null);
  assert.equal(q.ask,null);
  assert.equal(q.source,"EODHD_DELAYED_FOREX");
  assert.equal(q.asOf,new Date((epoch-70)*1000).toISOString());
});

test("stale vendor quote, future timestamp and wrong gold asset are rejected",()=>{
  for(const payload of [
    {code:"PAXG",close:3772,timestamp:epoch-60},
    {code:"XAUUSD.FOREX",close:3772,timestamp:epoch-600},
    {code:"XAUUSD.FOREX",close:3772,timestamp:epoch+200},
    {code:"XAUUSD.FOREX",close:0,timestamp:epoch-70},
    {code:"XAUUSD.FOREX",close:3772},
  ])assert.throws(()=>parseGoldDelayedQuote(payload,now),
    e=>e instanceof MarketDataError);
});

test("H1 provider parser rejects invalid OHLC, future bars and any not-yet-closed bar",()=>{
  const list=fixture();
  const rows=parseGoldHourlyCandles(list,now);
  assert.equal(rows.length,150);
  assert.ok(rows.every(x=>x.volume===null));
  assert.equal(rows.at(-1).time,new Date(list.at(-1).timestamp*1000).toISOString());
  const bad=fixture();bad[4].low=bad[4].close+4;
  assert.throws(()=>parseGoldHourlyCandles(bad,now),e=>e instanceof MarketDataError);
  const future=fixture();future[0].timestamp=epoch+7200;
  assert.throws(()=>parseGoldHourlyCandles(future,now),e=>e instanceof MarketDataError);
  const extra=[...fixture(),{...fixture().at(-1),timestamp:epoch-1800}];
  const noPartial=parseGoldHourlyCandles(extra,now);
  assert.equal(noPartial.length,150);
});

test("Gold price 3772 and historical H1 only around 3418 must become WAIT, never SELL 3418",()=>{
  const history=bars().map(x=>({...x,
    open:x.open-354,high:x.high-354,low:x.low-354,close:x.close-354,
  }));
  const p=analyzeGoldRetest(history,delayed(3772),now);
  assert.equal(p.decision,"WAIT");
  assert.equal(p.entry,null);
  assert.ok(p.reasons.some(x=>x.includes("0,8%")));
  assert.equal(p.action,"NO_AUTOMATED_ORDER");
});

test("broker quote must be less than 120s old, ordered bid/ask, plausible spread and explicit time",()=>{
  const q=validateBrokerGoldQuote({
    bid:3771.7,ask:3772.2,observedAt:new Date(now.getTime()-30_000).toISOString(),
  },now);
  assert.equal(q.source,"USER_ENTERED_BROKER_UNVERIFIED");
  assert.equal(q.bid,3771.7);
  assert.equal(q.ask,3772.2);
  for(const bad of [
    {bid:3772.2,ask:3771.7,observedAt:now.toISOString()},
    {bid:3771,ask:3772,observedAt:new Date(now.getTime()-400000).toISOString()},
    {bid:3771,ask:3772,observedAt:new Date(now.getTime()+70000).toISOString()},
    {bid:3771,ask:3788,observedAt:now.toISOString()},
  ])assert.throws(()=>validateBrokerGoldQuote(bad,now));
});

test("valid EODHD prices with no matching swings or aligned indicators can stay WAIT",()=>{
  const data=bars();
  const last=data.at(-1).close;
  const p=analyzeGoldRetest(data,delayed(last),now);
  assert.equal(p.action,"NO_AUTOMATED_ORDER");
  assert.ok(["WAIT","BUY","SELL"].includes(p.decision));
  if(p.decision==="SELL"){
    assert.equal(p.orderType,"SELL_LIMIT");
    assert.ok(p.entry>last);
    assert.ok(p.stopLoss>p.entry);
    assert.ok(p.takeProfit1<last);
  }
  if(p.decision==="BUY"){
    assert.equal(p.orderType,"BUY_LIMIT");
    assert.ok(p.entry<last);
    assert.ok(p.stopLoss<p.entry);
    assert.ok(p.takeProfit1>last);
  }
  if(p.entry!==null){
    assert.ok(p.distanceFromReferencePercent<=1.01);
    assert.ok(p.rewardRisk1>=1.2);
  }
  assert.notEqual(p.status,"GO");
});

test("server-side Gold vendor calls use fixed XAUUSD.FOREX paths only, no URL from client",async()=>{
  const urls=[];
  const fake=async(url)=>{
    urls.push(url);
    const data=url.includes("/real-time/")
      ?{code:"XAUUSD.FOREX",close:3772,timestamp:epoch-60}:fixture();
    return new Response(JSON.stringify(data),{
      status:200,headers:{"content-type":"application/json"},
    });
  };
  const q=await fetchGoldDelayedQuote("FAKE_TEST_KEY",fake,now);
  const rows=await fetchGoldHourlyCandles("FAKE_TEST_KEY",fake,now);
  assert.equal(q.last,3772);
  assert.equal(rows.length,150);
  assert.equal(urls.length,2);
  assert.equal(new URL(urls[0]).pathname,"/api/real-time/XAUUSD.FOREX");
  assert.equal(new URL(urls[1]).pathname,"/api/intraday/XAUUSD.FOREX");
  assert.equal(new URL(urls[1]).searchParams.get("interval"),"1h");
  assert.ok(urls.every(x=>new URL(x).host==="eodhd.com"));
});


test("validated bearish H1 pivots issue SELL LIMIT ABOVE actual reference, with lower support TP",()=>{
  const rows=fixture(-.1,.75).map((bar,i)=>{
    const c=3772-.1*(i-149)+3*Math.sin(i*.18+.75);
    return {...bar,open:c-.15,high:c+1.3,low:c-1.3,close:c};
  });
  const data=parseGoldHourlyCandles(rows,now);
  const reference=data.at(-1).close;
  const p=analyzeGoldRetest(data,delayed(reference),now);
  assert.equal(p.decision,"SELL",JSON.stringify({reasons:p.reasons,quote:reference,evidence:p.evidence}));
  assert.equal(p.orderType,"SELL_LIMIT");
  assert.equal(p.status,"INDICATIVE_ONLY");
  assert.ok(p.entry>reference);
  assert.ok(p.stopLoss>p.entry);
  assert.ok(p.takeProfit1<reference);
  assert.ok(p.takeProfit2<p.takeProfit1);
  assert.ok(p.distanceFromReferencePercent<=1);
  assert.ok(p.rewardRisk1>=1.2);
  assert.equal(p.action,"NO_AUTOMATED_ORDER");
});

test("validated bullish H1 pivots issue BUY LIMIT BELOW reference, not a buy-stop above market",()=>{
  const rows=fixture(.1,3.75).map((bar,i)=>{
    const c=3772+.1*(i-149)+3*Math.sin(i*.18+3.75);
    return {...bar,open:c-.15,high:c+1.3,low:c-1.3,close:c};
  });
  const data=parseGoldHourlyCandles(rows,now);
  const reference=data.at(-1).close;
  const p=analyzeGoldRetest(data,delayed(reference),now);
  assert.equal(p.decision,"BUY");
  assert.equal(p.orderType,"BUY_LIMIT");
  assert.ok(p.entry<reference);
  assert.ok(p.stopLoss<p.entry);
  assert.ok(p.takeProfit1>reference);
  assert.ok(p.takeProfit2>p.takeProfit1);
  assert.ok(p.distanceFromReferencePercent<=1);
  assert.ok(p.rewardRisk1>=1.2);
  assert.equal(p.action,"NO_AUTOMATED_ORDER");
});
