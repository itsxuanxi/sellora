import { test } from "node:test";
import assert from "node:assert/strict";
import { decisiveLabel, proposeMultipliers, type LabelledBuyer } from "@/lib/buyers/learning";
import { canContinue, canStartRun, monthStart, usageCostMicros } from "@/lib/buyers/budget";
import { MAX_MULTIPLIER_STEP, MULTIPLIER_BOUNDS } from "@/lib/buyers/config";

function buyers(type: string, pos: number, neg: number): LabelledBuyer[] {
  const out: LabelledBuyer[] = [];
  for (let i = 0; i < pos; i++) out.push({ accountId: `${type}p${i}`, label: "relevant", signalTypes: [type] });
  for (let i = 0; i < neg; i++) out.push({ accountId: `${type}n${i}`, label: "not_relevant", signalTypes: [type] });
  return out;
}

test("a signal type that keeps producing good buyers is proposed up, a bad one down", () => {
  const p = proposeMultipliers([...buyers("agency_search", 8, 1), ...buyers("job_surge", 1, 8)], {});
  const up = p.changes.find((c) => c.signalType === "agency_search")!;
  const down = p.changes.find((c) => c.signalType === "job_surge")!;
  assert.ok(up.to > 1);
  assert.ok(down.to < 1);
  assert.equal(p.basedOnFeedback, 18);
});

test("too few observations change nothing", () => {
  const p = proposeMultipliers(buyers("funding_round", 3, 0), {});
  assert.equal(p.changes.length, 0);
});

test("one proposal moves a multiplier at most one step and never past the bounds", () => {
  const p = proposeMultipliers([...buyers("agency_search", 40, 0), ...buyers("job_surge", 0, 40)], {
    agency_search: 1.35,
  });
  for (const c of p.changes) {
    assert.ok(Math.abs(c.to - c.from) <= MAX_MULTIPLIER_STEP + 1e-9);
    assert.ok(c.to <= MULTIPLIER_BOUNDS.max && c.to >= MULTIPLIER_BOUNDS.min);
  }
});

test("decisiveLabel prefers outcomes over opinions", () => {
  assert.equal(decisiveLabel(["not_relevant", "relevant", "won"]), "won");
  assert.equal(decisiveLabel([]), null);
});

test("cost: tokens and searches price in integer micro-dollars", () => {
  const micros = usageCostMicros("claude-sonnet-5-5", {
    input_tokens: 10_000,
    output_tokens: 1_000,
    server_tool_use: { web_search_requests: 3 },
  });
  // 10k × $2/M + 1k × $10/M + 3 × $0.01 = $0.02 + $0.01 + $0.03
  assert.equal(micros, 60_000);
});

test("unknown models are priced conservatively high", () => {
  const known = usageCostMicros("claude-sonnet-5-5", { input_tokens: 1000, output_tokens: 1000 });
  const unknown = usageCostMicros("some-future-model", { input_tokens: 1000, output_tokens: 1000 });
  assert.ok(unknown > known);
});

test("budget gate: refuses to start when exhausted or set to zero", () => {
  assert.equal(canStartRun(0, 2000).ok, true);
  assert.equal(canStartRun(19_900_000, 2000).ok, false); // $19.90 of $20
  assert.equal(canStartRun(0, 0).ok, false);
  assert.equal(canContinue(19_000_000, 900_000, 2000), true);
  assert.equal(canContinue(19_000_000, 1_000_000, 2000), false);
});

test("monthStart is the first UTC instant of the month", () => {
  assert.equal(monthStart(new Date("2026-12-06T15:00:00Z")).toISOString(), "2026-12-01T00:00:00.000Z");
});
