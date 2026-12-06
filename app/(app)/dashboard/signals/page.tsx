import Link from "next/link";
import { ExternalLink, Radar } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { AutoRefresh } from "@/components/intent/auto-refresh";
import { BasisTag, SampleTag } from "@/components/intent/intent-ui";
import { requireSession } from "@/lib/auth";
import { getRankedBuyers } from "@/lib/intent/buyers";
import { cn } from "@/lib/utils";

export const metadata = { title: "Intent Signals" };

const FILTERS = [
  { key: "all", label: "All" },
  { key: "observed", label: "Facts" },
  { key: "inferred", label: "Estimates" },
] as const;

const LIMIT = 100;

/** Every active signal behind the ranking, newest first, with its source. */
export default async function IntentSignalsPage({
  searchParams,
}: {
  searchParams: Promise<{ basis?: string }>;
}) {
  const [session, params] = await Promise.all([requireSession(), searchParams]);
  const { buyers } = await getRankedBuyers(session.orgId);
  const all = buyers
    .flatMap((b) => b.evidence.map((e) => ({ e, b })))
    .sort((x, y) => y.e.occurredAt.getTime() - x.e.occurredAt.getTime());
  const basis = FILTERS.find((f) => f.key === params.basis)?.key ?? "all";
  const visible = basis === "all" ? all : all.filter((s) => s.e.basis === basis);

  return (
    <>
      <AutoRefresh />
      <PageHeader
        title="Intent Signals"
        description="What happened, when, and where it came from. A fact is a dated record from a named source; everything else is marked as an estimate."
      >
        <Button asChild variant="outline">
          <Link href="/integrations">Data sources</Link>
        </Button>
        <Button asChild>
          <Link href="/discovery">Add signals</Link>
        </Button>
      </PageHeader>

      {all.length === 0 ? (
        <EmptyState
          icon={Radar}
          title="No active signals"
          description="Import a signal list or connect a source. Selryn does not create signals of its own."
        >
          <Button asChild>
            <Link href="/discovery">Add signals</Link>
          </Button>
        </EmptyState>
      ) : (
        <>
          <nav aria-label="Filter signals" className="mb-5 flex gap-1.5">
            {FILTERS.map((f) => (
              <Link
                key={f.key}
                href={f.key === "all" ? "/dashboard/signals" : `/dashboard/signals?basis=${f.key}`}
                aria-current={basis === f.key ? "true" : undefined}
                className={cn(
                  "rounded-full border px-3 py-1 text-sm transition-colors",
                  basis === f.key
                    ? "border-foreground bg-foreground text-background"
                    : "border-border/70 text-muted-foreground hover:text-foreground"
                )}
              >
                {f.label}{" "}
                <span className="tabular-nums opacity-70">
                  {f.key === "all" ? all.length : all.filter((s) => s.e.basis === f.key).length}
                </span>
              </Link>
            ))}
          </nav>

          <ul className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/70 bg-card">
            {visible.slice(0, LIMIT).map(({ e, b }, i) => (
              <li
                key={e.id}
                className="reveal-line px-4 py-4 sm:px-5"
                style={{ animationDelay: `${Math.min(i, 10) * 120}ms` }}
              >
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <Link href={`/dashboard/buyers?buyer=${b.id}#profile`} className="text-sm font-semibold underline-offset-2 hover:underline">
                    {b.name}
                  </Link>
                  <span className="text-sm">{e.label}</span>
                  <BasisTag basis={e.basis} />
                  {e.isSample && <SampleTag />}
                  <span className="ml-auto text-xs tabular-nums text-muted-foreground">
                    <time dateTime={e.occurredAt.toISOString()}>{e.occurredAt.toISOString().slice(0, 10)}</time> · {e.recency}
                  </span>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{e.detail ?? e.title}</p>
                <p className="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                  <span>Source: {e.sourceName ?? "not recorded"}</span>
                  <span>Signal confidence: {e.confidence}</span>
                  {e.sourceUrl && (
                    <a href={e.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline-offset-2 hover:underline">
                      Open source <ExternalLink className="size-3" />
                    </a>
                  )}
                </p>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">
            {visible.length > LIMIT ? `Showing the newest ${LIMIT} of ${visible.length}. ` : ""}
            Active signals for scored buyers, up to the 12 most recent for each.
          </p>
        </>
      )}
    </>
  );
}
