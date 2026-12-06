import Link from "next/link";
import { Send } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { AutoRefresh } from "@/components/intent/auto-refresh";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { NextActionPanel } from "@/components/intent/next-action-panel";
import { BandBadge, SampleTag } from "@/components/intent/intent-ui";
import { requireSession } from "@/lib/auth";
import { getRankedBuyers } from "@/lib/intent/buyers";
import { STAGE_LABEL, type BriefStage } from "@/lib/intent/brief";
import { DRAFTS_PER_RUN } from "@/lib/intent/limits";
import { PrepareButton } from "@/components/intent/prepare-button";

export const metadata = { title: "Recommendations" };

const GROUPS: BriefStage[] = ["ready", "needs_you", "queued", "decided", "watching"];

/** How many cards one group shows before pointing at the full list. */
const PER_GROUP = 8;

/**
 * Recommendations — Buyer Intent turned into a short list of things to do.
 *
 * The approval queue: Selryn prepares each buyer worth acting on (medium or
 * high), and this screen is where a person decides. Each carries the same
 * recommendation the profile shows, because both read `getRankedBuyers`.
 * Nothing is sent from here without an explicit approval on a draft.
 */
export default async function RecommendationsPage() {
  const session = await requireSession();
  const { buyers } = await getRankedBuyers(session.orgId);
  // Grouped by what the person has to do; rank order is kept inside a group.
  const worthIt = buyers.filter((b) => b.band !== "low");
  const groups = GROUPS.map((stage) => ({
    stage,
    items: worthIt.filter((b) => b.stage === stage),
  })).filter((g) => g.items.length > 0);
  const actionable = groups.flatMap((g) => g.items);
  const queued = worthIt.filter((b) => b.stage === "queued").length;

  return (
    <>
      <AutoRefresh />
      <PageHeader
        title="Recommendations"
        description="Selryn scores, checks and drafts after every import and once a day. You make every final call — it never sends anything on its own."
      >
        {queued > 0 && <PrepareButton count={Math.min(queued, DRAFTS_PER_RUN)} />}
      </PageHeader>

      {actionable.length === 0 ? (
        <EmptyState
          icon={Send}
          title="Nothing to act on yet"
          description={
            buyers.length === 0
              ? "Actions come from scored buyers. Add signals in Discovery first."
              : "No buyer has reached medium intent. Holding off is the right call until new evidence arrives."
          }
        >
          <Button asChild>
            <Link href={buyers.length === 0 ? "/discovery" : "/dashboard/buyers"}>
              {buyers.length === 0 ? "Go to Discovery" : "See all buyers"}
            </Link>
          </Button>
        </EmptyState>
      ) : (
        <div className="space-y-8">
          {groups.map((g) => (
            <section key={g.stage}>
              <h2 className="mb-3 text-sm font-semibold">
                {g.stage === "watching" ? "Set aside" : STAGE_LABEL[g.stage]}{" "}
                <span className="font-normal tabular-nums text-muted-foreground">{g.items.length}</span>
              </h2>
              <ol className="grid gap-4">
                {g.items.slice(0, PER_GROUP).map((b) => (
                  <li key={b.id} className="rounded-2xl border border-border/70 bg-card p-5 sm:p-6">
                    <div className="mb-4 flex flex-wrap items-center gap-2">
                      <span className="text-xs tabular-nums text-muted-foreground">
                        #{b.rank}
                      </span>
                      <Link
                        href={`/dashboard/buyers?buyer=${b.id}#profile`}
                        className="font-medium underline-offset-2 hover:underline"
                      >
                        {b.name}
                      </Link>
                      <BandBadge band={b.band} />
                      <span className="text-xs tabular-nums text-muted-foreground">{b.score}/100</span>
                      {b.isSample && <SampleTag />}
                    </div>
                    {b.whyNow[0] && (
                      <p className="mb-4 text-sm text-muted-foreground">
                        <span className="font-medium text-foreground">Why now: </span>
                        {b.whyNow[0]}
                      </p>
                    )}
                    <NextActionPanel buyer={b} />
                  </li>
                ))}
              </ol>
              {g.items.length > PER_GROUP && (
                <p className="mt-3 text-sm text-muted-foreground">
                  {g.items.length - PER_GROUP} more in{" "}
                  <Link href="/dashboard/buyers" className="underline underline-offset-2">Buyers</Link>.
                </p>
              )}
            </section>
          ))}
        </div>
      )}
    </>
  );
}
