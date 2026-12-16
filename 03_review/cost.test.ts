import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAmount, validated, totals, type Line } from "../02_build/output/cost.ts";

test("planned SGD is positive whole cents, with no rounding or exponents", () => {
  assert.equal(parseAmount("80.01"), 8001);
  assert.equal(parseAmount("0.10"), 10);
  assert.equal(parseAmount("100"), 10000);
  for (const bad of ["0", "-1", "3.141", "1e4", "NaN", "", "9999999999999"])
    assert.equal(parseAmount(bad), null);
});
const item: Line = {
  id: "row1",
  asset: "L08-AHU",
  description: "Inspect",
  cents: 1200,
  year: 2027,
  kind: "OPEX",
};
test("costs stay separated by budget year and type", () => {
  assert.deepEqual(
    totals(
      [item, { ...item, id: "row2", kind: "CAPEX", cents: 120 }, { ...item, id: "row3", year: 2028 }],
      2027,
    ),
    { OPEX: 1200, CAPEX: 120 },
  );
});
test("reject corrupt, duplicate, or unlinked lines without losing saved records", () => {
  assert.deepEqual(validated([item]), [item]);
  for (const value of [
    [item, item],
    null,
    [null],
    [{ ...item, cents: 0 }],
    [{ ...item, year: 20 }],
    [{ ...item, asset: "wrong" }],
    [{ ...item, description: " " }],
    [{ ...item, cents: 1.5 }],
  ])
    assert.throws(() => validated(value));
});

test("validated rejects whitespace-only ids and unexpected extra properties from tampered storage", () => {
  assert.throws(() => validated([{ ...item, id: "   " }]));
  assert.throws(() => validated([{ ...item, approved: true }]));
});

test("isValidDraftDescription accepts normal single-line labels and rejects blank, oversized, or control-char text", async () => {
  const { isValidDraftDescription } = await import("../02_build/output/cost.ts");
  assert.equal(isValidDraftDescription("Check AHU filter differential"), true);
  assert.equal(isValidDraftDescription("a".repeat(96)), true);
  for (const bad of ["", "   ", "a".repeat(97), "Filter\tchange", "Line1\nLine2", "Nul\x00byte", "Del\x7fbyte"]) {
    assert.equal(isValidDraftDescription(bad), false, `Expected ${JSON.stringify(bad)} to be rejected`);
  }
});
