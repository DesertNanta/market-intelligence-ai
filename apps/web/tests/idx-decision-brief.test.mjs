import test from "node:test";
import assert from "node:assert/strict";
import {buildIdxDecisionBrief} from "../src/lib/idx-decision-brief.ts";

const baselineReport={
  symbol:"BBCA",displayName:"Bank Central Asia",source:"EODHD",
  exchange:"IDX",currency:"IDR",isRealtime:false,pricing:"UNADJUSTED_OHLC",
  lastTradingDate:"2026-12-18",lastTradeDateAgeDays:1,
  candlesUsed:220,close:1000,trend:"UP",rsi14:61,relativeVolume20:1.22,
  support20:945,resistance20:1070,staleByCalendarDays:false,
  summary:["Struktur historis menguat: close > EMA20 > EMA50."],
};
const buy={market:"IDX",direction:"BUY",
  type:"CONDITIONAL_STOP_ENTRY_NEXT_SESSION",expiresOn:"NEXT_NEW_EOD_CANDLE",
  entry:1080,stopLoss:1030,takeProfit1:1155,takeProfit2:1205,
  riskPerUnit:50,rewardRisk1:1.5,rewardRisk2:2.5,tickSizeIDR:5,
  activation:"Hanya jika breakout terkonfirmasi."};
const baselinePlan={
  version:"CONDITIONAL_EOD_SETUP_V1",market:"IDX",symbol:"BBCA",
  source:"EODHD",isRealtime:false,referenceDate:"2026-12-18",
  referenceClose:1000,decision:"BUY",mainSetup:buy,buyWatch:buy,
  stockExitAlert:null,vetoes:[],nextAction:"BUY hanya bila breakout terpicu.",
};
const quality={recent:{status:"NO_FLAGS"}};
const analyze=(report={},plan={},q=quality)=>buildIdxDecisionBrief(
  {...baselineReport,...report},{...baselinePlan,...plan},q);

test("Bullish EOD labels technical condition good but action only WATCH BUY with original tick-aligned levels",()=>{
  const decision=analyze();
  assert.equal(decision.condition,"BAGUS_TEKNIKAL");
  assert.equal(decision.action,"WATCH_BUY");
  assert.equal(decision.waitAt,1080);
  assert.equal(decision.mainLevels.entry,1080);
  assert.equal(decision.mainLevels.stopLoss,1030);
  assert.equal(decision.mainLevels.takeProfit1,1155);
  assert.equal(decision.mainLevels.takeProfit2,1205);
  assert.equal(decision.mainLevels.tickSizeIDR,5);
  assert.equal(decision.watchOnlyLevels,null);
  assert.equal(decision.fundamentalsVerified,false);
  assert.equal(decision.liveBrokerQuote,false);
  assert.equal(decision.orderReady,false);
  assert.match(decision.waitInstruction,/bukan beli sekarang/i);
});
test("Bearish stock plan explains bad TECHNICAL trend and EXIT for existing holdings, never short sell or TP",()=>{
  const out=analyze({trend:"DOWN",rsi14:38},{
    decision:"SELL",mainSetup:null,
    stockExitAlert:{direction:"SELL_TO_EXIT_ONLY",belowPrice:910,
      takeProfit:null,explanation:"Turun."},
  });
  assert.equal(out.condition,"BURUK_TEKNIKAL");
  assert.equal(out.action,"REVIEW_EXIT");
  assert.equal(out.exitBelow,910);
  assert.equal(out.mainLevels,null);
  assert.equal(out.waitAt,1080);
  assert.equal(out.watchOnlyLevels.entry,1080);
  assert.match(out.actionReason,/bukan membuka short BEI/);
});
test("Mixed trend remains WAIT but exposes separately labeled wait-only breakout levels",()=>{
  const out=analyze({trend:"MIXED",rsi14:53},{
    decision:"WAIT",mainSetup:null,stockExitAlert:null,
    nextAction:"EMA dan RSI tidak searah.",
  });
  assert.equal(out.condition,"NETRAL");
  assert.equal(out.action,"WAIT");
  assert.equal(out.mainLevels,null);
  assert.equal(out.waitAt,1080);
  assert.equal(out.watchOnlyLevels.entry,1080);
  assert.match(out.waitInstruction,/bukan instruksi entry/i);
});
test("A data quality veto withholds every proposed entry/SL/TP and support resistance",()=>{
  const out=analyze({}, {vetoes:["Kualitas OHLC belum aman."]});
  assert.equal(out.condition,"DATA_PERLU_CEK");
  assert.equal(out.action,"WAIT");
  assert.equal(out.mainLevels,null);
  assert.equal(out.watchOnlyLevels,null);
  assert.equal(out.waitAt,null);
  assert.equal(out.support,null);
  assert.equal(out.resistance,null);
  assert.ok(out.blockers.length>0);
});
test("Recent OHLC anomaly, stale bars and mismatched API symbol each force fail closed",()=>{
  const cases=[
    analyze({}, {},{recent:{status:"REVIEW"}}),
    analyze({staleByCalendarDays:true,lastTradeDateAgeDays:9}),
    analyze({}, {symbol:"TLKM"}),
    analyze({}, {referenceClose:1100}),
  ];
  for(const item of cases){
    assert.equal(item.condition,"DATA_PERLU_CEK");
    assert.equal(item.mainLevels,null);
    assert.equal(item.waitAt,null);
    assert.equal(item.action,"WAIT");
    assert.equal(item.fundamentalsVerified,false);
  }
});
test("A fake/invalid BUY risk ladder cannot be shown as an active entry",()=>{
  const bad={...buy,stopLoss:1100};
  const out=analyze({}, {mainSetup:bad,buyWatch:bad});
  assert.equal(out.action,"WAIT");
  assert.equal(out.mainLevels,null);
  assert.equal(out.watchOnlyLevels,null);
  assert.equal(out.waitAt,null);
});
test("No fallback price is fabricated if no validated watch or main setup exists",()=>{
  const out=analyze({}, {decision:"WAIT",mainSetup:null,buyWatch:null});
  assert.equal(out.action,"WAIT");
  assert.equal(out.mainLevels,null);
  assert.equal(out.watchOnlyLevels,null);
  assert.equal(out.waitAt,null);
});
