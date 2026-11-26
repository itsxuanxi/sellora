"use client";

import { useEffect, useState } from "react";
import { AlertCircle, Check } from "lucide-react";
import type { SampleBrief } from "@/components/marketing/home/brief-sample";

/**
 * Plays the preparation of one brief, step by step.
 *
 * The server renders the finished brief, so it is complete without script and
 * under reduced motion. Steps advance on plain timers (not animation frames,
 * which stall in background tabs), and hidden parts keep their space so the
 * hero never jumps.
 */

const STEP_MS = 800;
const HOLD_MS = 5000;

const STATUS = {
  read: "Reading dated signals",
  score: "Scoring the evidence",
  check: "Checking what is missing",
  draft: "Drafting the next step",
  done: "Prepared. Waiting for you",
};

export function BriefPlayer({ brief }: { brief: SampleBrief }) {
  const signals = brief.evidence.length;
  // 1..signals: one signal read per step, then score, checks, draft, done.
  const SCORE = signals + 1;
  const CHECK = signals + 2;
  const DRAFT = signals + 3;
  const DONE = signals + 4;
  const [step, setStep] = useState(DONE);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setPlaying(true);
    setStep(0);
  }, []);

  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(
      () => setStep((s) => (s >= DONE ? 0 : s + 1)),
      step >= DONE ? HOLD_MS : STEP_MS
    );
    return () => clearTimeout(t);
  }, [playing, step, DONE]);

  const status =
    step >= DONE ? STATUS.done : step >= DRAFT ? STATUS.draft : step >= CHECK ? STATUS.check : step >= SCORE ? STATUS.score : STATUS.read;
  const show = (visible: boolean) =>
    `transition-opacity duration-500 ${visible ? "opacity-100" : "opacity-0"}`;
  const passed = brief.checks.filter((c) => c.passed).length;

  return (
    <figure className="grid items-start gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-4">
      <ul className="grid gap-2 sm:pt-8">
        {brief.evidence.map((e, i) => (
          <li
            key={e.title}
            className={`rounded-xl border bg-[var(--mkt-surface)] p-3.5 shadow-sm transition-colors duration-500 ${
              step > i ? "border-[var(--mkt-success)]/40" : "border-[var(--mkt-line)]"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <p className="text-[13px] font-medium leading-snug text-[var(--mkt-ink)]">{e.label}</p>
              <span
                className={`grid size-5 shrink-0 place-items-center rounded-full bg-[var(--mkt-success)] text-white ${show(step > i)}`}
                aria-hidden
              >
                <Check className="size-3" />
              </span>
            </div>
            <p className="mt-1.5 text-[11.5px] leading-snug text-[var(--mkt-muted)]">{e.title}</p>
            <p className="mt-2 font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--mkt-muted)]">
              {e.basis === "observed" ? "fact" : "estimate"} · {e.when}
            </p>
          </li>
        ))}
      </ul>

      <div className="overflow-hidden rounded-2xl border border-[var(--mkt-line)] bg-[var(--mkt-surface)] p-5 shadow-[var(--mkt-shadow-panel)] sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-[var(--mkt-ink)]">Buyer brief</span>
          <span className="rounded bg-[var(--mkt-warn)]/15 px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--mkt-warn-ink)]">
            Sample data
          </span>
        </div>
        <p className="mt-4 text-[22px] font-semibold leading-tight text-[var(--mkt-ink)]">{brief.name}</p>
        <p className="mt-1 text-xs text-[var(--mkt-muted)]">{brief.meta}</p>

        <table className={`mt-4 w-full text-[12.5px] ${show(step >= SCORE)}`}>
          <tbody className="divide-y divide-[var(--mkt-line)] border-y border-[var(--mkt-line)]">
            {brief.lines.map((l, i) => (
              <tr key={`${l.label}-${i}`}>
                <td className="py-1.5 pr-3 text-[var(--mkt-muted)]">{l.label}</td>
                <td className="py-1.5 text-right tabular-nums text-[var(--mkt-ink)]">
                  {l.points > 0 ? `+${l.points}` : l.points}
                </td>
              </tr>
            ))}
            <tr>
              <th scope="row" className="py-2 pr-3 text-left font-medium text-[var(--mkt-ink)]">
                {brief.band} · {brief.confidence} confidence
              </th>
              <td className="py-2 text-right text-lg font-semibold tabular-nums text-[var(--mkt-ink)]">{brief.score}</td>
            </tr>
          </tbody>
        </table>

        <p
          className="mt-4 flex items-center gap-2.5 rounded-xl bg-[var(--mkt-ink)] px-4 py-3 text-[13px] font-medium text-[var(--mkt-page)]"
          aria-hidden={playing}
        >
          <span
            className={`size-2 shrink-0 rounded-full ${step >= DONE ? "bg-emerald-400" : "animate-pulse bg-[var(--mkt-warn)]"}`}
          />
          {status}
        </p>

        <div className={`mt-4 ${show(step >= CHECK)}`}>
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--mkt-muted)]">
            Checks · {passed} of {brief.checks.length} passed
          </p>
          <ul className="mt-2 grid gap-1">
            {brief.checks.map((c) => (
              <li key={c.key} className="flex items-center gap-2 text-[12.5px] text-[var(--mkt-ink)]">
                {c.passed ? (
                  <Check className="size-3.5 text-[var(--mkt-success)]" aria-label="Passed" />
                ) : (
                  <AlertCircle className="size-3.5 text-[var(--mkt-warn-ink)]" aria-label="Open" />
                )}
                {c.label}
              </li>
            ))}
          </ul>
        </div>

        <div className={`mt-4 rounded-xl bg-[var(--mkt-surface-2)] p-3.5 ${show(step >= DRAFT)}`}>
          <p className="text-[11px] text-[var(--mkt-muted)]">
            {brief.contact} · {brief.timing}
          </p>
          <p className="mt-1 text-[13px] leading-snug text-[var(--mkt-ink)]">{brief.action}</p>
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 border-t border-[var(--mkt-line)] pt-4">
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--mkt-muted)]">Your decision</span>
          <span
            className={`rounded-full px-3 py-1 text-[12px] font-medium transition-colors ${
              step >= DONE
                ? "bg-[var(--mkt-brand)] text-white"
                : "bg-[var(--mkt-surface-2)] text-[var(--mkt-muted)]"
            }`}
          >
            {step >= DONE ? "Ready to review" : "Preparing"}
          </span>
        </div>
      </div>

      <figcaption className="text-[12.5px] leading-relaxed text-[var(--mkt-muted)] sm:col-start-2">
        Prepared after each import and once a day. Nothing is sent until you approve it.
      </figcaption>
    </figure>
  );
}
