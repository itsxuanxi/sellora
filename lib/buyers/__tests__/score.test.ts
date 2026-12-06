import { test } from "node:test";
import assert from "node:assert/strict";
import { computeBuyerScore, type ScorableBuyerSignal } from "@/lib/buyers/score";
import { chooseNextAction } from "@/lib/buyers/next-action";
import { DIMENSION_MAX, INFERRED_ONLY_SCORE_CAP } from "@/lib/buyers/config";

const NOW = new Date("2026-12-06T00:00:00.000Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

let n = 0;
function sig(p: Partial<ScorableBuyerSignal>): ScorableBuyerSignal {
  n += 1;
  return {
    id: `s${n}`,
    signalType: "marketing_hire",
    title: "Hiring a growth marketer",
    occurredAt: daysAgo(3),
    confidence: "high",
    expired: false,
    evidenceKind: "verified",
    relevance: null,
    ...p,
  };
}

test("dimension maxima sum to 100", () => {
  assert.equal(Object.values(DIMENSION_MAX).reduce((a, b) => a + b, 0), 100);
});

test("no signals: score is fit-only, low confidence, honest why-now", () => {
  const r = computeBuyerScore({ baseFit: 80, hasIcp: true, signals: [], now: NOW });
  assert.equal(r.score, Math.round(0.8 * DIMENSION_MAX.fit));
  assert.equal(r.confidence, "low");
  assert.match(r.whyNow[0], /No buying signal/);
});

test("fresh verified time-bound signals outrank the same buyer with stale ones", () => {
  const fresh = computeBuyerScore({
    baseFit: 70,
    hasIcp: true,
    signals: [sig({ signalType: "marketing_leader_change", title: "New CMO" }), sig({})],
    now: NOW,
  });
  const stale = computeBuyerScore({
    baseFit: 70,
    hasIcp: true,
    signals: [
      sig({ signalType: "marketing_leader_change", title: "New CMO", occurredAt: daysAgo(110) }),
      sig({ occurredAt: daysAgo(55) }),
    ],
    now: NOW,
  });
  assert.ok(fresh.score > stale.score, `${fresh.score} > ${stale.score}`);
  assert.equal(fresh.confidence, "high");
  const urgency = fresh.components.find((c) => c.dimension === "urgency")!;
  assert.equal(urgency.points, DIMENSION_MAX.urgency);
});

test("every component stays within its maximum and carries a reason", () => {
  const r = computeBuyerScore({
    baseFit: 100,
    hasIcp: true,
    fitAssessment: { adjustment: 99, reasons: ["x"], citations: 2 },
    signals: [
      sig({ signalType: "agency_search" }),
      sig({ signalType: "funding_round" }),
      sig({ signalType: "marketing_leader_change" }),
      sig({ signalType: "proposal_opened" }),
    ],
    now: NOW,
  });
  for (const c of r.components) {
    assert.ok(c.points >= 0 && c.points <= c.maxPoints, `${c.dimension} ${c.points}/${c.maxPoints}`);
    assert.ok(c.reason.length > 10);
  }
  assert.ok(r.score <= 100);
});

test("inferred-only evidence is capped and never reaches 'contact now'", () => {
  const r = computeBuyerScore({
    baseFit: 100,
    hasIcp: true,
    signals: [
      sig({ evidenceKind: "inferred", signalType: "agency_search" }),
      sig({ evidenceKind: "inferred", signalType: "funding_round" }),
      sig({ evidenceKind: "inferred", signalType: "marketing_leader_change" }),
    ],
    now: NOW,
  });
  assert.ok(r.score <= INFERRED_ONLY_SCORE_CAP);
  assert.equal(r.verifiedSignals, 0);
  const next = chooseNextAction({
    score: r,
    fitPct: 100,
    discoveryStatus: "candidate",
    suppressed: false,
    lastContactedAt: null,
    repliedSinceContact: false,
    dormantEngaged: false,
    newSignalSinceContact: false,
    hasContact: false,
    now: NOW,
  });
  assert.equal(next.action, "verify_evidence");
});

test("an uncited fit assessment moves fit less than a cited one", () => {
  const base = { baseFit: 50, hasIcp: true, signals: [], now: NOW };
  const cited = computeBuyerScore({ ...base, fitAssessment: { adjustment: 50, reasons: [], citations: 1 } });
  const uncited = computeBuyerScore({ ...base, fitAssessment: { adjustment: 50, reasons: [], citations: 0 } });
  const fit = (r: typeof cited) => r.components.find((c) => c.dimension === "fit")!.points;
  assert.ok(fit(cited) > fit(uncited));
});

test("signals the agent judged irrelevant to the offering do not add intent", () => {
  const relevant = computeBuyerScore({
    baseFit: 50, hasIcp: true, signals: [sig({ signalType: "funding_round", relevance: 80 })], now: NOW,
  });
  const irrelevant = computeBuyerScore({
    baseFit: 50, hasIcp: true, signals: [sig({ signalType: "funding_round", relevance: 10 })], now: NOW,
  });
  const intent = (r: typeof relevant) => r.components.find((c) => c.dimension === "intent")!.points;
  assert.ok(intent(relevant) > 0);
  assert.equal(intent(irrelevant), 0);
});

test("approved learned multipliers change intent, but only within bounds", () => {
  const signals = [sig({ signalType: "funding_round" })];
  const plain = computeBuyerScore({ baseFit: 50, hasIcp: true, signals, now: NOW });
  const boosted = computeBuyerScore({ baseFit: 50, hasIcp: true, signals, multipliers: { funding_round: 1.4 }, now: NOW });
  const absurd = computeBuyerScore({ baseFit: 50, hasIcp: true, signals, multipliers: { funding_round: 50 }, now: NOW });
  const intent = (r: typeof plain) => r.components.find((c) => c.dimension === "intent")!.points;
  assert.ok(intent(boosted) > intent(plain));
  assert.equal(intent(absurd), intent(boosted));
});

test("suppression always wins, whatever the score", () => {
  const r = computeBuyerScore({
    baseFit: 100, hasIcp: true,
    signals: [sig({ signalType: "agency_search" }), sig({ signalType: "marketing_leader_change" })],
    now: NOW,
  });
  const next = chooseNextAction({
    score: r, fitPct: 100, discoveryStatus: null, suppressed: true,
    lastContactedAt: null, repliedSinceContact: false, dormantEngaged: false,
    newSignalSinceContact: false, hasContact: true, now: NOW,
  });
  assert.equal(next.action, "disqualify");
});

test("a dormant, once-engaged buyer with a new signal is re-engaged", () => {
  const r = computeBuyerScore({ baseFit: 70, hasIcp: true, signals: [sig({})], now: NOW });
  const next = chooseNextAction({
    score: r, fitPct: 70, discoveryStatus: null, suppressed: false,
    lastContactedAt: daysAgo(120), repliedSinceContact: false, dormantEngaged: true,
    newSignalSinceContact: true, hasContact: true, now: NOW,
  });
  assert.equal(next.action, "re_engage");
});

test("recent unanswered contact means wait, unless something new happened", () => {
  const r = computeBuyerScore({
    baseFit: 100, hasIcp: true,
    signals: [sig({ signalType: "agency_search" }), sig({ signalType: "marketing_leader_change" })],
    now: NOW,
  });
  const base = {
    score: r, fitPct: 100, discoveryStatus: null, suppressed: false,
    lastContactedAt: daysAgo(4), repliedSinceContact: false, dormantEngaged: false,
    hasContact: true, now: NOW,
  };
  assert.equal(chooseNextAction({ ...base, newSignalSinceContact: false }).action, "monitor");
  assert.equal(chooseNextAction({ ...base, newSignalSinceContact: true }).action, "contact_now");
});
