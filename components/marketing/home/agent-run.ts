import { computeIntentScore } from "@/lib/intent/scoring";
import { SIGNAL_LABELS } from "@/lib/intent/config";
import { SAMPLE_BUYERS } from "@/lib/intent/sample-buyers";
import { localIntentBrief } from "@/lib/intent/ai";
import {
  BAND_LABEL,
  classifyEvidence,
  intentBand,
  readinessIndicator,
  recencyLabel,
  recommendNextAction,
  timelineIndicator,
} from "@/lib/intent/presentation";

/**
 * Everything the public replay shows, computed on the invented sample
 * companies by the same functions the app runs: scoring, fact/estimate
 * classification, readiness, contact choice and the template draft. No number
 * or sentence about a buyer is typed in here, so the site cannot show analysis
 * the product does not do.
 */

const DAY = 86_400_000;

const SAMPLE_BUYER_TITLES = ["CTO", "VP Engineering", "Head of Engineering", "Founder", "CEO", "VP of Growth"];

/** The invented seller the sample draft is written for. */
const SAMPLE_SELLER = {
  name: "Sample Studio",
  description: "We design and build product websites for software teams",
  senderName: "Alex",
};

function analyse(b: (typeof SAMPLE_BUYERS)[number], now: Date) {
  const signals = b.signals
    .map((s) => ({
      ...s,
      occurredAt: new Date(now.getTime() - s.daysAgo * DAY),
      confidence: s.confidence ?? ("medium" as const),
    }))
    .sort((a, c) => a.daysAgo - c.daysAgo);
  const result = computeIntentScore(
    signals.map((s) => ({
      id: s.title,
      signalType: s.type,
      occurredAt: s.occurredAt,
      confidence: s.confidence,
    })),
    0,
    now
  );
  const dated = signals.map((s) => ({ signalType: s.type, occurredAt: s.occurredAt }));
  const evidence = signals.map((s) => {
    const cls = classifyEvidence({ signalType: s.type, sourceKind: "mock", sourceUrl: s.url });
    return {
      type: s.type,
      label: SIGNAL_LABELS[s.type],
      title: s.title,
      detail: s.evidence,
      when: recencyLabel(s.occurredAt, now),
      date: s.occurredAt.toISOString().slice(0, 10),
      occurredAt: s.occurredAt,
      confidence: s.confidence,
      basis: cls.basis,
      url: s.url,
    };
  });
  return {
    source: b,
    signals,
    evidence,
    dated,
    score: result.score,
    confidence: result.confidence,
    band: intentBand(result.score),
    components: result.components,
  };
}

function strongestReason(a: ReturnType<typeof analyse>): string {
  const line = [...a.components].sort((x, y) => y.points - x.points)[0];
  const e = a.evidence.find((x) => x.title === line?.signalId);
  return e ? `${e.label}, ${e.when} — ${e.detail}` : "";
}

/** The sample companies, highest score first. */
export function rankedSampleBuyers(now: Date = new Date()) {
  return SAMPLE_BUYERS.map((b) => {
    const a = analyse(b, now);
    return { ...b, signals: a.signals, score: a.score, confidence: a.confidence, band: a.band };
  }).sort((a, b) => b.score - a.score);
}

export function sampleRun(now: Date = new Date()) {
  const analysed = SAMPLE_BUYERS.map((b) => analyse(b, now));
  const order = [...analysed].sort((a, b) => b.score - a.score);

  // Listed in the order they were read; `rank` is where each one ends up.
  const companies = analysed.map((a) => {
    const facts = a.evidence.filter((e) => e.basis === "observed").length;
    const readiness = readinessIndicator(a.dated, now);
    return {
      name: a.source.name,
      meta: `${a.source.industry} · ${a.source.region}`,
      signals: a.evidence.length,
      facts,
      estimates: a.evidence.length - facts,
      readiness: { label: readiness.label, supported: readiness.supported },
      score: a.score,
      confidence: a.confidence,
      band: BAND_LABEL[a.band],
      rank: order.indexOf(a),
    };
  });

  const top = order[0];
  const next = recommendNextAction({
    band: top.band,
    signals: top.dated,
    contacts: top.source.contacts.map((c, i) => ({ id: String(i), ...c })),
    buyerTitles: SAMPLE_BUYER_TITLES,
    now,
  });
  const draft = localIntentBrief(
    { name: top.source.name } as never,
    next.contact as never,
    SAMPLE_SELLER as never,
    top.evidence.map((e) => ({
      signalType: e.type,
      title: e.title,
      evidence: e.detail,
      occurredAt: e.occurredAt.toISOString(),
      confidence: e.confidence,
      isMockData: true,
    })),
    null
  );

  return {
    companies,
    totals: {
      companies: companies.length,
      signals: companies.reduce((n, c) => n + c.signals, 0),
      facts: companies.reduce((n, c) => n + c.facts, 0),
      estimates: companies.reduce((n, c) => n + c.estimates, 0),
      withReadiness: companies.filter((c) => c.readiness.supported).length,
    },
    top: {
      name: top.source.name,
      meta: `${top.source.industry} · ${top.source.companySize} employees · ${top.source.region}`,
      score: top.score,
      band: BAND_LABEL[top.band],
      confidence: top.confidence,
      evidence: top.evidence.slice(0, 3).map(({ label, title, detail, when, date, confidence, basis, url }) => ({
        // A sample row has no outside source, and says so.
        source: url ? `Sample link ${new URL(url).host}` : "Sample record",
        label,
        title,
        detail,
        when,
        date,
        confidence,
        basis,
      })),
      readiness: readinessIndicator(top.dated, now).label,
      timeline: timelineIndicator(top.dated, now).label,
      contact: next.contact ? `${next.contact.name}, ${next.contact.position}` : "None on record",
      contactReason: next.contactReason,
      timing: next.timing.label,
      timingDetail: next.timing.detail,
      action: next.action,
      angle: draft.recommendedAngle,
      // Worded as the app words it: the evidence behind the biggest score line.
      whyNow: strongestReason(top),
      subject: draft.subject,
      draftLines: draft.body.split("\n").filter((l) => l.trim()),
    },
  };
}

export type SampleRun = ReturnType<typeof sampleRun>;
