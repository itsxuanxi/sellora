"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { delayFor, type Tick } from "@/components/marketing/home/run-timeline";

/**
 * Plays the replay.
 *
 * The server renders the final tick, so everything is complete without script
 * and under reduced motion. Playback uses plain timers (animation frames stall
 * in background tabs), rests while the element is off screen, and can always
 * be paused — anything that moves on its own for this long has to be.
 */
export function useReplay<E extends HTMLElement>(ticks: Tick[]) {
  const last = ticks.length - 1;
  const [at, setAt] = useState(last);
  const [playing, setPlaying] = useState(false);
  const [canPlay, setCanPlay] = useState(false);
  // Assumed visible: where the observer never reports, the replay still runs.
  const [onScreen, setOnScreen] = useState(true);
  const ref = useRef<E>(null);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => {
      setCanPlay(!query.matches);
      setPlaying(!query.matches);
      setAt(query.matches ? last : 0);
    };
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, [last]);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting), {
      threshold: 0.15,
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!playing || !onScreen) return;
    const t = setTimeout(() => setAt((a) => (a >= last ? 0 : a + 1)), delayFor(ticks, at));
    return () => clearTimeout(t);
  }, [playing, onScreen, at, last, ticks]);

  const toggle = useCallback(() => setPlaying((p) => !p), []);
  /** Jump to a moment. With motion reduced it stays still there. */
  const seek = useCallback(
    (to: number, play: boolean) => {
      setAt(to);
      setPlaying(play && canPlay);
    },
    [canPlay]
  );

  return { ref, at, playing, canPlay, toggle, seek };
}
