import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Radar } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { AutoRefresh } from "@/components/intent/auto-refresh";
import { WorkspaceReplay } from "@/components/intent/workspace-replay";
import { BandBadge, SampleTag, ScoreMeter, confidenceText } from "@/components/intent/intent-ui";
import { requireSession } from "@/lib/auth";
import { getRankedBuyers } from "@/lib/intent/buyers";
import { overviewSteps } from "@/lib/intent/overview";

export const metadata = { title: "Overview" };

/** How many buyers the overview lists before pointing at the full ranking. */
const TOP = 5;

/**
 * Overview: who to contact first, then the few after them. No charts — each
 * line is something to act on.
 */
export default async function OverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ buyer?: string; band?: string; tour?: string }>;
}) {
  const [session, params] = await Promise.all([requireSession(), searchParams]);
  // Links from before the buyer list moved to its own section.
  if (params.buyer || params.band || params.tour) {
    redirect(`/dashboard/buyers?${new URLSearchParams(params as Record<string, string>)}`);
  }

  const { buyers } = await getRankedBuyers(session.orgId);
  const [first, ...rest] = buyers;
  const ready = buyers.filter((b) => b.stage === "ready").length;
  const needsYou = buyers.filter((b) => b.stage === "needs_you").length;

  return (
    <>
      <AutoRefresh />
      <PageHeader
        title="Overview"
        description="Who to contact first, why now, and what to do next."
      >
        {session.org.isSample && (
          <Button asChild variant="outline">
            <Link href="/dashboard/buyers?tour=start">Take the guided tour</Link>
          </Button>
        )}
      </PageHeader>

      {!first ? (
        <EmptyState
          icon={Radar}
          title="No scored buyers yet"
          description="Selryn ranks companies it has dated evidence for. Import signals, and your priorities appear here."
        >
          <Button asChild>
            <Link href="/discovery">Add buyers and signals</Link>
          </Button>
        </EmptyState>
      ) : (
        <div className="space-y-8">
          {session.org.isSample && <WorkspaceReplay steps={overviewSteps(buyers)} />}

          <section aria-labelledby="first-heading" className="reveal-line rounded-2xl border border-primary/30 bg-card p-5 sm:p-7">
            <h2 id="first-heading" className="text-xs font-medium uppercase tracking-[0.14em] text-primary">
              Contact first
            </h2>
            <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight">
                  {first.name}
                  {first.isSample && <SampleTag />}
                </p>
                <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  Priority #1 <BandBadge band={first.band} /> {confidenceText(first.confidence)}
                </p>
              </div>
              <ScoreMeter score={first.score} band={first.band} size="lg" />
            </div>
            <dl className="mt-5 grid gap-4 text-sm md:grid-cols-2">
              <div className="reveal-line" style={{ animationDelay: "250ms" }}>
                <dt className="text-xs text-muted-foreground">Why now</dt>
                <dd className="mt-1">{first.whyNow[0] ?? "No qualifying signals yet."}</dd>
              </div>
              <div className="reveal-line" style={{ animationDelay: "500ms" }}>
                <dt className="text-xs text-muted-foreground">Recommended next action</dt>
                <dd className="mt-1">{first.next.action}</dd>
              </div>
            </dl>
            <Button asChild className="mt-5">
              <Link href={`/dashboard/buyers?buyer=${first.id}#profile`}>
                See evidence and opening message
                <ArrowRight className="size-4" />
              </Link>
            </Button>
          </section>

          {rest.length > 0 && (
            <section aria-labelledby="next-heading">
              <div className="mb-3 flex items-baseline justify-between gap-3">
                <h2 id="next-heading" className="text-sm font-semibold">Then</h2>
                <Link href="/dashboard/buyers" className="text-sm text-muted-foreground underline-offset-2 hover:underline">
                  All {buyers.length} buyers
                </Link>
              </div>
              <ol className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/70 bg-card">
                {rest.slice(0, TOP - 1).map((b, i) => (
                  <li key={b.id} className="reveal-line" style={{ animationDelay: `${750 + i * 180}ms` }}>
                    <Link
                      href={`/dashboard/buyers?buyer=${b.id}#profile`}
                      className="flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-muted/50 sm:px-5"
                    >
                      <span className="w-6 shrink-0 text-xs tabular-nums text-muted-foreground">#{b.rank}</span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                          {b.name}
                          {b.isSample && <SampleTag />}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                          {confidenceText(b.confidence)} · {b.whyNow[0] ?? "No qualifying signals yet."}
                        </span>
                      </span>
                      <ScoreMeter score={b.score} band={b.band} />
                    </Link>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <p className="text-sm text-muted-foreground">
            {ready} draft{ready === 1 ? "" : "s"} waiting for your decision
            {needsYou > 0 ? `, ${needsYou} buyer${needsYou === 1 ? "" : "s"} missing something only you can add` : ""}.{" "}
            <Link href="/dashboard/recommendations" className="font-medium text-foreground underline underline-offset-2">
              Review recommendations
            </Link>
          </p>
        </div>
      )}
    </>
  );
}
