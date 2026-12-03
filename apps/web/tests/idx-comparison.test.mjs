import test from "node:test";
import assert from "node:assert/strict";
import { parseIdxComparisonSymbols } from "../src/lib/idx-comparison.ts";

test("normalizes only explicitly chosen IDX ticker codes, preserving user order", () => {
  assert.deepEqual(parseIdxComparisonSymbols("BBCA, bbri.jk; TLKM"), ["BBCA","BBRI","TLKM"]);
  assert.deepEqual(parseIdxComparisonSymbols(" bbca   BBRI "), ["BBCA","BBRI"]);
});

test("accepts only 2–5 tickers, not an unbounded automatic full-exchange scan", () => {
  assert.throws(() => parseIdxComparisonSymbols("BBCA"), /2–5/);
  assert.throws(() => parseIdxComparisonSymbols(""), /2–5/);
  assert.throws(() => parseIdxComparisonSymbols("BBCA,BBRI,TLKM,ASII,ICBP,NCKL"), /2–5/);
  assert.equal(parseIdxComparisonSymbols("BBCA,BBRI,TLKM,ASII,ICBP").length, 5);
});

test("rejects duplicate symbols and market symbols not in IDX four-char contract", () => {
  for (const input of ["BBCA,bbca.jk","BBCA,BBCA","BBCA,EURUSD","BBCA,XAUUSD","BBCA,TSLA.US","BBCA,/api/x"]) {
    assert.throws(() => parseIdxComparisonSymbols(input));
  }
});

test("invalid ticker and oversized input never become provider requests", () => {
  assert.throws(() => parseIdxComparisonSymbols("BBCA,___"), /tidak valid/);
  assert.throws(() => parseIdxComparisonSymbols("BBCA,"+"A".repeat(201)), /panjang/);
});
