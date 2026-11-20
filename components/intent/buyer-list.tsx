import Link from "next/link";
import { cn } from "@/lib/utils";
import { TOUR_ACCOUNT, TOUR_CARD_ANCHOR } from "@/lib/tour/steps";
import type { BuyerView } from "@/lib/intent/buyers";
import { BandBadge, FitLabelText, ScoreMeter, SampleTag, confidenceText } from "@/components/intent/intent-ui";

/** The ranked list. Each row links to a buyer; the profile renders beside it. */
export function BuyerList({
  buyers,
  selectedId,
  hrefFor,
}: {
  buyers: BuyerView[];
  selectedId: string;
  hrefFor: (id: string) => string;
}) {
  return (
    <ol className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/70 bg-card" aria-label="Buyers ranked by intent">
      {buyers.map((b, i) => {
        const top = b.evidence[0];
        const selected = b.id === selectedId;
        return (
          <li key={b.id}>
            <Link
              href={hrefFor(b.id)}
              scroll={false}
              aria-current={selected ? "true" : undefined}
              data-tour={b.isSample && b.name === TOUR_ACCOUNT ? TOUR_CARD_ANCHOR : undefined}
              className={cn(
                "block px-4 py-3.5 transition-colors hover:bg-muted/50",
                selected && "bg-accent/60"
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="w-5 shrink-0 text-xs tabular-nums text-muted-foreground">{i + 1}</span>
                    <span className="truncate font-medium">{b.name}</span>
                  </div>
                  <div className="ml-7 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                    <BandBadge band={b.band} />
                    <FitLabelText label={b.fit.label} />
                    <span>{confidenceText(b.confidence)}</span>
                    {b.isSample && <SampleTag />}
                    {b.judgment && (
                      <span className="rounded-full border border-border/70 px-1.5 py-px text-[11px]">
                        {b.judgment === "relevant" ? "You: relevant" : "You: not relevant"}
                      </span>
                    )}
                  </div>
                </div>
                <ScoreMeter score={b.score} band={b.band} />
              </div>
              <p className="ml-7 mt-2 truncate text-xs text-muted-foreground">
                {top ? (
                  <>
                    {top.label} · {top.recency}
                  </>
                ) : (
                  "No active signals"
                )}
              </p>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
