import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SCORE_DISCLAIMER,
  classifyEvidence,
  freshness,
  icpCriteria,
  icpFit,
  intentBand,
  readinessIndicator,
  recencyLabel,
  recommendNextAction,
  timelineIndicator,
} from "@/lib/intent/presentation";

const NOW = new Date("2026-11-15T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

test("bands use the scorer's own cut-offs", () => {
  assert.equal(intentBand(100), "high");
  assert.equal(intentBand(70), "high");
  assert.equal(intentBand(69), "medium");
  assert.equal(intentBand(40), "medium");
  assert.equal(intentBand(39), "low");
  assert.equal(intentBand(0), "low");
});

test("the disclaimer says a score is not a purchase probability", () => {
  assert.match(SCORE_DISCLAIMER, /not a probability/i);
});

test("a signal with a named source is observed; with none it is inferred", () => {
  assert.equal(classifyEvidence({ signalType: "funding_round", sourceKind: "csv" }).basis, "observed");
  assert.equal(
    classifyEvidence({ signalType: "job_surge", sourceUrl: "https://example.com/jobs" }).basis,
    "observed"
  );
  assert.equal(classifyEvidence({ signalType: "job_surge" }).basis, "inferred");
});

test("derived signal types are inferred even when they have a source", () => {
  for (const t of ["no_activity", "competitor_research", "hiring_velocity_up"]) {
    assert.equal(
      classifyEvidence({ signalType: t, sourceKind: "csv", sourceUrl: "https://x.test" }).basis,
      "inferred",
      t
    );
  }
});

test("sample data is flagged independently of basis", () => {
  const viaSource = classifyEvidence({ signalType: "funding_round", sourceKind: "mock" });
  assert.equal(viaSource.isSample, true);
  assert.equal(viaSource.basis, "observed");
  assert.equal(
    classifyEvidence({ signalType: "funding_round", sourceKind: "csv", accountIsSample: true }).isSample,
    true
  );
  assert.equal(classifyEvidence({ signalType: "funding_round", sourceKind: "csv" }).isSample, false);
});

test("recency and freshness read the same age", () => {
  assert.equal(recencyLabel(daysAgo(0), NOW), "today");
  assert.equal(recencyLabel(daysAgo(1), NOW), "yesterday");
  assert.equal(recencyLabel(daysAgo(5), NOW), "5 days ago");
  assert.equal(recencyLabel(daysAgo(28), NOW), "4 weeks ago");
  assert.equal(freshness(daysAgo(3), NOW), "fresh");
  assert.equal(freshness(daysAgo(20), NOW), "recent");
  assert.equal(freshness(daysAgo(50), NOW), "ageing");
});

const criteria = icpCriteria({
  industries: "Fintech, Developer Tools",
  regions: "United States, Sweden",
  companySizes: "11-50, 51-200",
  buyerTitles: "CTO, VP Engineering",
});

test("a company matching all three dimensions is a strong fit", () => {
  const fit = icpFit({ industry: "Fintech", region: "Sweden", companySize: "11-50" }, criteria);
  assert.equal(fit.label, "Strong");
  assert.equal(fit.score, 100);
  assert.deepEqual(fit.missed, []);
});

test("a miss is named, and lowers the label", () => {
  const fit = icpFit({ industry: "Fintech", region: "Japan", companySize: "1-10" }, criteria);
  assert.deepEqual(fit.matched, ["Industry"]);
  assert.deepEqual(fit.missed, ["Location", "Company size"]);
  assert.equal(fit.label, "Weak");
});

test("unknown dimensions are never counted as misses", () => {
  const fit = icpFit({ industry: "Fintech" }, criteria);
  assert.deepEqual(fit.unknown, ["Location", "Company size"]);
  assert.equal(fit.score, 100);
  // One checked dimension can never read as a strong fit.
  assert.equal(fit.label, "Partial");
});

test("with nothing to judge, fit is Unknown rather than zero", () => {
  const fit = icpFit({}, criteria);
  assert.equal(fit.label, "Unknown");
  assert.equal(fit.score, null);
  assert.equal(icpFit({ industry: "Fintech" }, icpCriteria(null)).label, "Unknown");
});

test("timeline needs evidence; absence is stated, not guessed", () => {
  assert.equal(timelineIndicator([], NOW).supported, false);
  assert.equal(timelineIndicator([], NOW).label, "No timing evidence");
  const t = timelineIndicator(
    [{ signalType: "security_review_started", occurredAt: daysAgo(5) }],
    NOW
  );
  assert.equal(t.label, "Evaluating now");
  assert.deepEqual(t.basis, ["Security review started"]);
});

test("an old evaluation signal no longer claims the buyer is evaluating", () => {
  const t = timelineIndicator(
    [{ signalType: "demo_requested", occurredAt: daysAgo(100) }],
    NOW
  );
  assert.equal(t.supported, false);
});

test("budget evidence comes only from funding or a live buying process", () => {
  assert.equal(readinessIndicator([], NOW).label, "No budget evidence");
  assert.equal(
    readinessIndicator([{ signalType: "job_surge", occurredAt: daysAgo(2) }], NOW).supported,
    false
  );
  assert.equal(
    readinessIndicator([{ signalType: "funding_round", occurredAt: daysAgo(40) }], NOW).label,
    "Recent funding on record"
  );
  assert.equal(
    readinessIndicator([{ signalType: "procurement_started", occurredAt: daysAgo(10) }], NOW).label,
    "Buying process under way"
  );
});

const contacts = [
  { id: "a", name: "Ana Ops", position: "Office Manager", email: "ana@x.test" },
  { id: "b", name: "Ben Tech", position: "CTO", email: "ben@x.test" },
];

test("the contact is chosen by the seller's own buyer titles", () => {
  const rec = recommendNextAction({
    band: "high",
    signals: [{ signalType: "funding_round", occurredAt: daysAgo(2) }],
    contacts,
    buyerTitles: ["CTO"],
    now: NOW,
  });
  assert.equal(rec.contact?.id, "b");
  assert.match(rec.contactReason, /you listed/);
  assert.equal(rec.timing.label, "Today");
});

test("with no linked contact, no decision-maker is invented", () => {
  const rec = recommendNextAction({
    band: "high",
    signals: [{ signalType: "funding_round", occurredAt: daysAgo(2) }],
    contacts: [],
    buyerTitles: [],
    now: NOW,
  });
  assert.equal(rec.contact, null);
  assert.match(rec.action, /Find who owns this decision/);
});

test("low intent is a recommendation not to contact", () => {
  const rec = recommendNextAction({
    band: "low",
    signals: [{ signalType: "email_opened", occurredAt: daysAgo(2) }],
    contacts,
    buyerTitles: [],
    now: NOW,
  });
  assert.equal(rec.timing.label, "Monitor");
  assert.match(rec.action, /Hold outreach/);
});

test("stale evidence delays the timing even at high intent", () => {
  const rec = recommendNextAction({
    band: "high",
    signals: [{ signalType: "funding_round", occurredAt: daysAgo(40) }],
    contacts,
    buyerTitles: ["CTO"],
    now: NOW,
  });
  assert.notEqual(rec.timing.label, "Today");
});

test("nothing in the recommendation sends or schedules anything", () => {
  const rec = recommendNextAction({
    band: "high",
    signals: [{ signalType: "funding_round", occurredAt: daysAgo(1) }],
    contacts,
    buyerTitles: ["CTO"],
    now: NOW,
  });
  const text = JSON.stringify(rec).toLowerCase();
  assert.doesNotMatch(text, /auto-?send|automatically send|will be sent/);
});

test("a page view sets the timing but is never quoted back at the buyer", () => {
  const rec = recommendNextAction({
    band: "high",
    signals: [{ signalType: "pricing_page_viewed", occurredAt: daysAgo(1) }],
    contacts,
    buyerTitles: ["CTO"],
    now: NOW,
  });
  assert.match(rec.action, /when to reach out/);
  assert.doesNotMatch(rec.action, /open with/);
});
