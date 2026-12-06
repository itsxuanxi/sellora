import Link from "next/link";
import { formatDistanceToNow } from "date-fns";
import { ArrowRight, ExternalLink, Radar, Target } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { ConfidenceNote } from "@/components/revenue/score";
import {
  BuyerScoreBadge,
  EvidenceBadge,
  NextActionPill,
  SectionLabel,
  StatTile,
  hostOf,
} from "@/components/buyers/primitives";
import { CandidateReview, DiscoverButton, RescoreButton } from "@/components/buyers/controls";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatMicros } from "@/lib/buyers/budget";
import { getBuyersDashboard } from "@/lib/buyers/queries";
import { anthropicKeyFor } from "@/lib/buyers/service";

export const metadata = { title: "AI Buyer Agent" };
// Agent runs are started from this page's server actions and can take a few minutes.
export const maxDuration = 300;

const RUN_KIND: Record<string, string> = {
  discover: "Discovery",
  research: "Research",
  monitor: "Monitoring",
  recover: "Recovery check",
  draft: "Draft",
};
const RUN_STATUS: Record<string, string> = {
  RUNNING: "Running",
  DONE: "Done",
  FAILED: "Failed",
  STOPPED_BUDGET: "Stopped · budget",
  STOPPED_LIMIT: "Stopped · step limit",
  SKIPPED: "Skipped",
};

/**
 * Buyers — the product's home.
 *
 * One question: who should I contact next, and why now? The list is ranked by
 * the explainable buyer score; every row carries its next action and the
 * evidence behind it, labelled by how we know it. Discovery finds arrive as
 * candidates to review, never as contacts. Performance counts only what was
 * recorded — an empty workspace honestly shows zeros.
 */
export default async function BuyersPage() {
  const session = await requireSession();
  const [data, key, icp] = await Promise.all([
    getBuyersDashboard(session.orgId),
    anthropicKeyFor(session.orgId),
    db.icpProfile.findUnique({ where: { orgId: session.orgId }, select: { completed: true, industries: true } }),
  ]);

  const disabledReason = session.org.isSample
    ? "The agent does not run in the demo workspace."
    : !key
      ? "Add a Claude API key in Settings first."
      : !data.budget.decision.ok
        ? data.budget.decision.message
        : null;

  const header = (
    <PageHeader
      title="AI Buyer Agent"
      description="New buyers the agent found on the web, with the source behind every claim — ranked by an explainable score, re-checked as new signals arrive."
    >
      <RescoreButton />
      <DiscoverButton disabledReason={disabledReason} />
    </PageHeader>
  );

  const hasIcp = Boolean(icp?.completed || icp?.industries);

  if (data.totalBuyers === 0 && data.runs.length === 0) {
    return (
      <>
        {header}
        <EmptyState
          icon={Radar}
          selly="mug"
          title={hasIcp ? "Let the agent find your first buyers" : "Start by describing who you sell to"}
          description={
            hasIcp
              ? "Selryn searches the web for companies that match your ICP and show a recent buying signal — a new marketing leader, funding, a relaunch, a public agency search — and shows you the source for every claim. Nothing is contacted without you."
              : "The agent researches against your Ideal Customer Profile. Two minutes on the ICP makes every result sharper."
          }
        >
          {hasIcp ? (
            <DiscoverButton disabledReason={disabledReason} />
          ) : (
            <Button asChild>
              <Link href="/icp">Define your ICP</Link>
            </Button>
          )}
          <Button asChild variant="outline">
            <Link href="/accounts">Add buyers you already know</Link>
          </Button>
        </EmptyState>
        {disabledReason && <p className="mt-4 text-center text-[12px] text-muted-foreground">{disabledReason}</p>}
      </>
    );
  }

  const p = data.performance;
  const budgetUsed = formatMicros(data.budget.spentMicros);
  const budgetTotal = `$${(data.budget.budgetCents / 100).toFixed(0)}`;

  return (
    <>
      {header}

      {disabledReason && !session.org.isSample && (
        <div className="mb-6 rounded-xl border border-amber-300/60 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          {disabledReason}{" "}
          <Link href="/settings?tab=api-keys" className="font-medium underline underline-offset-2">
            Agent settings
          </Link>
        </div>
      )}
      {session.org.isSample && (
        <div className="mb-6 rounded-xl border border-violet-300/60 bg-violet-50 px-4 py-3 text-sm text-violet-900 dark:bg-violet-950/40 dark:text-violet-200">
          Demo workspace: every buyer and signal here is sample data, and the agent does not run.
        </div>
      )}

      <section aria-label="This month" className="mb-8 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatTile label="Buyers found" value={p.discoveredThisMonth} note="this month" />
        <StatTile label="Verified signals" value={p.verifiedThisMonth} note="this month, cited sources" />
        <StatTile
          label="Accepted"
          value={p.acceptanceRate === null ? "—" : `${p.acceptanceRate}%`}
          note={`${p.accepted} accepted · ${p.dismissed} dismissed`}
        />
        <StatTile label="Messages sent" value={p.sentThisMonth} note="this month, after approval" />
        <StatTile label="Meetings" value={p.meetingsThisMonth} note="marked by you this month" />
        <StatTile label="AI spend" value={budgetUsed} note={`of ${budgetTotal} monthly budget`} />
      </section>

      <div className="grid gap-8 lg:grid-cols-3">
        <div className="space-y-8 lg:col-span-2">
          <section aria-label="Today's priorities">
            <SectionLabel>Today&rsquo;s priorities</SectionLabel>
            {data.priority.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border/70 bg-muted/20 p-6 text-sm text-muted-foreground">
                No scored buyers yet. Accept a candidate, add buyers you know, or run research on one to see it ranked here.
              </div>
            ) : (
              <div className="space-y-3">
                {data.priority.map((b) => (
                  <Link
                    key={b.id}
                    href={`/buyers/${b.id}`}
                    className="group block rounded-2xl border border-border/70 bg-card px-5 py-4 transition-all hover:border-primary/30 hover:shadow-md hover:shadow-primary/5"
                  >
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                      <BuyerScoreBadge score={b.buyerScore} />
                      <span className="font-medium group-hover:text-primary">{b.name}</span>
                      {b.industry && <span className="text-xs text-muted-foreground">{b.industry}</span>}
                      <span className="ml-auto flex items-center gap-2.5">
                        <ConfidenceNote confidence={b.buyerScoreConfidence} />
                        <NextActionPill action={b.nextAction} />
                      </span>
                    </div>
                    {b.buyerWhyNow && (
                      <p className="mt-2 text-sm">{b.buyerWhyNow.split("\n")[0]}</p>
                    )}
                    {b.nextActionReason && (
                      <p className="mt-1 text-[13px] text-muted-foreground">{b.nextActionReason}</p>
                    )}
                    {b.buyingSignals.length > 0 && (
                      <ul className="mt-3 space-y-1 border-t border-border/50 pt-3">
                        {b.buyingSignals.map((s) => (
                          <li key={s.id} className="flex flex-wrap items-center gap-x-3 text-[12px] text-muted-foreground">
                            <EvidenceBadge kind={b.isSample ? "demo" : s.evidenceKind} />
                            <span className="text-foreground/80">{s.title}</span>
                            <span>{formatDistanceToNow(s.occurredAt, { addSuffix: true })}</span>
                            {hostOf(s.sourceUrl) && <span>· {hostOf(s.sourceUrl)}</span>}
                          </li>
                        ))}
                      </ul>
                    )}
                  </Link>
                ))}
              </div>
            )}
          </section>

          <section aria-label="Latest signals">
            <SectionLabel>Latest buying signals</SectionLabel>
            {data.signals.length === 0 ? (
              <p className="text-sm text-muted-foreground">No signals recorded yet.</p>
            ) : (
              <div className="divide-y divide-border/60 rounded-2xl border border-border/70 bg-card">
                {data.signals.map((s) => (
                  <div key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-sm">
                    <EvidenceBadge kind={s.evidenceKind} className="w-20" />
                    <Link href={`/buyers/${s.account.id}`} className="font-medium hover:text-primary hover:underline">
                      {s.account.name}
                    </Link>
                    <span className="min-w-0 flex-1 truncate text-muted-foreground">{s.title}</span>
                    <span className="text-[12px] text-muted-foreground" title={`Happened ${s.occurredAt.toISOString().slice(0, 10)} · recorded ${s.detectedAt.toISOString().slice(0, 16).replace("T", " ")} UTC`}>
                      {s.occurredAt.toISOString().slice(0, 10)}
                    </span>
                    {s.sourceUrl && (
                      <a href={s.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-[12px] text-primary hover:underline">
                        {hostOf(s.sourceUrl)} <ExternalLink className="size-3" />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <div className="space-y-8">
          <section aria-label="New buyers to review">
            <SectionLabel>New buyers to review</SectionLabel>
            {data.candidates.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing waiting. Run discovery to find more.</p>
            ) : (
              <div className="space-y-2.5">
                {data.candidates.map((c) => (
                  <div key={c.id} className="rounded-xl border border-border/70 bg-card px-4 py-3">
                    <div className="flex items-center gap-2">
                      <BuyerScoreBadge score={c.buyerScore} />
                      <Link href={`/buyers/${c.id}`} className="min-w-0 truncate font-medium hover:text-primary hover:underline">
                        {c.name}
                      </Link>
                    </div>
                    {c.buyingSignals[0] && (
                      <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-[12px] text-muted-foreground">
                        <EvidenceBadge kind={c.buyingSignals[0].evidenceKind} />
                        {c.buyingSignals[0].title}
                      </p>
                    )}
                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-muted-foreground">
                        {c._count.buyingSignals} signal{c._count.buyingSignals === 1 ? "" : "s"}
                        {c.discoveredAt && ` · found ${formatDistanceToNow(c.discoveredAt, { addSuffix: true })}`}
                      </span>
                      <CandidateReview accountId={c.id} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section aria-label="Recovery opportunities">
            <SectionLabel
              action={
                data.recovery.total > 0 && (
                  <Link href="/recovery" className="inline-flex items-center gap-1 text-[12px] text-primary hover:underline">
                    All {data.recovery.total} <ArrowRight className="size-3" />
                  </Link>
                )
              }
            >
              Worth re-engaging
            </SectionLabel>
            {data.recovery.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {data.recovery.considered === 0
                  ? "Import past deals to find dormant buyers worth another conversation."
                  : `None of ${data.recovery.considered} past deals has a specific reason to reconnect right now.`}
              </p>
            ) : (
              <div className="space-y-2.5">
                {data.recovery.items.map((r) => (
                  <Link
                    key={r.opportunityId}
                    href={`/buyers/${r.accountId}`}
                    className="block rounded-xl border border-border/70 bg-card px-4 py-3 transition-colors hover:border-primary/30"
                  >
                    <div className="font-medium">{r.accountName}</div>
                    <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">{r.reason.because}</p>
                  </Link>
                ))}
              </div>
            )}
          </section>

          <section aria-label="Agent activity">
            <SectionLabel
              action={
                <Link href="/agent" className="inline-flex items-center gap-1 text-[12px] text-primary hover:underline">
                  Full log <ArrowRight className="size-3" />
                </Link>
              }
            >
              Agent activity
            </SectionLabel>
            {data.runs.length === 0 ? (
              <p className="text-sm text-muted-foreground">The agent has not run yet.</p>
            ) : (
              <ul className="space-y-2">
                {data.runs.map((r) => (
                  <li key={r.id} className="rounded-xl border border-border/60 bg-card px-4 py-2.5 text-[13px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{RUN_KIND[r.kind] ?? r.kind}</span>
                      <span className="text-[11px] text-muted-foreground">{RUN_STATUS[r.status] ?? r.status}</span>
                    </div>
                    <div className="mt-0.5 text-[12px] text-muted-foreground">
                      {r.trigger === "schedule" ? "Scheduled · " : ""}
                      {formatDistanceToNow(r.startedAt, { addSuffix: true })}
                      {r.kind !== "draft" && ` · ${r.verified} verified, ${r.downgraded} unverified`}
                      {r.buyersFound > 0 && ` · ${r.buyersFound} new buyer${r.buyersFound === 1 ? "" : "s"}`}
                      {` · ${formatMicros(r.costMicros)}`}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {!hasIcp && (
            <section className="rounded-2xl border border-dashed border-border/70 p-5">
              <Target className="size-4 text-primary" />
              <p className="mt-2 text-sm">Fit scores are neutral until you define an ICP.</p>
              <Button asChild size="sm" variant="outline" className="mt-3">
                <Link href="/icp">Define ICP</Link>
              </Button>
            </section>
          )}
        </div>
      </div>

      <p className="mt-10 text-[12px] leading-relaxed text-muted-foreground">
        <EvidenceBadge kind="verified" /> source returned by a web search and quoted ·{" "}
        <EvidenceBadge kind="reported" /> from you, a CSV or a connected system ·{" "}
        <EvidenceBadge kind="inferred" /> the agent&rsquo;s reasoning without a checkable source, scored lower and never
        enough on its own to recommend contact. Performance figures count only actions recorded in Selryn.
      </p>
    </>
  );
}
