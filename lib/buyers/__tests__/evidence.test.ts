import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeUrl, quoteMatches, verifyClaim, type RunEvidence } from "@/lib/buyers/evidence";

const NOW = new Date("2026-12-06T12:00:00.000Z");
const URL_A = "https://www.example.com/news/acme-hires-cmo?utm_source=x#top";

function run(cited: string[] = []): RunEvidence {
  const key = normalizeUrl(URL_A)!;
  return {
    seenSources: new Map([[key, { title: "Acme hires CMO", pageAge: "December 1, 2026" }]]),
    citations: new Map([[key, cited]]),
  };
}

const QUOTE = "Acme today announced that Jane Doe has joined as Chief Marketing Officer";

test("normalizeUrl strips www, hash, tracking params and trailing slash", () => {
  assert.equal(
    normalizeUrl("https://WWW.Example.com/a/b/?utm_campaign=1&id=2#x"),
    "example.com/a/b?id=2"
  );
  assert.equal(normalizeUrl("javascript:alert(1)"), null);
  assert.equal(normalizeUrl("not a url"), null);
});

test("a claim whose source was returned by search, with a quote and date, is verified", () => {
  const v = verifyClaim(
    {
      signalType: "marketing_leader_change",
      title: "New CMO at Acme",
      sourceUrl: "https://example.com/news/acme-hires-cmo",
      citedText: QUOTE,
      occurredAt: "2026-12-01",
    },
    run([QUOTE + " to lead brand and demand generation..."]),
    NOW
  );
  assert.equal(v.accepted, true);
  if (!v.accepted) return;
  assert.equal(v.kind, "verified");
  assert.equal(v.confidence, "high");
});

test("verified without a matching API citation is medium confidence, not high", () => {
  const v = verifyClaim(
    {
      signalType: "marketing_leader_change",
      title: "New CMO at Acme",
      sourceUrl: URL_A,
      citedText: QUOTE,
      occurredAt: "2026-12-01",
    },
    run([]),
    NOW
  );
  assert.ok(v.accepted && v.kind === "verified" && v.confidence === "medium");
});

test("a source the run never saw is downgraded to inferred, never verified", () => {
  const v = verifyClaim(
    {
      signalType: "funding_round",
      title: "Acme raised a Series A",
      sourceUrl: "https://made-up.example.org/acme-series-a",
      citedText: QUOTE,
      occurredAt: "2026-11-20",
    },
    run(),
    NOW
  );
  assert.ok(v.accepted);
  if (!v.accepted) return;
  assert.equal(v.kind, "inferred");
  assert.equal(v.confidence, "low");
  assert.match(v.reasons.join(" "), /not returned by any search/);
});

test("no source, no quote, or no date each prevent verification", () => {
  const base = {
    signalType: "marketing_hire",
    title: "Hiring a growth marketer",
    sourceUrl: URL_A,
    citedText: QUOTE,
    occurredAt: "2026-12-01",
  };
  for (const patch of [{ sourceUrl: null }, { citedText: "short" }, { occurredAt: null }]) {
    const v = verifyClaim({ ...base, ...patch }, run(), NOW);
    assert.ok(v.accepted && v.kind === "inferred", JSON.stringify(patch));
  }
});

test("future dates and unknown signal types are rejected outright", () => {
  const future = verifyClaim(
    { signalType: "funding_round", title: "x", sourceUrl: URL_A, citedText: QUOTE, occurredAt: "2027-03-01" },
    run(),
    NOW
  );
  assert.equal(future.accepted, false);
  const unknown = verifyClaim(
    { signalType: "vibes_good", title: "x", sourceUrl: URL_A, citedText: QUOTE, occurredAt: "2026-12-01" },
    run(),
    NOW
  );
  assert.equal(unknown.accepted, false);
});

test("quoteMatches tolerates truncation and quote styling", () => {
  assert.ok(quoteMatches(`"${QUOTE}"`, QUOTE.slice(0, 60) + "..."));
  assert.ok(!quoteMatches(QUOTE, "Completely different passage about quarterly revenue numbers"));
});
