import Link from "next/link";
import { Send } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { NextActionPanel } from "@/components/intent/next-action-panel";
import { BandBadge, SampleTag } from "@/components/intent/intent-ui";
import { requireSession } from "@/lib/auth";
import { getRankedBuyers } from "@/lib/intent/buyers";

export const metadata = { title: "Next Actions" };

/**
 * Next Actions — Buyer Intent turned into a short list of things to do.
 *
 * Only buyers worth acting on appear (medium or high). Each carries the same
 * recommendation the profile shows, because both read `getRankedBuyers`.
 * Nothing is sent from here without an explicit approval on a draft.
 */
export default async function NextActionsPage() {
  const session = await requireSession();
  const { buyers } = await getRankedBuyers(session.orgId);
  const actionable = buyers.filter((b) => b.band !== "low").slice(0, 8);

  return (
    <>
      <PageHeader
        title="Next Actions"
        description="Who to contact next, why it matters now, and a draft you review. Selryn never sends anything on its own."
      />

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
            <Link href={buyers.length === 0 ? "/discovery" : "/dashboard"}>
              {buyers.length === 0 ? "Go to Discovery" : "See all buyers"}
            </Link>
          </Button>
        </EmptyState>
      ) : (
        <ol className="grid gap-4">
          {actionable.map((b, i) => (
            <li key={b.id} className="rounded-2xl border border-border/70 bg-card p-5 sm:p-6">
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <span className="text-xs tabular-nums text-muted-foreground">{i + 1}</span>
                <Link
                  href={`/dashboard?buyer=${b.id}#profile`}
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
                  <span className="font-medium text-foreground">Why it matters: </span>
                  {b.whyNow[0]}
                </p>
              )}
              <NextActionPanel buyer={b} />
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
