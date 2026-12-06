import { ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { BuyerView } from "@/lib/intent/buyers";
import { SCORE_DISCLAIMER } from "@/lib/intent/presentation";
import {
  BandBadge,
  BasisTag,
  ConfidenceText,
  FitLabelText,
  SampleTag,
  ScoreMeter,
} from "@/components/intent/intent-ui";
import { NextActionPanel } from "@/components/intent/next-action-panel";
import { cn } from "@/lib/utils";

function Section({
  title,
  children,
  tour,
}: {
  title: string;
  children: React.ReactNode;
  tour?: string;
}) {
  return (
    <section data-tour={tour} className="border-t border-border/70 px-5 py-5 sm:px-6">
      <h3 className="mb-3 text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
        {title}
      </h3>
      {children}
    </section>
  );
}

/**
 * One buyer, in the order a seller asks the questions: how strong, why
 * (evidence, observed vs inferred), is it the right kind of company, where are
 * they in their own process, and then what to do.
 */
export function BuyerProfile({ buyer }: { buyer: BuyerView }) {
  const meta = [buyer.industry, buyer.companySize && `${buyer.companySize} employees`, buyer.region]
    .filter(Boolean)
    .join(" · ");

  return (
    <article id="profile" className="scroll-mt-6 overflow-hidden rounded-2xl border border-border/70 bg-card">
      <header className="px-5 py-5 sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-semibold tracking-tight">{buyer.name}</h2>
              <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-medium text-accent-foreground">
                Priority #{buyer.rank}
              </span>
              {buyer.isSample && <SampleTag />}
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {meta || "Firmographics not recorded"}
              {buyer.domain ? ` · ${buyer.domain}` : ""}
            </p>
          </div>
          <div data-tour="score-summary" className="flex flex-col items-end gap-1.5">
            <ScoreMeter score={buyer.score} band={buyer.band} size="lg" />
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <BandBadge band={buyer.band} />
              <ConfidenceText confidence={buyer.confidence} />
            </div>
          </div>
        </div>
        <p className="mt-4 text-xs leading-relaxed text-muted-foreground">{SCORE_DISCLAIMER}</p>
      </header>

      <Section title="Why now">
        {buyer.whyNow.length === 0 ? (
          <p className="text-sm text-muted-foreground">No qualifying signals yet.</p>
        ) : (
          <ul className="space-y-1.5 text-sm">
            {buyer.whyNow.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        )}
        {buyer.draft?.summary && (
          <p className="mt-3 rounded-lg bg-muted/50 p-3 text-sm leading-relaxed">
            <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              {buyer.draft.aiSource === "openai" ? "AI summary" : "Summary"} — drawn from the signals below
            </span>
            {buyer.draft.summary}
          </p>
        )}
      </Section>

      <Section title={`Evidence (${buyer.evidence.length}) — facts and estimates`} tour="signal-timeline">
        {buyer.evidence.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No recent signals yet. Import some or connect a source in Discovery.
          </p>
        ) : (
          <ul className="divide-y divide-border/60">
            {buyer.evidence.map((e) => (
              <li key={e.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-sm font-medium">{e.label}</span>
                  <BasisTag basis={e.basis} />
                  {e.isSample && <SampleTag />}
                  <span
                    className={cn(
                      "ml-auto text-xs tabular-nums",
                      e.freshness === "ageing" ? "text-muted-foreground" : "text-foreground"
                    )}
                  >
                    <time dateTime={e.occurredAt.toISOString()}>{e.occurredAt.toISOString().slice(0, 10)}</time>
                    {" · "}
                    {e.recency}
                  </span>
                </div>
                {e.detail && <p className="mt-1 text-sm text-muted-foreground">{e.detail}</p>}
                <p className="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                  <span>Source: {e.sourceName ?? "not recorded"}</span>
                  <span>Signal confidence: {e.confidence}</span>
                  {e.sourceUrl && (
                    <a
                      href={e.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 underline-offset-2 hover:underline"
                    >
                      Source <ExternalLink className="size-3" />
                    </a>
                  )}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground/80">{e.basisReason}</p>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {buyer.breakdown.length > 0 && (
        <Section title="How the score adds up">
          <ul className="space-y-1.5 text-sm">
            {buyer.breakdown.map((c, i) => (
              <li key={i} className="flex items-baseline justify-between gap-4">
                <span className="text-muted-foreground">{c.reason}</span>
                <span className="shrink-0 font-medium tabular-nums">
                  {c.points > 0 ? "+" : ""}
                  {c.points}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Fit with your ideal customer">
        <p className="text-sm">
          <FitLabelText label={buyer.fit.label} />
          {buyer.fit.score !== null && (
            <span className="text-muted-foreground"> · {buyer.fit.score}% match</span>
          )}
        </p>
        <dl className="mt-2 grid gap-1 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs text-muted-foreground">Matches</dt>
            <dd>{buyer.fit.matched.join(", ") || "—"}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Not a match</dt>
            <dd>{buyer.fit.missed.join(", ") || "—"}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Unknown</dt>
            <dd>{buyer.fit.unknown.join(", ") || "—"}</dd>
          </div>
        </dl>
      </Section>

      <Section title="Timing and budget — only what the proof shows">
        <div className="grid gap-4 sm:grid-cols-2">
          {[
            { k: "Buying timeline", v: buyer.timeline },
            { k: "Budget / purchase readiness", v: buyer.readiness },
          ].map(({ k, v }) => (
            <div key={k}>
              <p className="text-xs text-muted-foreground">{k}</p>
              <p className={cn("text-sm font-medium", !v.supported && "text-muted-foreground")}>{v.label}</p>
              {v.basis.length > 0 && (
                <p className="mt-0.5 text-xs text-muted-foreground">Based on: {v.basis.join(", ")}</p>
              )}
            </div>
          ))}
        </div>
      </Section>

      <Section title="People">
        {buyer.contacts.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No contacts linked. Selryn does not guess who decides — add or import one.
          </p>
        ) : (
          <ul className="space-y-1 text-sm">
            {buyer.contacts.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-x-2">
                <span className="font-medium">{c.name}</span>
                <span className="text-muted-foreground">{c.position ?? "title not recorded"}</span>
                {buyer.next.contact?.id === c.id && (
                  <Badge variant="secondary" className="font-normal">
                    Suggested contact
                  </Badge>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="What to do next" tour="next-action">
        <NextActionPanel buyer={buyer} />
      </Section>
    </article>
  );
}
