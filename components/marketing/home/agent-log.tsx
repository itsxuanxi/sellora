"use client";

import { useMemo } from "react";
import type { SampleRun } from "@/components/marketing/home/agent-run";
import {
  STEPS,
  buildTicks,
  lineCounts,
  shown,
  type StepId,
} from "@/components/marketing/home/run-timeline";
import { useReplay } from "@/components/marketing/home/use-replay";
import { Line, ReplayControls, SampleBadge, StepMark } from "@/components/marketing/home/replay-parts";

/** What each step produced, in a sentence, from the run itself. */
export function stepResults(run: SampleRun): Record<StepId, string> {
  const { totals, top, companies } = run;
  const ranked = [...companies].sort((a, b) => a.rank - b.rank);
  return {
    connect: `${totals.companies} sample companies loaded. In your workspace this starts from your signal import.`,
    profiles: `${totals.companies} profiles read. Purchase-readiness evidence for ${totals.withReadiness}; the rest say there is none.`,
    detect: `${totals.signals} dated signals found.`,
    verify: `${totals.facts} facts and ${totals.estimates} estimates, kept apart.`,
    score: `Scores from ${ranked[ranked.length - 1].score} to ${ranked[0].score}, each with a confidence level.`,
    rank: ranked.slice(0, 3).map((c, i) => `#${i + 1} ${c.name}`).join("  "),
    why: `${top.name}: ${top.evidence.map((e) => `${e.label}, ${e.when}`).join(" · ")}`,
    recommend: `${top.contact}. “${top.subject}” is drafted and waiting for approval.`,
  };
}

/** The eight steps, running top to bottom, each leaving its result behind. */
export function AgentLog({ run }: { run: SampleRun }) {
  const ticks = useMemo(() => buildTicks(lineCounts(run)), [run]);
  const counts = useMemo(() => lineCounts(run), [run]);
  const results = useMemo(() => stepResults(run), [run]);
  const { ref, at, playing, canPlay, toggle, seek } = useReplay<HTMLElement>(ticks);
  const current = ticks[at].step;
  const finished = at === ticks.length - 1;

  return (
    <figure ref={ref} className="overflow-hidden rounded-2xl border border-[var(--mkt-line)] bg-[var(--mkt-surface)] text-left">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--mkt-line)] bg-[var(--mkt-surface-2)] px-4 py-2 sm:px-6">
        <SampleBadge />
        {canPlay && (
          <ReplayControls playing={playing} onToggle={toggle} onReplay={() => seek(0, true)} />
        )}
      </div>
      <ol className="divide-y divide-[var(--mkt-line)]">
        {STEPS.map((s, i) => {
          const progress = shown(ticks, at, s.id);
          const state = finished || current > i ? "done" : current === i ? "running" : "waiting";
          return (
            <li
              key={s.id}
              aria-current={state === "running" ? "step" : undefined}
              className={`grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 px-4 py-3.5 transition-colors duration-500 sm:px-6 md:grid-cols-[auto_minmax(0,2fr)_minmax(0,3fr)] md:items-center ${
                state === "running" ? "bg-[var(--mkt-brand-wash)]/60" : ""
              }`}
            >
              <StepMark state={state} />
              <p className={`text-[14px] font-medium ${state === "waiting" ? "text-[var(--mkt-muted)]" : "text-[var(--mkt-ink)]"}`}>
                {s.label}
              </p>
              <div className="relative col-start-2 mt-1 md:col-start-3 md:mt-0">
                <Line on={state === "done"}>
                  <p className="text-[13px] leading-snug text-[var(--mkt-muted)]">{results[s.id]}</p>
                </Line>
                {state === "running" && (
                  <div
                    className="absolute left-0 top-1/2 h-[3px] w-40 -translate-y-1/2 overflow-hidden rounded-full bg-[var(--mkt-line)]"
                    aria-hidden
                  >
                    <div
                      className="h-full origin-left bg-[var(--mkt-brand)] transition-transform duration-300 motion-reduce:transition-none"
                      style={{ transform: `scaleX(${progress / counts[s.id]})` }}
                    />
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </figure>
  );
}
