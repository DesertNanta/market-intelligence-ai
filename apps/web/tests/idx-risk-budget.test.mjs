import test from "node:test";
import assert from "node:assert/strict";
import { calculateLongOnlyRiskBudget } from "../src/lib/idx-risk-budget.ts";

const example = { equityIDR: 4_500_000, riskPercent: 1,
  referenceEntryIDR: 6175, stopIDR: 6000, targetIDR: 6500 };

test("long-only sizing respects risk budget, cash budget and IDX 100-share lots", () => {
  const result = calculateLongOnlyRiskBudget(example);
  assert.equal(result.status, "VALID");
  assert.equal(result.amountAtRiskIDR, 45_000);
  assert.equal(result.riskPerShareIDR, 175);
  assert.equal(result.rewardPerShareIDR, 325);
  assert.equal(result.lots, 2);
  assert.equal(result.shares, 200);
  assert.equal(result.estimatedNotionalIDR, 1_235_000);
  assert.equal(result.maximumPriceRiskIDR, 35_000);
  assert.ok(Math.abs(result.rewardRiskRatio - 325/175) < 1e-12);
});

test("cash cap still applies even if risk budget permits more shares", () => {
  const result = calculateLongOnlyRiskBudget({
    equityIDR: 100_000, riskPercent: 5, referenceEntryIDR: 500,
    stopIDR: 499, targetIDR: 520,
  });
  assert.equal(result.status, "VALID");
  assert.equal(result.lots, 2);
  assert.equal(result.shares, 200);
  assert.equal(result.estimatedNotionalIDR, 100_000);
});

test("insufficient equity does not invent fractional lots", () => {
  const result = calculateLongOnlyRiskBudget({
    equityIDR: 2_000, riskPercent: 1, referenceEntryIDR: 500,
    stopIDR: 450, targetIDR: 600,
  });
  assert.equal(result.status, "INSUFFICIENT_CAPITAL");
  assert.equal(result.lots, 0);
  assert.equal(result.shares, 0);
  assert.equal(result.maximumPriceRiskIDR, 0);
});

test("invalid long-only ordering, non-finite values and excessive risk fail closed", () => {
  for (const input of [
    { ...example, stopIDR: 6175 },
    { ...example, stopIDR: 7000 },
    { ...example, targetIDR: 6100 },
    { ...example, riskPercent: 6 },
    { ...example, equityIDR: 0 },
    { ...example, equityIDR: NaN },
    { ...example, targetIDR: Infinity },
    { ...example, stopIDR: 0 },
  ]) {
    const result = calculateLongOnlyRiskBudget(input);
    assert.equal(result.status, "INVALID");
    assert.equal(result.shares, 0);
    assert.equal(result.estimatedNotionalIDR, null);
  }
});

test("simulator caveats always state fees/slippage and IDX is long-only", () => {
  const result = calculateLongOnlyRiskBudget(example);
  assert.ok(result.caveats.some(x => x.includes("slippage")));
  assert.ok(result.caveats.some(x => x.includes("LONG")));
});
