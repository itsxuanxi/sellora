import { FileText, FlaskConical, ShieldCheck, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { NEXT_ACTION_LABELS, type NextAction } from "@/lib/buyers/next-action";

/**
 * Shared display pieces for buyer intelligence. Server-safe (no hooks).
 *
 * Rules carried over from the rest of Selryn: a score is never shown without
 * its reasons nearby, evidence state is always icon + words (never colour
 * alone), and text stays in text inks.
 */

const BAND_STYLES = {
  hot: "bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-400/20",
  warm: "bg-amber-50 text-amber-700 ring-amber-600/20 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-400/20",
  cold: "bg-slate-100 text-slate-600 ring-slate-500/15 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-400/20",
};

export function buyerBand(score: number | null): keyof typeof BAND_STYLES {
  if (score === null) return "cold";
  if (score >= 65) return "hot";
  if (score >= 40) return "warm";
  return "cold";
}

const BAND_WORDS = { hot: "High priority", warm: "Worth watching", cold: "Low priority" };

export function BuyerScoreBadge({ score, size = "sm" }: { score: number | null; size?: "sm" | "lg" }) {
  if (score === null) {
    return (
      <span className="inline-flex items-center rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground">
        Not scored
      </span>
    );
  }
  const band = buyerBand(score);
  if (size === "lg") {
    return (
      <div>
        <div className="flex items-baseline gap-1.5">
          <span className="text-4xl font-semibold tracking-tight tabular-nums">{score}</span>
          <span className="text-sm text-muted-foreground">/ 100</span>
        </div>
        <span className={cn("mt-1.5 inline-flex rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset", BAND_STYLES[band])}>
          {BAND_WORDS[band]}
        </span>
      </div>
    );
  }
  return (
    <span
      className={cn("inline-flex min-w-9 justify-center rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ring-1 ring-inset", BAND_STYLES[band])}
      title={`Buyer score ${score} / 100 — ${BAND_WORDS[band]}`}
    >
      {score}
    </span>
  );
}

const EVIDENCE = {
  verified: { icon: ShieldCheck, label: "Verified", hint: "Source returned by web search and quoted", cls: "text-emerald-700 dark:text-emerald-400" },
  reported: { icon: FileText, label: "Reported", hint: "From you, a CSV, or a connected system", cls: "text-foreground/70" },
  inferred: { icon: Sparkles, label: "Inferred", hint: "Agent's reasoning without a checkable source", cls: "text-amber-700 dark:text-amber-400" },
  demo: { icon: FlaskConical, label: "Demo data", hint: "Demonstration data, not real", cls: "text-violet-700 dark:text-violet-400" },
} as const;

export function EvidenceBadge({ kind, className }: { kind: string; className?: string }) {
  const e = EVIDENCE[kind as keyof typeof EVIDENCE] ?? EVIDENCE.reported;
  const Icon = e.icon;
  return (
    <span className={cn("inline-flex items-center gap-1 text-[11px] font-medium", e.cls, className)} title={e.hint}>
      <Icon className="size-3" aria-hidden />
      {e.label}
    </span>
  );
}

const ACTION_STYLES: Record<NextAction, string> = {
  contact_now: "border-primary/30 bg-primary/5 text-primary",
  re_engage: "border-primary/30 bg-primary/5 text-primary",
  research_more: "border-border bg-muted/60 text-foreground/80",
  verify_evidence: "border-amber-300/60 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
  monitor: "border-border bg-muted/60 text-muted-foreground",
  disqualify: "border-border bg-muted/40 text-muted-foreground line-through decoration-muted-foreground/40",
};

export function NextActionPill({ action }: { action: string | null }) {
  if (!action) return null;
  const a = action as NextAction;
  return (
    <span className={cn("inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium", ACTION_STYLES[a] ?? ACTION_STYLES.monitor)}>
      {NEXT_ACTION_LABELS[a] ?? action}
    </span>
  );
}

const DIMENSION_LABELS: Record<string, string> = {
  fit: "ICP fit",
  intent: "Buying intent",
  urgency: "Urgency",
  freshness: "Freshness",
  reliability: "Evidence reliability",
};

/** One meter per dimension: label, points, and the reason underneath. */
export function ScoreBreakdown({
  components,
}: {
  components: { dimension: string; points: number; maxPoints: number; reason: string }[];
}) {
  const order = ["fit", "intent", "urgency", "freshness", "reliability"];
  const sorted = [...components].sort((a, b) => order.indexOf(a.dimension) - order.indexOf(b.dimension));
  return (
    <ul className="space-y-4">
      {sorted.map((c) => (
        <li key={c.dimension}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="font-medium">{DIMENSION_LABELS[c.dimension] ?? c.dimension}</span>
            <span className="tabular-nums text-muted-foreground">
              <span className="font-medium text-foreground">{c.points}</span> / {c.maxPoints}
            </span>
          </div>
          <div
            className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted"
            role="meter"
            aria-valuemin={0}
            aria-valuemax={c.maxPoints}
            aria-valuenow={c.points}
            aria-label={DIMENSION_LABELS[c.dimension] ?? c.dimension}
          >
            <div className="h-full rounded-full bg-primary" style={{ width: `${c.maxPoints ? (c.points / c.maxPoints) * 100 : 0}%` }} />
          </div>
          <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">{c.reason.replace(/^[^:]+:\s*/, "")}</p>
        </li>
      ))}
    </ul>
  );
}

export function StatTile({ label, value, note }: { label: string; value: string | number; note?: string }) {
  return (
    <div className="rounded-2xl border border-border/70 bg-card px-5 py-4">
      <div className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{label}</div>
      <div className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums">{value}</div>
      {note && <div className="mt-0.5 text-[12px] text-muted-foreground">{note}</div>}
    </div>
  );
}

export function SectionLabel({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="text-[11px] font-medium uppercase tracking-[0.1em] text-muted-foreground">{children}</h2>
      {action}
    </div>
  );
}

export function hostOf(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}
