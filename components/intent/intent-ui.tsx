import { cn } from "@/lib/utils";
import {
  BAND_LABEL,
  type EvidenceBasis,
  type FitLabel,
  type IntentBand,
} from "@/lib/intent/presentation";

/** Small, shared pieces of the Buyer Intent vocabulary. Server-safe. */

const BAND_STYLE: Record<IntentBand, string> = {
  high: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
  medium:
    "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200",
  low: "border-border bg-muted text-muted-foreground",
};

export function BandBadge({ band, className }: { band: IntentBand; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium",
        BAND_STYLE[band],
        className
      )}
    >
      {BAND_LABEL[band]}
    </span>
  );
}

/** The 0–100 number, with a bar. The bar is the score, not a probability. */
export function ScoreMeter({
  score,
  band,
  size = "md",
}: {
  score: number;
  band: IntentBand;
  size?: "md" | "lg";
}) {
  return (
    <div className="flex items-center gap-3" aria-label={`Intent score ${score} out of 100`}>
      <span
        className={cn(
          "font-semibold tabular-nums tracking-tight",
          size === "lg" ? "text-4xl" : "text-xl"
        )}
      >
        {score}
      </span>
      <div className={cn("h-1.5 overflow-hidden rounded-full bg-muted", size === "lg" ? "w-32" : "w-14")}>
        <div
          className={cn(
            "h-full rounded-full",
            band === "high" ? "bg-emerald-600" : band === "medium" ? "bg-amber-500" : "bg-muted-foreground/50"
          )}
          style={{ width: `${score}%` }}
        />
      </div>
    </div>
  );
}

const FIT_STYLE: Record<FitLabel, string> = {
  Strong: "text-emerald-700 dark:text-emerald-300",
  Partial: "text-amber-700 dark:text-amber-300",
  Weak: "text-muted-foreground",
  Unknown: "text-muted-foreground",
};

export function FitLabelText({ label }: { label: FitLabel }) {
  return <span className={cn("font-medium", FIT_STYLE[label])}>{label} fit</span>;
}

/** "high" → "High confidence". Not CSS capitalize, which title-cases it. */
export function confidenceText(confidence: string): string {
  return `${confidence.charAt(0).toUpperCase()}${confidence.slice(1)} confidence`;
}

export function ConfidenceText({ confidence }: { confidence: string }) {
  return <span>{confidenceText(confidence)}</span>;
}

/** Observed vs inferred — the distinction the product exists to keep honest. */
export function BasisTag({ basis }: { basis: EvidenceBasis }) {
  return (
    <span
      className={cn(
        "inline-flex rounded border px-1.5 py-px text-[10px] font-medium uppercase tracking-wide",
        basis === "observed"
          ? "border-border text-foreground"
          : "border-dashed border-muted-foreground/50 text-muted-foreground"
      )}
    >
      {basis === "observed" ? "Observed" : "Inferred"}
    </span>
  );
}

export function SampleTag() {
  return (
    <span className="inline-flex rounded bg-amber-100 px-1.5 py-px text-[10px] font-medium uppercase tracking-wide text-amber-900 dark:bg-amber-950 dark:text-amber-200">
      Sample data
    </span>
  );
}
