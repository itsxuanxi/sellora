import Link from "next/link";
import { Radar } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { AutoRefresh } from "@/components/intent/auto-refresh";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { BuyerList } from "@/components/intent/buyer-list";
import { BuyerProfile } from "@/components/intent/buyer-profile";
import { requireSession } from "@/lib/auth";
import { getRankedBuyers } from "@/lib/intent/buyers";
import { getTrackRecord } from "@/lib/intent/track-record-data";
import { TrackRecordPanel } from "@/components/intent/track-record-panel";
import { type IntentBand } from "@/lib/intent/presentation";
import { cn } from "@/lib/utils";

export const metadata = { title: "Buyers" };

const FILTERS: { key: IntentBand | "all"; label: string }[] = [
  { key: "all", label: "All" },
  { key: "high", label: "High" },
  { key: "medium", label: "Medium" },
  { key: "low", label: "Low" },
];

/**
 * Buyers — every scored company, ranked.
 *
 * Left: every scored company, ranked. Right: the one you have selected, with
 * the evidence behind its score before anything else. The ranking is a sort
 * over facts printed on the row (see `compareBuyers`) — no hidden weight, and
 * deal size plays no part.
 */
export default async function BuyersPage({
  searchParams,
}: {
  searchParams: Promise<{ buyer?: string; band?: string }>;
}) {
  const [session, params] = await Promise.all([requireSession(), searchParams]);
  const [{ buyers, icpConfigured }, trackRecord] = await Promise.all([
    getRankedBuyers(session.orgId),
    getTrackRecord(session.orgId),
  ]);

  const band = (["high", "medium", "low"] as const).find((b) => b === params.band);
  const visible = band ? buyers.filter((b) => b.band === band) : buyers;
  const counts = {
    high: buyers.filter((b) => b.band === "high").length,
    medium: buyers.filter((b) => b.band === "medium").length,
    low: buyers.filter((b) => b.band === "low").length,
  };
  const selected = visible.find((b) => b.id === params.buyer) ?? visible[0];
  const hasSample = buyers.some((b) => b.isSample);

  const hrefFor = (id: string) => {
    const q = new URLSearchParams();
    if (band) q.set("band", band);
    q.set("buyer", id);
    return `/dashboard/buyers?${q.toString()}#profile`;
  };

  return (
    <>
      <AutoRefresh />
      <PageHeader
        title="Buyers"
        description="Who to contact first, ranked — with the proof, how recent it is, and how sure we are."
      >
        <Button asChild variant="outline">
          <Link href="/discovery">Add buyers and signals</Link>
        </Button>
      </PageHeader>

      {hasSample && (
        <div
          role="note"
          className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100"
        >
          <span className="font-medium">Sample data.</span> These companies and signals are
          illustrative. They are not live detections, and nothing here is sent anywhere.
        </div>
      )}

      {buyers.length === 0 ? (
        <EmptyState
          icon={Radar}
          title="No scored buyers yet"
          description="Selryn only ranks companies it has dated evidence for. Import signals from a CSV or connect your CRM, and scored buyers will appear here."
        >
          <Button asChild>
            <Link href="/discovery">Go to Discovery</Link>
          </Button>
        </EmptyState>
      ) : (
        <>
          <TrackRecordPanel record={trackRecord} />

          <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2">
            <nav aria-label="Filter by intent" className="flex gap-1.5">
              {FILTERS.map((f) => {
                const active = (band ?? "all") === f.key;
                const n = f.key === "all" ? buyers.length : counts[f.key];
                return (
                  <Link
                    key={f.key}
                    href={f.key === "all" ? "/dashboard/buyers" : `/dashboard/buyers?band=${f.key}`}
                    aria-current={active ? "true" : undefined}
                    className={cn(
                      "rounded-full border px-3 py-1 text-sm transition-colors",
                      active
                        ? "border-foreground bg-foreground text-background"
                        : "border-border/70 text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {f.label} <span className="tabular-nums opacity-70">{n}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          {!icpConfigured && (
            <p className="mb-5 text-sm text-muted-foreground">
              Your ideal customer has no industries, locations or sizes yet, so fit shows as “Unknown”.{" "}
              <Link href="/icp" className="underline underline-offset-2">
                Set it up
              </Link>
              .
            </p>
          )}

          {visible.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              No {band}-intent buyers right now.
            </p>
          ) : (
            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
              <BuyerList buyers={visible} selectedId={selected.id} hrefFor={hrefFor} />
              <BuyerProfile buyer={selected} />
            </div>
          )}
        </>
      )}
    </>
  );
}
