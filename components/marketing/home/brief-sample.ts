import { computeIntentScore } from "@/lib/intent/scoring";
import { SIGNAL_LABELS } from "@/lib/intent/config";
import { checkBuyer } from "@/lib/intent/brief";
import {
  BAND_LABEL,
  classifyEvidence,
  icpFit,
  recencyLabel,
  recommendNextAction,
} from "@/lib/intent/presentation";
import { rankedSampleBuyers } from "@/components/marketing/home/intent-preview";

/**
 * The data behind the hero's picture of the automatic part: one sample company going from
 * signals to a brief that waits for a decision. The score, its lines, the
 * checks and the next step all come from the same functions the app runs, so
 * the page cannot show preparation the product does not do.
 */

const SAMPLE_CRITERIA = {
  industries: ["Developer Tools"],
  regions: [] as string[],
  companySizes: ["11-50"],
  buyerTitles: ["CTO", "VP Engineering", "Founder", "CEO"],
};

export function sampleBrief(now: Date = new Date()) {
  const buyer = rankedSampleBuyers(now)[0];
  const signals = [...buyer.signals].sort((a, b) => a.daysAgo - b.daysAgo);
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
  const next = recommendNextAction({
    band: buyer.band,
    signals: signals.map((s) => ({ signalType: s.type, occurredAt: s.occurredAt })),
    contacts: buyer.contacts.map((c, i) => ({ id: String(i), ...c })),
    buyerTitles: SAMPLE_CRITERIA.buyerTitles,
    now,
  });
  const evidence = signals.map((s) => ({
    title: s.title,
    label: SIGNAL_LABELS[s.type],
    when: recencyLabel(s.occurredAt, now),
    occurredAt: s.occurredAt,
    basis: classifyEvidence({ signalType: s.type, sourceKind: "mock", sourceUrl: s.url }).basis,
  }));
  const checks = checkBuyer({
    evidence,
    contact: next.contact,
    fit: icpFit(buyer, SAMPLE_CRITERIA).label,
    now,
  });
  const lines = result.components
    .filter((c) => c.points !== 0)
    .sort((a, b) => b.points - a.points)
    .map((c) => ({ label: c.label, points: c.points }));

  return {
    name: buyer.name,
    meta: `${buyer.industry} · ${buyer.companySize} employees · ${buyer.region}`,
    score: result.score,
    band: BAND_LABEL[buyer.band],
    confidence: result.confidence,
    evidence: evidence.map(({ title, label, when, basis }) => ({ title, label, when, basis })),
    lines,
    checks: checks.map(({ key, label, passed }) => ({ key, label, passed })),
    contact: next.contact ? `${next.contact.name}, ${next.contact.position}` : "None on record",
    timing: next.timing.label,
    action: next.action,
  };
}

export type SampleBrief = ReturnType<typeof sampleBrief>;
