"use client";

import { useMemo } from "react";
import type { SampleRun } from "@/components/marketing/home/agent-run";
import {
  STAGES,
  STEPS,
  buildTicks,
  lineCounts,
  shown,
  stageEnd,
  stageStart,
  type StageId,
  type Tick,
} from "@/components/marketing/home/run-timeline";
import { useReplay } from "@/components/marketing/home/use-replay";
import { CountUp, Line, ReplayControls, SampleBadge, StepMark } from "@/components/marketing/home/replay-parts";

/**
 * The three-stage product window: who to target, why now, what to do.
 */

const ROW = 56;

function Basis({ basis }: { basis: "observed" | "inferred" }) {
  return (
    <span
      className={`rounded border px-1.5 py-px font-mono text-[9.5px] uppercase tracking-[0.1em] ${
        basis === "observed"
          ? "border-[var(--mkt-line)] text-[var(--mkt-ink)]"
          : "border-dashed border-[var(--mkt-muted)]/60 text-[var(--mkt-muted)]"
      }`}
    >
      {basis === "observed" ? "fact" : "estimate"}
    </span>
  );
}

function BuyerHeader({ run }: { run: SampleRun }) {
  const { top } = run;
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-[18px] font-semibold leading-tight text-[var(--mkt-ink)]">{top.name}</p>
        <p className="mt-1 text-xs text-[var(--mkt-muted)]">{top.meta}</p>
      </div>
      <div className="shrink-0 text-right">
        <p className="text-3xl font-semibold leading-none tabular-nums text-[var(--mkt-ink)]">{top.score}</p>
        <p className="mt-1 text-[11px] text-[var(--mkt-muted)]">
          {top.band} · {top.confidence} confidence
        </p>
      </div>
    </div>
  );
}

function Who({ run, ticks, at, animate }: { run: SampleRun; ticks: Tick[]; at: number; animate: boolean }) {
  const n = {
    connect: shown(ticks, at, "connect"),
    profiles: shown(ticks, at, "profiles"),
    detect: shown(ticks, at, "detect"),
    verify: shown(ticks, at, "verify"),
    score: shown(ticks, at, "score"),
    rank: shown(ticks, at, "rank"),
  };
  return (
    <div>
      <ol className="relative" style={{ height: run.companies.length * ROW }}>
        {run.companies.map((c, i) => {
          const slot = n.rank > 0 ? c.rank : i;
          const first = n.rank > 1 && c.rank === 0;
          // The row says the latest thing learned about this company.
          const note =
            n.verify > i
              ? `${c.facts} fact${c.facts === 1 ? "" : "s"} · ${c.estimates} estimate${c.estimates === 1 ? "" : "s"}`
              : n.detect > i
                ? `${c.signals} dated signal${c.signals === 1 ? "" : "s"} found`
                : n.profiles > i
                  ? c.readiness.label
                  : c.meta;
          return (
            <li
              key={c.name}
              className="absolute inset-x-0 top-0 transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
              style={{ height: ROW, transform: `translateY(${slot * ROW}px)` }}
            >
              <Line on={n.connect > i} className="h-full py-1">
                <div
                  className={`flex h-full items-center gap-3 rounded-lg border px-3 transition-colors duration-500 ${
                    first ? "border-[var(--mkt-brand)] bg-[var(--mkt-brand-wash)]" : "border-transparent"
                  }`}
                >
                  <span className="w-6 shrink-0 text-xs tabular-nums text-[var(--mkt-muted)]">
                    {n.rank > 0 ? `#${c.rank + 1}` : "·"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13.5px] font-medium text-[var(--mkt-ink)]">{c.name}</p>
                    <p key={note} className="truncate text-[11.5px] text-[var(--mkt-muted)]">
                      {first ? `Contact first: ${run.top.contact}` : note}
                    </p>
                  </div>
                  {n.score > i && (
                    <span className="hidden shrink-0 text-[10.5px] text-[var(--mkt-muted)] sm:block">
                      {c.confidence} confidence
                    </span>
                  )}
                  <span className="w-8 shrink-0 text-right text-lg font-semibold tabular-nums text-[var(--mkt-ink)]">
                    <CountUp value={c.score} on={n.score > i} animate={animate} />
                  </span>
                </div>
              </Line>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 border-t border-[var(--mkt-line)] pt-3 text-[11.5px] text-[var(--mkt-muted)]">
        A score ranks companies by dated signals. It is not a probability of purchase.
      </p>
    </div>
  );
}

function Why({ run, ticks, at }: { run: SampleRun; ticks: Tick[]; at: number }) {
  const n = shown(ticks, at, "why");
  const { top } = run;
  return (
    <div>
      <BuyerHeader run={run} />
      <p className="mb-2 mt-4 font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--mkt-muted)]">
        Evidence on record · dated
      </p>
      <ul className="divide-y divide-[var(--mkt-line)] border-y border-[var(--mkt-line)]">
        {top.evidence.map((e, i) => (
          <li key={e.title}>
            <Line on={n > i} className="py-2.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-[13.5px] font-medium text-[var(--mkt-ink)]">{e.label}</span>
                <Basis basis={e.basis} />
                <span className="ml-auto text-[11px] tabular-nums text-[var(--mkt-muted)]">
                  <time dateTime={e.date}>{e.date}</time> · {e.when}
                </span>
              </div>
              <p className="mt-0.5 text-[12px] leading-snug text-[var(--mkt-muted)]">
                {e.detail} Source: {e.source}. Signal confidence: {e.confidence}.
              </p>
            </Line>
          </li>
        ))}
      </ul>
      <Line on={n > top.evidence.length} className="mt-3">
        <p className="text-[13px] leading-snug text-[var(--mkt-ink)]">
          <span className="font-medium">Why now: </span>
          {top.whyNow}
        </p>
      </Line>
      <Line on={n > top.evidence.length + 1} className="mt-3 rounded-xl border border-dashed border-[var(--mkt-muted)]/50 p-3">
        <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--mkt-muted)]">
          Selryn&rsquo;s assessment · an estimate, not a fact
        </p>
        <dl className="mt-2 grid grid-cols-2 gap-3 text-[12.5px]">
          <div>
            <dt className="text-[11px] text-[var(--mkt-muted)]">Readiness</dt>
            <dd className="font-medium text-[var(--mkt-ink)]">{top.readiness}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-[var(--mkt-muted)]">Timeline</dt>
            <dd className="font-medium text-[var(--mkt-ink)]">{top.timeline}</dd>
          </div>
        </dl>
      </Line>
    </div>
  );
}

function What({ run, ticks, at }: { run: SampleRun; ticks: Tick[]; at: number }) {
  const n = shown(ticks, at, "recommend");
  const { top } = run;
  return (
    <div>
      <BuyerHeader run={run} />
      <dl className="mt-4 grid gap-3 sm:grid-cols-2">
        <Line on={n > 0}>
          <dt className="text-[11px] text-[var(--mkt-muted)]">Contact</dt>
          <dd className="text-[13.5px] font-medium text-[var(--mkt-ink)]">{top.contact}</dd>
          <dd className="text-[11.5px] leading-snug text-[var(--mkt-muted)]">{top.contactReason}</dd>
        </Line>
        <Line on={n > 1}>
          <dt className="text-[11px] text-[var(--mkt-muted)]">Timing</dt>
          <dd className="text-[13.5px] font-medium text-[var(--mkt-ink)]">{top.timing}</dd>
          <dd className="text-[11.5px] leading-snug text-[var(--mkt-muted)]">{top.timingDetail}</dd>
        </Line>
      </dl>
      <Line on={n > 2} className="mt-3">
        <p className="text-[13px] leading-snug text-[var(--mkt-ink)]">{top.action}</p>
      </Line>
      <Line on={n > 3} className="mt-2">
        <p className="text-[12px] leading-snug text-[var(--mkt-muted)]">
          <span className="font-medium text-[var(--mkt-ink)]">Reasoning: </span>
          {top.angle}
        </p>
      </Line>
      <div className="mt-3 rounded-xl bg-[var(--mkt-surface-2)] p-3.5">
        <Line on={n > 4}>
          <p className="text-[10.5px] text-[var(--mkt-muted)]">Personalized opening · template draft</p>
          <p className="mt-0.5 text-[13px] font-medium text-[var(--mkt-ink)]">{top.subject}</p>
        </Line>
        {top.draftLines.map((l, i) => (
          <Line key={`${i}-${l}`} on={n > 5 + i} className="mt-1.5">
            <p className="text-[12.5px] leading-snug text-[var(--mkt-ink)]">{l}</p>
          </Line>
        ))}
      </div>
      <Line on={n > 5 + top.draftLines.length} className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <span className="rounded-full bg-[var(--mkt-brand)] px-3 py-1 text-[12px] font-medium text-white">
          Waiting for your approval
        </span>
        <span className="text-[11.5px] text-[var(--mkt-muted)]">Nothing is sent until you approve it.</span>
      </Line>
    </div>
  );
}

/**
 * The product window. With `only`, it plays one stage on its own, which is how
 * the Product page shows each capability.
 */
export function AgentStage({ run, only }: { run: SampleRun; only?: StageId }) {
  const ticks = useMemo(() => {
    const all = buildTicks(lineCounts(run));
    return only ? all.filter((t) => STEPS[t.step].stage === only) : all;
  }, [run, only]);
  const { ref, at, playing, canPlay, toggle, seek } = useReplay<HTMLElement>(ticks);
  const step = ticks[at].step;
  const stage = STEPS[step].stage;
  const finished = at === ticks.length - 1;
  const stages = only ? STAGES.filter((s) => s.id === only) : STAGES;

  // Picking a stage replays it; with motion reduced it is shown complete.
  const pick = (id: StageId) => seek(canPlay ? stageStart(ticks, id) : stageEnd(ticks, id), true);

  const panel = (id: StageId) =>
    id === "who" ? (
      <Who run={run} ticks={ticks} at={at} animate={playing} />
    ) : id === "why" ? (
      <Why run={run} ticks={ticks} at={at} />
    ) : (
      <What run={run} ticks={ticks} at={at} />
    );

  return (
    <figure ref={ref} className="min-w-0 text-left">
      {!only && (
        <div role="tablist" aria-label="What Selryn works out" className="mb-3 grid grid-cols-3 gap-2">
          {STAGES.map((s) => {
            const on = s.id === stage;
            return (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => pick(s.id)}
                className={`rounded-xl border px-3 py-2.5 text-left font-mono text-[10px] uppercase tracking-[0.12em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mkt-brand)] sm:text-[11.5px] ${
                  on
                    ? "border-[var(--mkt-brand)] bg-[var(--mkt-surface)] text-[var(--mkt-brand-deep)]"
                    : "border-[var(--mkt-line)] bg-[var(--mkt-surface-2)]/60 text-[var(--mkt-muted)] hover:border-[var(--mkt-muted)]/40"
                }`}
              >
                {s.label}
              </button>
            );
          })}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-[var(--mkt-line)] bg-[var(--mkt-surface)] shadow-[var(--mkt-shadow-panel)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--mkt-line)] bg-[var(--mkt-surface-2)] px-4 py-2">
          <SampleBadge />
          {canPlay && (
            <ReplayControls playing={playing} onToggle={toggle} onReplay={() => seek(0, true)} />
          )}
        </div>
        <div className="flex items-center gap-2.5 border-b border-[var(--mkt-line)] px-4 py-3">
          <StepMark state={finished ? "done" : "running"} />
          <p className="min-w-0 flex-1 text-[13px] font-medium text-[var(--mkt-ink)]">
            {finished
              ? only && only !== "what"
                ? "Ready"
                : "Prepared. Waiting for you"
              : STEPS[step].label}
          </p>
          {/* A single capability is a slice of the workflow, so no step count. */}
          {!only && (
            <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--mkt-muted)]">
              {step + 1}/{STEPS.length}
            </span>
          )}
        </div>
        <div className="h-[2px] bg-[var(--mkt-line)]" aria-hidden>
          <div
            className="h-full origin-left bg-[var(--mkt-brand)] transition-transform duration-500 ease-out motion-reduce:transition-none"
            style={{ transform: `scaleX(${at / (ticks.length - 1)})` }}
          />
        </div>
        {/* Stages share one cell, so the window is as tall as the tallest and
            the page never moves while it plays. */}
        <div className="grid p-4 sm:p-5">
          {stages.map((s) => (
            <div
              key={s.id}
              role={only ? undefined : "tabpanel"}
              aria-label={s.label}
              className={`col-start-1 row-start-1 min-w-0 transition-[opacity,visibility] duration-500 motion-reduce:transition-none ${
                s.id === stage ? "visible opacity-100" : "invisible opacity-0"
              }`}
            >
              {panel(s.id)}
            </div>
          ))}
        </div>
      </div>
    </figure>
  );
}
