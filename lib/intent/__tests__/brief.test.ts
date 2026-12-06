import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { briefStage, checkBuyer, isDraftOutdated } from "@/lib/intent/brief";
import { localIntentBrief } from "@/lib/intent/ai";

const NOW = new Date("2026-11-26T12:00:00Z");
const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000);

const checks = (contact: { name: string; email?: string | null } | null) =>
  checkBuyer({
    evidence: [{ basis: "observed", occurredAt: ago(3) }],
    contact,
    fit: "Strong",
    now: NOW,
  });
const complete = checks({ name: "Elin", email: "elin@x.example" });

const stage = (over: Partial<Parameters<typeof briefStage>[0]> = {}) =>
  briefStage({ band: "high", judgment: null, checks: complete, draft: null, newestDetectedAt: ago(3), ...over });

const draft = (status: string, daysAgo = 1, insufficientEvidence = false) => ({
  status,
  insufficientEvidence,
  updatedAt: ago(daysAgo),
});

test("a missing contact or email stays open and blocks, and is never filled in", () => {
  for (const contact of [null, { name: "Elin", email: null }, { name: "Elin", email: "  " }]) {
    assert.ok(checks(contact).some((c) => c.blocking && !c.passed));
    assert.equal(stage({ checks: checks(contact) }), "needs_you");
  }
});

test("old, estimated or unknown evidence is reported open", () => {
  const open = checkBuyer({
    evidence: [{ basis: "inferred", occurredAt: ago(40) }],
    contact: null,
    fit: "Unknown",
    now: NOW,
  }).filter((c) => !c.passed);
  assert.deepEqual(open.map((c) => c.key), ["recent", "sourced", "contact", "email", "fit"]);
});

test("a complete brief is queued, then ready once drafted", () => {
  assert.equal(stage(), "queued");
  assert.equal(stage({ draft: draft("DRAFT") }), "ready");
  assert.equal(stage({ draft: draft("DRAFT", 1, true) }), "needs_you");
});

test("low intent and 'not relevant' are never drafted", () => {
  assert.equal(stage({ band: "low" }), "watching");
  assert.equal(stage({ judgment: "not_relevant" }), "watching");
});

test("a decision holds until new evidence arrives after it", () => {
  for (const status of ["REJECTED", "SENT"]) {
    assert.equal(stage({ draft: draft(status, 1), newestDetectedAt: ago(3) }), "decided");
    assert.equal(stage({ draft: draft(status, 5), newestDetectedAt: ago(3) }), "queued");
  }
});

test("automatic preparation has no way to send", () => {
  const source = readFileSync(path.join(process.cwd(), "lib/intent/autopilot.ts"), "utf8");
  for (const banned of ["sendEmail", "approveAndSendDraft", "sendViaGmail", "@/lib/email"]) {
    assert.ok(!source.includes(banned), `autopilot references ${banned}`);
  }
});

test("the template draft never quotes browsing behaviour back at the buyer", () => {
  const evidence = (signalType: string, title: string) => ({
    signalType,
    title,
    evidence: `internal note about ${title}`,
    occurredAt: ago(2).toISOString(),
    confidence: "medium",
    isMockData: true,
  });
  const build = (items: ReturnType<typeof evidence>[]) =>
    localIntentBrief(
      { name: "Lumen Ridge" } as never,
      { name: "Marcus Webb" } as never,
      { name: "Nordform", description: "We design product sites" } as never,
      items,
      null
    );

  const watching = build([evidence("pricing_page_viewed", "Pricing page viewed twice")]);
  assert.doesNotMatch(`${watching.subject}\n${watching.body}`, /pricing page|viewed|internal note/i);

  const mixed = build([
    evidence("pricing_page_viewed", "Pricing page viewed twice"),
    evidence("funding_round", "Series A announced"),
  ]);
  assert.match(mixed.body, /Series A announced/);
  assert.doesNotMatch(mixed.body, /Pricing page|internal note/);
  assert.match(mixed.body, /^Hi Marcus,/);
});

test("a waiting draft is flagged only when evidence arrived after it", () => {
  assert.ok(isDraftOutdated(draft("DRAFT", 5), ago(1)));
  assert.ok(!isDraftOutdated(draft("DRAFT", 1), ago(5)));
  assert.ok(!isDraftOutdated(draft("SENT", 5), ago(1)));
  assert.ok(!isDraftOutdated(null, ago(1)));
});
