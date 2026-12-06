"use client";

import { useEffect, useState } from "react";
import { Check, Loader2, Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ReplayStep } from "@/lib/intent/overview";

const STEP_MS = 900;

/**
 * Sample mode only: walks through how the ranking on screen was built. It is
 * a replay of results already computed, and says so. It runs once, can be
 * paused or replayed, and is complete at once without script or with reduced
 * motion.
 */
export function WorkspaceReplay({ steps }: { steps: ReplayStep[] }) {
  const end = steps.length;
  const [done, setDone] = useState(end);
  const [playing, setPlaying] = useState(false);
  const [canPlay, setCanPlay] = useState(false);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setCanPlay(!reduced);
    if (reduced) return;
    setDone(0);
    setPlaying(true);
  }, []);

  useEffect(() => {
    if (!playing || done >= end) return;
    const t = setTimeout(() => setDone((d) => d + 1), STEP_MS);
    return () => clearTimeout(t);
  }, [playing, done, end]);

  const finished = done >= end;
  const replay = () => {
    setDone(0);
    setPlaying(true);
  };

  return (
    <section aria-label="How this ranking was built" className="overflow-hidden rounded-2xl border border-border/70 bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-4 py-2.5 sm:px-5">
        <p className="text-sm font-medium">
          How this ranking was built{" "}
          <span className="font-normal text-muted-foreground">· sample data, replay of results already computed</span>
        </p>
        {canPlay && (
          <div className="flex gap-1.5">
            {!finished && (
              <Button size="sm" variant="outline" onClick={() => setPlaying((p) => !p)}>
                {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
                {playing ? "Pause" : "Play"}
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={replay}>
              <RotateCcw className="size-3.5" />
              Replay
            </Button>
          </div>
        )}
      </div>
      <ol className="px-4 py-2 sm:px-5">
        {steps.map((s, i) => {
          const state = i < done ? "done" : i === done ? "running" : "waiting";
          return (
            <li key={s.label} className="grid grid-cols-[1rem_minmax(0,1fr)] items-start gap-x-3 py-1.5 text-[13px] md:grid-cols-[1rem_minmax(0,2fr)_minmax(0,3fr)]">
              {state === "done" ? (
                <Check className="mt-0.5 size-4 text-emerald-600" aria-label="Done" />
              ) : state === "running" ? (
                <Loader2 className="mt-0.5 size-4 animate-spin text-primary motion-reduce:animate-none" aria-label="Running" />
              ) : (
                <span className="mt-1 size-3 rounded-full border border-border" aria-label="Waiting" />
              )}
              <span className={state === "waiting" ? "text-muted-foreground" : "font-medium"}>{s.label}</span>
              <span
                className={`col-start-2 text-muted-foreground transition-opacity duration-500 md:col-start-3 ${
                  state === "done" ? "opacity-100" : "opacity-0"
                }`}
                aria-hidden={state !== "done"}
              >
                {s.result}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
