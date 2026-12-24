import test from "node:test";
import assert from "node:assert/strict";
import {assessHfmGoldTradingHours} from "../src/lib/hfm-gold-trading-hours.ts";

test("December HFM rollover explains 06:26 WITA XAUUSDc STALE without authorizing LIVE",()=>{
  // Friday 4 Dec 2026 06:26 WITA == Thursday 3 Dec 22:26 UTC.
  const time=new Date("2026-12-03T22:26:00Z");
  const result=assessHfmGoldTradingHours(time);
  assert.equal(result?.isEstimatedDailyBreak,true);
  assert.equal(result?.serverOffsetHours,2);
  assert.equal(result?.witaBreakWindow,"05.58–07.05 WITA");
  assert.equal("status" in result,false);
  assert.equal("trade" in result,false);
});

test("winter after 07:05 WITA is outside estimated regular Gold break",()=>{
  assert.equal(assessHfmGoldTradingHours(
    new Date("2026-12-03T23:05:30Z"))?.isEstimatedDailyBreak,false);
  assert.equal(assessHfmGoldTradingHours(
    new Date("2026-12-03T21:58:30Z"))?.isEstimatedDailyBreak,true);
  assert.equal(assessHfmGoldTradingHours(
    new Date("2026-12-03T21:55:00Z"))?.isEstimatedDailyBreak,false);
});

test("summer server GMT+3 and window shift to 04:58–06:05 WITA",()=>{
  const during=assessHfmGoldTradingHours(new Date("2026-07-13T21:26:00Z"));
  assert.equal(during?.serverOffsetHours,3);
  assert.equal(during?.isEstimatedDailyBreak,true);
  assert.equal(during?.witaBreakWindow,"04.58–06.05 WITA");
  assert.equal(assessHfmGoldTradingHours(
    new Date("2026-07-13T22:06:00Z"))?.isEstimatedDailyBreak,false);
});

test("DST boundary and invalid dates produce conservative estimates",()=>{
  // Start of 2026 DST: last Sunday in March 01:00 UTC
  assert.equal(assessHfmGoldTradingHours(
    new Date("2026-03-29T00:59:59Z"))?.serverOffsetHours,2);
  assert.equal(assessHfmGoldTradingHours(
    new Date("2026-03-29T01:00:00Z"))?.serverOffsetHours,3);
  // End of 2026 DST: last Sunday in October 01:00 UTC
  assert.equal(assessHfmGoldTradingHours(
    new Date("2026-10-25T00:59:59Z"))?.serverOffsetHours,3);
  assert.equal(assessHfmGoldTradingHours(
    new Date("2026-10-25T01:00:00Z"))?.serverOffsetHours,2);
  assert.equal(assessHfmGoldTradingHours(new Date("invalid")),null);
});
