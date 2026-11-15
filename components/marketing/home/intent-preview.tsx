import { SAMPLE_BUYERS } from "@/lib/intent/sample-buyers";
import { computeIntentScore } from "@/lib/intent/scoring";
import { SIGNAL_LABELS } from "@/lib/intent/config";
import {
  BAND_LABEL,
  classifyEvidence,
  intentBand,
  recencyLabel,
  type IntentBand,
} from "@/lib/intent/presentation";

/**
 * The hero's product surface: the real Buyer Intent screen, rendered from the
 * same sample companies the demo workspace is seeded with and scored by the
 * same engine. Nothing here is typed in by hand, so the homepage cannot drift
 * from what a visitor sees after clicking through — and it is labelled sample
 * data in the window itself, not in a footnote.
 */

const DAY = 86_400_000;

export function rankedSampleBuyers(now: Date = new Date()) {
  return SAMPLE_BUYERS.map((b) => {
    const signals = b.signals.map((s) => ({
      ...s,
      occurredAt: new Date(now.getTime() - s.daysAgo * DAY),
      confidence: s.confidence ?? ("medium" as const),
    }));
    const result = computeIntentScore(
      signals.map((s) => ({
        signalType: s.type,
        occurredAt: s.occurredAt,
        confidence: s.confidence,
      })),
      0,
      now
    );
    return {
      ...b,
      signals,
      score: result.score,
      confidence: result.confidence,
      band: intentBand(result.score),
    };
  }).sort((a, b) => b.score - a.score);
}

export type RankedSampleBuyer = ReturnType<typeof rankedSampleBuyers>[number];

const BAND_DOT: Record<IntentBand, string> = {
  high: "bg-[var(--mkt-success)]",
  medium: "bg-[var(--mkt-warn)]",
  low: "bg-[var(--mkt-muted)]/50",
};

export function BasisPill({ basis }: { basis: "observed" | "inferred" }) {
  return (
    <span
      className={
        basis === "observed"
          ? "rounded border border-[var(--mkt-line)] px-1.5 py-px font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--mkt-ink)]"
          : "rounded border border-dashed border-[var(--mkt-muted)]/60 px-1.5 py-px font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--mkt-muted)]"
      }
    >
      {basis}
    </span>
  );
}

export function EvidenceRows({ buyer, now }: { buyer: RankedSampleBuyer; now: Date }) {
  return (
    <ul className="divide-y divide-[var(--mkt-line)]">
      {[...buyer.signals]
        .sort((a, b) => a.daysAgo - b.daysAgo)
        .map((s) => {
          const cls = classifyEvidence({
            signalType: s.type,
            sourceKind: "mock",
            sourceUrl: s.url,
          });
          return (
            <li key={s.title} className="py-3 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-[13.5px] font-medium text-[var(--mkt-ink)]">
                  {SIGNAL_LABELS[s.type]}
                </span>
                <BasisPill basis={cls.basis} />
                <span className="ml-auto text-xs tabular-nums text-[var(--mkt-muted)]">
                  {recencyLabel(s.occurredAt, now)}
                </span>
              </div>
              <p className="mt-1 text-[13px] leading-snug text-[var(--mkt-muted)]">
                {s.evidence}
              </p>
            </li>
          );
        })}
    </ul>
  );
}

export function IntentPreview() {
  const now = new Date();
  const ranked = rankedSampleBuyers(now).slice(0, 5);
  const top = ranked[0];

  return (
    <div
      className="overflow-hidden rounded-2xl border border-[var(--mkt-line)] bg-[var(--mkt-surface)] shadow-[var(--mkt-shadow-panel)]"
      role="img"
      aria-label={`Sample Buyer Intent screen: ${top.name} ranked first with an intent score of ${top.score}.`}
    >
      <div className="flex items-center justify-between border-b border-[var(--mkt-line)] bg-[var(--mkt-surface-2)] px-4 py-2.5">
        <span className="text-[13px] font-medium text-[var(--mkt-ink)]">Buyer Intent</span>
        <span className="rounded bg-[var(--mkt-warn)]/15 px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--mkt-warn-ink)]">
          Sample data
        </span>
      </div>

      <div className="grid md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <ol className="divide-y divide-[var(--mkt-line)] border-b border-[var(--mkt-line)] md:border-b-0 md:border-r">
          {ranked.map((b, i) => (
            <li
              key={b.name}
              className={`px-4 py-3 ${i === 0 ? "bg-[var(--mkt-brand-wash)]/60" : ""}`}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-[13.5px] font-medium text-[var(--mkt-ink)]">
                    <span className="mr-2 text-xs tabular-nums text-[var(--mkt-muted)]">{i + 1}</span>
                    {b.name}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[var(--mkt-muted)]">
                    <span className={`size-1.5 rounded-full ${BAND_DOT[b.band]}`} aria-hidden />
                    {BAND_LABEL[b.band]} · {b.confidence} confidence
                  </p>
                </div>
                <span className="text-lg font-semibold tabular-nums text-[var(--mkt-ink)]">
                  {b.score}
                </span>
              </div>
            </li>
          ))}
        </ol>

        <div className="p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[15px] font-semibold text-[var(--mkt-ink)]">{top.name}</p>
              <p className="mt-0.5 text-xs text-[var(--mkt-muted)]">
                {top.industry} · {top.companySize} employees · {top.region}
              </p>
            </div>
            <div className="text-right">
              <p className="text-3xl font-semibold leading-none tabular-nums text-[var(--mkt-ink)]">
                {top.score}
              </p>
              <p className="mt-1 text-[11px] text-[var(--mkt-muted)]">intent score</p>
            </div>
          </div>
          <p className="mb-2 mt-5 font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--mkt-muted)]">
            Evidence
          </p>
          <EvidenceRows buyer={top} now={now} />
          <p className="mt-4 border-t border-[var(--mkt-line)] pt-3 text-xs leading-relaxed text-[var(--mkt-muted)]">
            A score ranks companies by dated signals. It is not a probability of purchase.
          </p>
        </div>
      </div>
    </div>
  );
}
