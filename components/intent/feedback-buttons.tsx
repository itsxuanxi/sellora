"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { markFeedback } from "@/app/(app)/intent/actions";
import type { FeedbackLabel } from "@/lib/intent/feedback";
import type { Judgment3 } from "@/lib/intent/track-record";

const STAGES: { label: FeedbackLabel; text: string }[] = [
  { label: "meeting_booked", text: "Meeting booked" },
  { label: "qualified", text: "Qualified" },
  { label: "won", text: "Won" },
];

/**
 * Your call on this buyer — the input the whole "does the ranking agree with
 * you" check runs on, so it leads with two plain buttons rather than hiding in
 * a row of small pills. Stage labels (meeting, qualified, won) stay, as the
 * quieter second row.
 */
export function FeedbackButtons({
  accountId,
  draftId,
  current = null,
  isSample = false,
}: {
  accountId: string;
  draftId?: string;
  current?: Judgment3;
  isSample?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function handle(label: FeedbackLabel) {
    startTransition(async () => {
      const result = await markFeedback(accountId, label, draftId);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`Marked ${label.replace("_", " ")}.`);
      router.refresh();
    });
  }

  const call = (label: "relevant" | "not_relevant", text: string, Icon: typeof Check) => {
    const active = current === label;
    return (
      <button
        type="button"
        aria-pressed={active}
        disabled={pending || active}
        onClick={() => handle(label)}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors",
          active
            ? label === "relevant"
              ? "border-emerald-600/40 bg-emerald-50 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100"
              : "border-foreground/30 bg-muted text-foreground"
            : "border-border text-foreground hover:border-foreground/50",
          "disabled:cursor-default disabled:opacity-100",
          pending && !active && "opacity-50"
        )}
      >
        <Icon className="size-3.5" aria-hidden />
        {text}
      </button>
    );
  };

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">Would you contact this buyer?</span>
        {call("relevant", "Relevant", Check)}
        {call("not_relevant", "Not relevant", X)}
      </div>
      {isSample && (
        <p className="text-[11px] text-muted-foreground">
          Sample data isn&apos;t counted in your track record.
        </p>
      )}
      <div className="flex flex-wrap gap-1">
        {STAGES.map((o) => (
          <button
            key={o.label}
            type="button"
            disabled={pending}
            onClick={() => handle(o.label)}
            className={cn(
              "rounded-full border border-border/70 px-2.5 py-1 text-xs text-muted-foreground transition-colors",
              "hover:border-primary/40 hover:text-foreground disabled:opacity-50"
            )}
          >
            {o.text}
          </button>
        ))}
      </div>
    </div>
  );
}
