"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Radar, RefreshCw, Search, Send, ThumbsDown, ThumbsUp, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  decideScoringUpdate,
  discardBuyerDraft,
  draftForBuyer,
  giveBuyerFeedback,
  proposeScoringUpdate,
  rescoreBuyers,
  reviewCandidate,
  runBuyerResearch,
  runDiscovery,
  saveAgentSettings,
  saveBuyerDraft,
  sendBuyerDraft,
} from "@/app/(app)/buyers/actions";

const RUN_RESULT: Record<string, string> = {
  DONE: "Agent run finished.",
  STOPPED_BUDGET: "Stopped at the monthly AI budget. What it found so far is saved.",
  STOPPED_LIMIT: "Stopped at the run's step limit. What it found so far is saved.",
  FAILED: "The run failed. See Agent activity for details.",
};

// ── Discovery ──────────────────────────────────────────────────────────────

export function DiscoverButton({ disabledReason }: { disabledReason?: string | null }) {
  const [open, setOpen] = useState(false);
  const [focus, setFocus] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
      <DialogTrigger asChild>
        <Button size="sm" disabled={Boolean(disabledReason)} title={disabledReason ?? undefined}>
          <Radar className="size-3.5" />
          Find buyers
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Find new buyers</DialogTitle>
          <DialogDescription>
            The agent searches the web for companies that match your ICP and show a recent buying signal. Each find
            arrives as a candidate with its sources; nothing is contacted. A run takes one to three minutes and is
            charged to your monthly AI budget.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="focus">Focus (optional)</Label>
          <Input
            id="focus"
            placeholder="e.g. Series A SaaS in Canada hiring their first marketer"
            value={focus}
            maxLength={300}
            onChange={(e) => setFocus(e.target.value)}
            disabled={pending}
          />
        </div>
        <DialogFooter>
          <Button
            disabled={pending}
            onClick={() =>
              start(async () => {
                const res = await runDiscovery({ focus: focus || undefined });
                if (!res.ok) {
                  toast.error(res.error);
                  return;
                }
                toast.success(RUN_RESULT[res.data.status] ?? "Run finished.", {
                  description: res.data.summary?.slice(0, 240),
                });
                setOpen(false);
                router.refresh();
              })
            }
          >
            {pending ? <Loader2 className="size-3.5 animate-spin" /> : <Search className="size-3.5" />}
            {pending ? "Researching…" : "Start discovery"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Research a known buyer ─────────────────────────────────────────────────

export function ResearchButton({
  accountId,
  kind,
  label,
  variant = "outline",
  disabledReason,
}: {
  accountId: string;
  kind: "research" | "monitor" | "recover";
  label: string;
  variant?: "outline" | "ghost" | "default";
  disabledReason?: string | null;
}) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Button
      size="sm"
      variant={variant}
      disabled={pending || Boolean(disabledReason)}
      title={disabledReason ?? undefined}
      onClick={() =>
        start(async () => {
          const res = await runBuyerResearch({ accountId, kind });
          if (!res.ok) toast.error(res.error);
          else {
            toast.success(RUN_RESULT[res.data.status] ?? "Run finished.", { description: res.data.summary?.slice(0, 240) });
            router.refresh();
          }
        })
      }
    >
      {pending ? <Loader2 className="size-3.5 animate-spin" /> : <Search className="size-3.5" />}
      {pending ? "Researching…" : label}
    </Button>
  );
}

// ── Candidate review & feedback ────────────────────────────────────────────

export function CandidateReview({ accountId }: { accountId: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const decide = (decision: "accept" | "dismiss") =>
    start(async () => {
      const res = await reviewCandidate({ accountId, decision });
      if (!res.ok) toast.error(res.error);
      else {
        toast.success(decision === "accept" ? "Added to your buyers." : "Dismissed. The agent will not propose it again.");
        router.refresh();
      }
    });
  return (
    <div className="flex items-center gap-1.5">
      <Button size="xs" variant="outline" disabled={pending} onClick={() => decide("accept")}>
        <Check /> Accept
      </Button>
      <Button size="xs" variant="ghost" disabled={pending} onClick={() => decide("dismiss")}>
        <X /> Dismiss
      </Button>
    </div>
  );
}

const FEEDBACK_OPTIONS = [
  { label: "relevant", text: "Good fit", icon: ThumbsUp },
  { label: "not_relevant", text: "Not a fit", icon: ThumbsDown },
  { label: "meeting_booked", text: "Meeting booked", icon: null },
  { label: "won", text: "Became a client", icon: null },
] as const;

export function BuyerFeedback({ accountId, given }: { accountId: string; given: string[] }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <div className="flex flex-wrap gap-1.5">
      {FEEDBACK_OPTIONS.map((o) => {
        const Icon = o.icon;
        const on = given.includes(o.label);
        return (
          <Button
            key={o.label}
            size="xs"
            variant={on ? "secondary" : "outline"}
            disabled={pending}
            aria-pressed={on}
            onClick={() =>
              start(async () => {
                const res = await giveBuyerFeedback({ accountId, label: o.label });
                if (!res.ok) toast.error(res.error);
                else {
                  toast.success("Thanks — this feeds the next scoring proposal.");
                  router.refresh();
                }
              })
            }
          >
            {Icon && <Icon />}
            {o.text}
          </Button>
        );
      })}
    </div>
  );
}

export function RescoreButton() {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await rescoreBuyers();
          if (!res.ok) toast.error(res.error);
          else {
            toast.success(`Re-ranked ${res.data.count} buyer${res.data.count === 1 ? "" : "s"}.`);
            router.refresh();
          }
        })
      }
    >
      {pending ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
      Re-rank
    </Button>
  );
}

// ── Drafts ─────────────────────────────────────────────────────────────────

export function NewDraftButton({
  accountId,
  purpose,
  label,
}: {
  accountId: string;
  purpose: "outreach" | "reengagement";
  label: string;
}) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await draftForBuyer({ accountId, purpose });
          if (!res.ok) toast.error(res.error);
          else {
            toast.success("Draft ready for your review. Nothing has been sent.");
            router.refresh();
          }
        })
      }
    >
      {pending && <Loader2 className="size-3.5 animate-spin" />}
      {label}
    </Button>
  );
}

export function DraftEditor({
  draft,
  simulatedNotice,
}: {
  draft: { id: string; subject: string; body: string; toAddress: string | null; purpose: string; aiSource: string | null };
  simulatedNotice?: string | null;
}) {
  const [subject, setSubject] = useState(draft.subject);
  const [body, setBody] = useState(draft.body);
  const [confirmed, setConfirmed] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();
  const dirty = subject !== draft.subject || body !== draft.body;

  return (
    <div className="space-y-3 rounded-2xl border border-border/70 bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-muted-foreground">
        <span>
          {draft.purpose === "reengagement" ? "Re-engagement" : "Outreach"} draft · to {draft.toAddress ?? "no contact on file"}
          {draft.aiSource === "claude" ? " · written by Claude from the evidence below" : " · template"}
        </span>
      </div>
      <Input value={subject} onChange={(e) => { setSubject(e.target.value); setConfirmed(false); }} aria-label="Subject" disabled={pending} />
      <Textarea value={body} onChange={(e) => { setBody(e.target.value); setConfirmed(false); }} rows={8} aria-label="Body" disabled={pending} />
      {simulatedNotice && <p className="text-[12px] text-violet-700 dark:text-violet-400">{simulatedNotice}</p>}
      <div className="flex flex-wrap items-center gap-3">
        {dirty ? (
          <Button
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const res = await saveBuyerDraft({ draftId: draft.id, subject, body });
                if (!res.ok) toast.error(res.error);
                else {
                  toast.success("Saved.");
                  router.refresh();
                }
              })
            }
          >
            Save edits
          </Button>
        ) : (
          <>
            <label className="flex items-center gap-2 text-[13px]">
              <Checkbox checked={confirmed} onCheckedChange={(v) => setConfirmed(v === true)} disabled={pending || !draft.toAddress} />
              I have read this and want it sent
            </label>
            <Button
              size="sm"
              disabled={pending || !confirmed || !draft.toAddress}
              onClick={() =>
                start(async () => {
                  const res = await sendBuyerDraft({ draftId: draft.id, confirmedSubject: subject, confirmedBody: body, confirmed });
                  if (!res.ok) toast.error(res.error);
                  else {
                    toast.success(res.data.simulated ? "Simulated send — nothing left Selryn." : "Sent.");
                    router.refresh();
                  }
                })
              }
            >
              {pending ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
              Send
            </Button>
          </>
        )}
        <Button
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await discardBuyerDraft({ draftId: draft.id });
              if (!res.ok) toast.error(res.error);
              else router.refresh();
            })
          }
        >
          Discard
        </Button>
      </div>
    </div>
  );
}

// ── Learning ───────────────────────────────────────────────────────────────

export function LearningControls({
  proposalId,
  hasActive,
}: {
  proposalId: string | null;
  hasActive: boolean;
}) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, success: string) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) toast.error(res.error ?? "Failed.");
      else {
        toast.success(success);
        router.refresh();
      }
    });

  return (
    <div className="flex flex-wrap gap-2">
      {proposalId ? (
        <>
          <Button size="sm" disabled={pending} onClick={() => run(() => decideScoringUpdate({ profileId: proposalId, decision: "apply" }), "Applied. Buyers re-ranked.")}>
            Apply proposal
          </Button>
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => decideScoringUpdate({ profileId: proposalId, decision: "reject" }), "Proposal rejected.")}>
            Reject
          </Button>
        </>
      ) : (
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await proposeScoringUpdate();
              if (!res.ok) toast.error(res.error);
              else if (!res.data.created)
                toast.message(`No change to propose yet (${res.data.basedOnFeedback} labelled buyer${res.data.basedOnFeedback === 1 ? "" : "s"}). A signal type needs 5 labelled buyers before its weight moves.`);
              else {
                toast.success("Proposal ready for review.");
                router.refresh();
              }
            })
          }
        >
          {pending && <Loader2 className="size-3.5 animate-spin" />}
          Learn from feedback
        </Button>
      )}
      {hasActive && (
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => decideScoringUpdate({ profileId: "", decision: "revert" }), "Back to default weights.")}>
          Revert to defaults
        </Button>
      )}
    </div>
  );
}

// ── Settings ───────────────────────────────────────────────────────────────

export function AgentSettingsForm({
  hasKey,
  envKey,
  budgetCents,
  monitoring,
}: {
  hasKey: boolean;
  envKey: boolean;
  budgetCents: number;
  monitoring: boolean;
}) {
  const [key, setKey] = useState("");
  const [budget, setBudget] = useState(String(budgetCents / 100));
  const [watch, setWatch] = useState(monitoring);
  const [pending, start] = useTransition();
  const router = useRouter();

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="anthropic-key">Claude API key</Label>
        <Input
          id="anthropic-key"
          type="password"
          autoComplete="off"
          placeholder={hasKey ? "•••••••• stored (encrypted)" : envKey ? "Using the server's key" : "sk-ant-…"}
          value={key}
          onChange={(e) => setKey(e.target.value)}
          disabled={pending}
        />
        <p className="text-[12px] text-muted-foreground">
          Used for research, discovery and drafts. Stored encrypted. {envKey && !hasKey ? "The server already provides one; add yours to bill your own account." : ""}
        </p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="ai-budget">Monthly AI budget (USD)</Label>
        <Input id="ai-budget" inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value)} disabled={pending} className="max-w-40" />
        <p className="text-[12px] text-muted-foreground">Runs stop before they would exceed it. Web searches cost $0.01 each plus model tokens.</p>
      </div>
      <label className="flex items-center gap-3 text-sm">
        <Switch checked={watch} onCheckedChange={setWatch} disabled={pending} />
        Re-check accepted buyers for new signals weekly
      </label>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const dollars = Number(budget);
              if (!Number.isFinite(dollars) || dollars < 0) {
                toast.error("Enter a budget in dollars, e.g. 20.");
                return;
              }
              const res = await saveAgentSettings({
                ...(key ? { anthropicApiKey: key } : {}),
                aiMonthlyBudgetCents: Math.round(dollars * 100),
                agentMonitoring: watch,
              });
              if (!res.ok) toast.error(res.error);
              else {
                setKey("");
                toast.success("Agent settings saved.");
                router.refresh();
              }
            })
          }
        >
          Save
        </Button>
        {hasKey && (
          <Button
            size="sm"
            variant="ghost"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const res = await saveAgentSettings({ anthropicApiKey: null });
                if (!res.ok) toast.error(res.error);
                else {
                  toast.success("Key removed.");
                  router.refresh();
                }
              })
            }
          >
            Remove key
          </Button>
        )}
      </div>
    </div>
  );
}
