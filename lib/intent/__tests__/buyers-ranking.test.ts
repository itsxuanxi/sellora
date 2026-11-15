import { test } from "node:test";
import assert from "node:assert/strict";
import { compareBuyers, type BuyerView } from "@/lib/intent/buyers";

const base = (over: Partial<BuyerView>): BuyerView =>
  ({
    id: "x",
    score: 50,
    confidence: "medium",
    fit: { score: 50, label: "Partial", matched: [], missed: [], unknown: [] },
    evidence: [],
    ...over,
  }) as BuyerView;

test("score decides first", () => {
  const list = [base({ id: "a", score: 40 }), base({ id: "b", score: 80 })].sort(compareBuyers);
  assert.equal(list[0].id, "b");
});

test("equal scores: confidence, then fit, then recency", () => {
  const sorted = [
    base({ id: "low-conf", confidence: "low" }),
    base({ id: "high-conf", confidence: "high" }),
  ].sort(compareBuyers);
  assert.equal(sorted[0].id, "high-conf");

  const byFit = [
    base({ id: "weak", fit: { score: 0, label: "Weak", matched: [], missed: [], unknown: [] } }),
    base({ id: "strong", fit: { score: 100, label: "Strong", matched: [], missed: [], unknown: [] } }),
  ].sort(compareBuyers);
  assert.equal(byFit[0].id, "strong");
});

test("a company with no judged fit does not outrank one with a strong fit", () => {
  const sorted = [
    base({ id: "unknown", fit: { score: null, label: "Unknown", matched: [], missed: [], unknown: [] } }),
    base({ id: "partial" }),
  ].sort(compareBuyers);
  assert.equal(sorted[0].id, "partial");
});
