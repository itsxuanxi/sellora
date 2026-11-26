import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  INTEGRATION_CATALOG,
  TRUST_POINTS,
} from "@/components/marketing/home/demo-data";
import { sampleBrief } from "@/components/marketing/home/brief-sample";
import { rankedSampleBuyers } from "@/components/marketing/home/intent-preview";
import { classifyEvidence } from "@/lib/intent/presentation";

// The homepage makes claims about the product. These guard the claims, not the
// styling: what is connected, what is sample data, and what a score means.

test("the integration catalog names each connector once", () => {
  const keys = INTEGRATION_CATALOG.map((i) => i.key);
  assert.equal(new Set(keys).size, keys.length, "a connector appears twice");

  const names = INTEGRATION_CATALOG.map((i) => i.name);
  assert.equal(new Set(names).size, names.length, "two rows share a name");
});

test("the catalog records whether code exists, not whether it is switched on", () => {
  // `built` must stay a fact about the repository. The moment someone edits it
  // to mean "configured in production" the page starts lying in whichever
  // direction that deployment happens to differ, which is the drift the
  // server-side resolver exists to prevent.
  const built = new Set(
    INTEGRATION_CATALOG.filter((i) => i.built).map((i) => i.key)
  );
  for (const shipped of [
    "csv",
    "google_signin",
    "outbound_email",
    "hubspot",
    "slack",
    // OAuth, sync, parse and send all exist under lib/integrations/gmail.
    "gmail",
  ]) {
    assert.ok(built.has(shipped as never), `${shipped} has a connector and is not marked built`);
  }
  for (const absent of ["salesforce", "pipedrive", "calendar"]) {
    assert.ok(!built.has(absent as never), `${absent} is marked built with no connector`);
  }
});

test("no live buyer-data feed is claimed that does not exist", () => {
  // Job-board, funding and technographic feeds are not connected. The sources
  // section says so in words; the catalog must not contradict it by listing one.
  const names = INTEGRATION_CATALOG.map((i) => i.name.toLowerCase()).join(" ");
  for (const feed of ["linkedin", "crunchbase", "zoominfo", "apollo", "bombora", "g2", "builtwith"]) {
    assert.ok(!names.includes(feed), `the catalog lists ${feed} but no such feed exists`);
  }
});

test("no marketing copy claims single sign-on", () => {
  // There is no SAML or SSO code anywhere in the repository.
  const copy = [
    ...TRUST_POINTS.map((t) => t.text),
    ...INTEGRATION_CATALOG.map((i) => i.name),
  ]
    .join(" ")
    .toLowerCase();

  for (const banned of ["sso", "saml", "single sign-on"]) {
    assert.ok(!copy.includes(banned), `marketing copy still claims "${banned}"`);
  }
});

test("a trust point is stated once, with a status", () => {
  const texts = TRUST_POINTS.map((t) => t.text);
  assert.equal(new Set(texts).size, texts.length, "a trust point is repeated");
  for (const point of TRUST_POINTS) {
    assert.ok(
      point.status === "available" || point.status === "planned",
      `${point.text} has no honest status`
    );
  }
});

// ── The homepage's product surface ────────────────────────────────────────

const HOME = path.join(process.cwd(), "components/marketing/home");
const read = (f: string) => readFileSync(path.join(HOME, f), "utf8");

test("the hero's product window says it is sample data, inside the window", () => {
  assert.match(read("intent-preview.tsx"), /Sample data/);
});

test("the preview is ranked by the real engine, highest score first", () => {
  const ranked = rankedSampleBuyers(new Date());
  for (let i = 1; i < ranked.length; i++) {
    assert.ok(ranked[i - 1].score >= ranked[i].score, "preview is not sorted by score");
  }
});

test("the sample set shows the whole range, not only wins", () => {
  const bands = new Set(rankedSampleBuyers(new Date()).map((b) => b.band));
  assert.ok(bands.has("high") && bands.has("low"), "sample buyers are all one band");
});

test("the sample set contains an inference, so the distinction is demonstrable", () => {
  const inferred = rankedSampleBuyers(new Date())
    .flatMap((b) => b.signals)
    .some(
      (s) =>
        classifyEvidence({ signalType: s.type, sourceKind: "mock", sourceUrl: s.url }).basis ===
        "inferred"
    );
  assert.ok(inferred, "no sample signal is an inference");
});

test("homepage copy never presents a score as a purchase probability", () => {
  const copy = [
    "hero.tsx",
    "intent-preview.tsx",
    "brief-sample.ts",
    "brief-player.tsx",
    "pipeline.tsx",
    "intent-sections.tsx",
    "pricing.tsx",
  ]
    .map(read)
    .join(" ")
    .toLowerCase();

  for (const banned of [
    "guaranteed",
    "will buy",
    "will close",
    "likelihood to buy",
    "chance of buying",
    "win probability",
    "predicts",
    "protected revenue",
    "revenue recovered",
  ]) {
    assert.ok(!copy.includes(banned), `homepage copy says "${banned}"`);
  }
  // The one place "probability" may appear is the disclaimer that denies it.
  for (const m of copy.matchAll(/probability/g)) {
    const around = copy.slice(Math.max(0, m.index! - 40), m.index! + 20);
    assert.match(around, /(not|never) a probability/, `"probability" appears without a denial: …${around}…`);
  }
});

test("the homepage is positioned on sales prioritization, not on the product it replaced", () => {
  const copy = ["hero.tsx", "intent-sections.tsx", "pricing.tsx"].map(read).join(" ").toLowerCase();
  assert.match(copy, /know who to contact first/);
  assert.match(copy, /why now/);
  assert.match(copy, /what to say first/);
  for (const dropped of ["proposals that went quiet", "small b2b agencies", "went quiet"]) {
    assert.ok(!copy.includes(dropped), `homepage still says "${dropped}"`);
  }
});

test("nothing on the homepage claims the product sends on its own", () => {
  const copy = ["hero.tsx", "brief-player.tsx", "pipeline.tsx", "intent-sections.tsx"].map(read).join(" ").toLowerCase();
  for (const banned of ["auto-send", "autopilot", "sends for you", "automatically send"]) {
    assert.ok(!copy.includes(banned), `homepage says "${banned}"`);
  }
});

test("the hero brief shows the engine's own score, and says it is sample data", () => {
  const now = new Date();
  const brief = sampleBrief(now);
  assert.equal(brief.score, rankedSampleBuyers(now)[0].score);
  assert.ok(brief.checks.length > 0 && brief.evidence.length > 0);
  assert.match(read("brief-player.tsx"), /Sample data/);
});
