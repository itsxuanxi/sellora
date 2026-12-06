import type { SampleRun } from "@/components/marketing/home/agent-run";

/**
 * The replay's script: eight workflow steps, each revealing its results one
 * line at a time. Pure, so the order and pacing can be tested without a
 * browser.
 *
 * A "tick" is one visible change. Every step opens with a tick that shows only
 * its loading state (line 0), then one tick per result line.
 */

export type StageId = "who" | "why" | "what";

export const STAGES: { id: StageId; label: string }[] = [
  { id: "who", label: "Who to target" },
  { id: "why", label: "Why now" },
  { id: "what", label: "What to do" },
];

export type StepId =
  | "connect"
  | "profiles"
  | "detect"
  | "verify"
  | "score"
  | "rank"
  | "why"
  | "recommend";

export const STEPS: { id: StepId; label: string; stage: StageId }[] = [
  { id: "connect", label: "Connecting prospect data...", stage: "who" },
  { id: "profiles", label: "Analyzing buyer profiles...", stage: "who" },
  { id: "detect", label: "Detecting buyer intent signals...", stage: "who" },
  { id: "verify", label: "Verifying supporting evidence...", stage: "who" },
  { id: "score", label: "Calculating intent and confidence scores...", stage: "who" },
  { id: "rank", label: "Ranking high-priority buyers...", stage: "who" },
  { id: "why", label: "Explaining why now...", stage: "why" },
  { id: "recommend", label: "Generating personalized recommendations...", stage: "what" },
];

/** How many result lines each step reveals. */
export function lineCounts(run: SampleRun): Record<StepId, number> {
  const rows = run.companies.length;
  return {
    connect: rows,
    profiles: rows,
    detect: rows,
    verify: rows,
    score: rows,
    // The list reorders, then the buyer to contact first is picked out.
    rank: 2,
    // One per piece of evidence, the reason in a sentence, then the estimate.
    why: run.top.evidence.length + 2,
    // Contact, timing, action, reasoning, subject, each line, then approval.
    recommend: 5 + run.top.draftLines.length + 1,
  };
}

export interface Tick {
  step: number;
  line: number;
}

export function buildTicks(counts: Record<StepId, number>): Tick[] {
  return STEPS.flatMap((s, step) =>
    Array.from({ length: counts[s.id] + 1 }, (_, line) => ({ step, line }))
  );
}

/** How many of a step's lines are showing at this tick. */
export function shown(ticks: Tick[], at: number, id: StepId): number {
  const step = STEPS.findIndex((s) => s.id === id);
  const now = ticks[at];
  if (now.step > step) return ticks.filter((t) => t.step === step).length - 1;
  return now.step === step ? now.line : 0;
}

/** The last tick belonging to a stage: where it is shown complete. */
export function stageEnd(ticks: Tick[], stage: StageId): number {
  return ticks.reduce((end, t, i) => (STEPS[t.step].stage === stage ? i : end), 0);
}

export function stageStart(ticks: Tick[], stage: StageId): number {
  return ticks.findIndex((t) => STEPS[t.step].stage === stage);
}

/** Time spent on a tick before the next one. */
export function delayFor(ticks: Tick[], at: number): number {
  const next = ticks[at + 1];
  if (!next) return 7000;
  // A finished stage is held long enough to be read.
  if (STEPS[next.step].stage !== STEPS[ticks[at].step].stage) return 2600;
  if (ticks[at].line === 0) return 650;
  if (next.step !== ticks[at].step) return 550;
  return STEPS[ticks[at].step].stage === "who" ? 230 : 520;
}
