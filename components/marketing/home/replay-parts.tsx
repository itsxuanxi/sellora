"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Check, Loader2, Pause, Play, RotateCcw } from "lucide-react";

/** Small pieces shared by the replay's two views. */

/** One result line. It keeps its space while hidden, so nothing jumps. */
export function Line({ on, className = "", children }: { on: boolean; className?: string; children: ReactNode }) {
  return (
    <div
      className={`transition-[opacity,transform] duration-500 ease-out motion-reduce:transition-none ${
        on ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0"
      } ${className}`}
      aria-hidden={!on}
    >
      {children}
    </div>
  );
}

/** Counts up to a score once it appears. Plain timers, with the true value last. */
export function CountUp({ value, on, animate }: { value: number; on: boolean; animate: boolean }) {
  const [n, setN] = useState(value);
  useEffect(() => {
    if (!on || !animate) {
      setN(value);
      return;
    }
    const frames = 10;
    let i = 0;
    setN(0);
    const t = setInterval(() => {
      i++;
      setN(Math.round((value * i) / frames));
      if (i >= frames) clearInterval(t);
    }, 40);
    return () => clearInterval(t);
  }, [value, on, animate]);
  return <>{on ? n : "–"}</>;
}

export function StepMark({ state }: { state: "done" | "running" | "waiting" }) {
  if (state === "done")
    return (
      <span className="grid size-5 shrink-0 place-items-center rounded-full bg-[var(--mkt-success)] text-white">
        <Check className="size-3" aria-label="Done" />
      </span>
    );
  if (state === "running")
    return (
      <Loader2 className="size-5 shrink-0 animate-spin text-[var(--mkt-brand)] motion-reduce:animate-none" aria-label="Running" />
    );
  return <span className="size-5 shrink-0 rounded-full border border-[var(--mkt-line)]" aria-label="Waiting" />;
}

const CONTROL =
  "inline-flex items-center gap-1.5 rounded-full border border-[var(--mkt-line)] bg-[var(--mkt-surface)] px-3 py-1 text-[12px] font-medium text-[var(--mkt-ink)] transition-colors hover:border-[var(--mkt-brand)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mkt-brand)]";

export function ReplayControls({
  playing,
  onToggle,
  onReplay,
}: {
  playing: boolean;
  onToggle: () => void;
  onReplay: () => void;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <button type="button" onClick={onToggle} className={CONTROL}>
        {playing ? <Pause className="size-3" aria-hidden /> : <Play className="size-3" aria-hidden />}
        {playing ? "Pause" : "Play"}
      </button>
      <button type="button" onClick={onReplay} className={CONTROL}>
        <RotateCcw className="size-3" aria-hidden />
        Replay
      </button>
    </div>
  );
}

export function SampleBadge() {
  return (
    <span className="rounded bg-[var(--mkt-warn)]/15 px-2 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.06em] text-[var(--mkt-warn-ink)] sm:text-[10px] sm:tracking-[0.12em]">
      Sample data · simulated replay
    </span>
  );
}
