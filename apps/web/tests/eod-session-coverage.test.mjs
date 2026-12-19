import test from "node:test";
import assert from "node:assert/strict";
import { inspectEodSessionCoverage } from "../src/lib/eod-session-coverage.ts";

const candle = date => ({
  time: date + "T00:00:00.000Z",
  epoch: Date.parse(date + "T00:00:00.000Z"),
  open: 100, high: 110, low: 90, close: 100, volume: 1000,
});
const dates = list => list.map(candle);

test("Friday to Monday is a normal weekend and not a candidate missing-session warning", () => {
  const result = inspectEodSessionCoverage(dates(["2026-11-27", "2026-11-30"]));
  assert.equal(result.status, "NO_WEEKDAY_CANDIDATES");
  assert.equal(result.gapIntervalCount, 0);
  assert.equal(result.weekdayDatesWithoutBar, 0);
  assert.deepEqual(result.gaps, []);
  assert.equal(result.basis, "UTC_WEEKDAYS_EXCLUDING_WEEKENDS_HOLIDAYS_UNVERIFIED");
});

test("Thursday to Monday conservatively flags Friday as unverified holiday-or-data candidate", () => {
  const result = inspectEodSessionCoverage(dates(["2026-12-03", "2026-12-07"]));
  assert.equal(result.status, "REVIEW_MARKET_CALENDAR");
  assert.deepEqual(result.gaps, [{
    previousCandleDate: "2026-12-03",
    nextCandleDate: "2026-12-07",
    weekdaysWithoutBar: 1,
    firstWeekdayDate: "2026-12-04",
    lastWeekdayDate: "2026-12-04",
  }]);
});

test("Friday to Tuesday has one weekday candidate (Monday), not three days missing", () => {
  const result = inspectEodSessionCoverage(dates(["2026-12-04", "2026-12-08"]));
  assert.equal(result.weekdayDatesWithoutBar, 1);
  assert.equal(result.gaps[0].firstWeekdayDate, "2026-12-07");
});

test("year-end holiday candidate is explicitly unverified and excluded weekends", () => {
  const result = inspectEodSessionCoverage(dates(["2026-12-31", "2027-01-04"]));
  assert.equal(result.weekdayDatesWithoutBar, 1);
  assert.equal(result.gaps[0].firstWeekdayDate, "2027-01-01");
  // Do not call it a genuine missing session: Jan 1 may be a market holiday.
  assert.equal(result.status, "REVIEW_MARKET_CALENDAR");
});

test("long gaps expose their exact boundaries, missing weekdays and total count", () => {
  const result = inspectEodSessionCoverage(dates([
    "2026-11-23", "2026-12-01", "2026-12-02", "2026-12-07",
  ]));
  assert.equal(result.gapIntervalCount, 2);
  assert.equal(result.weekdayDatesWithoutBar, 7); // 5 in first span; Thu + Fri in second
  assert.deepEqual(result.gaps.map(g => g.weekdaysWithoutBar), [5, 2]);
  assert.equal(result.gaps[0].firstWeekdayDate, "2026-11-24");
  assert.equal(result.gaps[0].lastWeekdayDate, "2026-11-30");
});

test("visible candidate ranges cap at 12 while preserving all totals", () => {
  const mondays = Array.from({ length: 16 }, (_, i) =>
    new Date(Date.UTC(2026, 10, 23 + 7 * i)).toISOString().slice(0, 10));
  const result = inspectEodSessionCoverage(dates(mondays));
  assert.equal(result.gapIntervalCount, 15);
  assert.equal(result.weekdayDatesWithoutBar, 60);
  assert.equal(result.gaps.length, 12);
  assert.equal(result.truncated, true);
});

test("zero or one candle does not fabricate candidate sessions", () => {
  for (const input of [[], dates(["2026-11-27"])]) {
    const result = inspectEodSessionCoverage(input);
    assert.equal(result.status, "INSUFFICIENT");
    assert.equal(result.weekdayDatesWithoutBar, 0);
    assert.equal(result.gapIntervalCount, 0);
  }
});

test("unsorted, duplicate dates, and inconsistent epoch fail closed", () => {
  assert.throws(() => inspectEodSessionCoverage(dates(["2026-11-30", "2026-11-27"])), /unik dan terurut/);
  assert.throws(() => inspectEodSessionCoverage(dates(["2026-11-30", "2026-11-30"])), /unik dan terurut/);
  assert.throws(() => inspectEodSessionCoverage([{ ...candle("2026-11-30"), time: "2026-11-29T00:00:00.000Z" }]), /tidak konsisten/);
  assert.throws(() => inspectEodSessionCoverage([{ ...candle("2026-11-30"), epoch: Infinity }]), /tidak valid/);
});

test("provider OHLC candle objects are not changed by coverage inspection", () => {
  const candles = dates(["2026-12-03", "2026-12-07"]);
  const serialized = JSON.stringify(candles);
  inspectEodSessionCoverage(candles);
  assert.equal(JSON.stringify(candles), serialized);
});
