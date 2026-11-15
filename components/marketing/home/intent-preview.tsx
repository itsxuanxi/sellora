import { SAMPLE_BUYERS } from "@/lib/intent/sample-buyers";
import { computeIntentScore } from "@/lib/intent/scoring";
import { SIGNAL_LABELS } from "@/lib/intent/config";
import { PreviewTabs } from "@/components/marketing/home/preview-tabs";
import {
  BAND_LABEL,
  classifyEvidence,
  recommendNextAction,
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
      {basis === "observed" ? "fact" : "estimate"}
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
            <li key={s.title} className="py-3 first:pt-0 last:pb-0 lg:py-4">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-[14.5px] font-medium text-[var(--mkt-ink)] lg:text-[16px]">
                  {SIGNAL_LABELS[s.type]}
                </span>
                <BasisPill basis={cls.basis} />
                <span className="ml-auto text-xs tabular-nums text-[var(--mkt-muted)]">
                  {recencyLabel(s.occurredAt, now)}
                </span>
              </div>
              <p className="mt-1 text-[13px] leading-snug text-[var(--mkt-muted)] lg:text-[14.5px]">
                {s.evidence}
              </p>
            </li>
          );
        })}
    </ul>
  );
}

const SAMPLE_BUYER_TITLES = ["CTO", "VP Engineering", "Head of Engineering", "Founder", "CEO", "VP of Growth"];

function Window({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-[var(--mkt-line)] bg-[var(--mkt-surface)] shadow-[var(--mkt-shadow-panel)]">
      <div className="flex items-center justify-between border-b border-[var(--mkt-line)] bg-[var(--mkt-surface-2)] px-4 py-2.5">
        <span className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-[var(--mkt-muted)]">
          {title}
        </span>
        <span className="rounded bg-[var(--mkt-warn)]/15 px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--mkt-warn-ink)]">
          Sample data
        </span>
      </div>
      <div className="min-h-[420px] p-5 sm:p-7 lg:min-h-[min(620px,64vh)]">{children}</div>
    </div>
  );
}

function Header({ buyer }: { buyer: RankedSampleBuyer }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <p className="text-[19px] font-semibold text-[var(--mkt-ink)] lg:text-[24px]">{buyer.name}</p>
        <p className="mt-0.5 text-xs text-[var(--mkt-muted)]">
          {buyer.industry} · {buyer.companySize} employees · {buyer.region}
        </p>
      </div>
      <div className="text-right">
        <p className="text-4xl font-semibold leading-none tabular-nums text-[var(--mkt-ink)] lg:text-5xl">{buyer.score}</p>
        <p className="mt-1 text-[11px] text-[var(--mkt-muted)]">
          {BAND_LABEL[buyer.band]} · {buyer.confidence} confidence
        </p>
      </div>
    </div>
  );
}

/**
 * The hero's product surface: three views of the real Buyer Intent screen —
 * who to target, why now, what to do — rendered from the same sample companies
 * the demo workspace is seeded with and scored by the same engine. Nothing is
 * typed in by hand, so the homepage cannot drift from what a visitor sees
 * after clicking through, and every window says it is sample data.
 */
export function IntentPreview() {
  const now = new Date();
  const ranked = rankedSampleBuyers(now);
  const top = ranked[0];
  const next = recommendNextAction({
    band: top.band,
    signals: top.signals.map((s) => ({ signalType: s.type, occurredAt: s.occurredAt })),
    contacts: top.contacts.map((c, i) => ({ id: String(i), ...c })),
    buyerTitles: SAMPLE_BUYER_TITLES,
    now,
  });

  const tabs = [
    {
      id: "who",
      label: "Who to target",
      panel: (
        <Window title="Buyer Intent · ranked">
          <ol className="divide-y divide-[var(--mkt-line)]">
            {ranked.slice(0, 5).map((b, i) => (
              <li key={b.name} className={`flex items-center justify-between gap-3 py-3.5 lg:py-[22px] ${i === 0 ? "pt-0" : ""}`}>
                <div className="min-w-0">
                  <p className="truncate text-[15px] font-medium lg:text-[18px] text-[var(--mkt-ink)]">
                    <span className="mr-2 text-xs tabular-nums text-[var(--mkt-muted)]">{i + 1}</span>
                    {b.name}
                  </p>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-[var(--mkt-muted)] lg:text-[13.5px]">
                    <span className={`size-1.5 rounded-full ${BAND_DOT[b.band]}`} aria-hidden />
                    {BAND_LABEL[b.band]} · {b.confidence} confidence · {b.industry}
                  </p>
                </div>
                <span className="text-2xl font-semibold tabular-nums text-[var(--mkt-ink)] lg:text-[34px]">{b.score}</span>
              </li>
            ))}
          </ol>
          <p className="mt-5 border-t border-[var(--mkt-line)] pt-4 text-xs leading-relaxed lg:text-[13px] text-[var(--mkt-muted)]">
            A score ranks companies by dated signals. It is not a probability of purchase.
          </p>
        </Window>
      ),
    },
    {
      id: "why",
      label: "Why now",
      panel: (
        <Window title={`Evidence · ${top.name}`}>
          <Header buyer={top} />
          <p className="mb-2 mt-5 font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--mkt-muted)]">
            The proof — each one dated and sourced
          </p>
          <EvidenceRows buyer={top} now={now} />
        </Window>
      ),
    },
    {
      id: "what",
      label: "What to do",
      panel: (
        <Window title={`Next action · ${top.name}`}>
          <Header buyer={top} />
          <dl className="mt-6 grid gap-5 sm:grid-cols-2">
            <div>
              <dt className="text-xs text-[var(--mkt-muted)]">Contact</dt>
              <dd className="text-[15px] font-medium text-[var(--mkt-ink)] lg:text-[17px]">
                {next.contact ? `${next.contact.name}, ${next.contact.position}` : "None on record"}
              </dd>
              <dd className="mt-0.5 text-xs text-[var(--mkt-muted)]">{next.contactReason}</dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--mkt-muted)]">Timing</dt>
              <dd className="text-[14px] font-medium text-[var(--mkt-ink)]">{next.timing.label}</dd>
              <dd className="mt-0.5 text-xs text-[var(--mkt-muted)]">{next.timing.detail}</dd>
            </div>
          </dl>
          <p className="mt-6 text-[15px] leading-relaxed text-[var(--mkt-ink)] lg:text-[17px]">{next.action}</p>
          <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-[var(--mkt-line)] pt-4">
            <span className="rounded-full bg-[var(--mkt-ink)] px-4 py-1.5 text-[13px] font-medium text-[var(--mkt-page)]">
              Review draft
            </span>
            <span className="text-xs text-[var(--mkt-muted)]">You edit and approve. Nothing sends on its own.</span>
          </div>
        </Window>
      ),
    },
  ];

  return <PreviewTabs tabs={tabs} />;
}
