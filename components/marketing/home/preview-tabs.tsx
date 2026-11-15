"use client";

import { useEffect, useState, type ReactNode } from "react";

/**
 * Three-tab strip for the hero's product window.
 *
 * Panels arrive already rendered by the server, so every one is in the HTML
 * and the first is visible without any script. Rotation uses a plain timer,
 * not requestAnimationFrame, so it still advances in throttled tabs; it
 * pauses on hover and focus, stops for good once the visitor picks a tab, and
 * never starts under reduced motion.
 */
export function PreviewTabs({
  tabs,
  intervalMs = 6500,
}: {
  tabs: { id: string; label: string; panel: ReactNode }[];
  intervalMs?: number;
}) {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [manual, setManual] = useState(false);
  const [reduced, setReduced] = useState(true);

  useEffect(() => {
    setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);

  const running = !paused && !manual && !reduced;

  useEffect(() => {
    if (!running) return;
    const t = setTimeout(() => setActive((a) => (a + 1) % tabs.length), intervalMs);
    return () => clearTimeout(t);
  }, [running, active, tabs.length, intervalMs]);

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div role="tablist" aria-label="What Selryn shows" className="grid grid-cols-3 gap-2 sm:gap-3">
        {tabs.map((t, i) => {
          const on = i === active;
          return (
            <button
              key={t.id}
              role="tab"
              id={`preview-tab-${t.id}`}
              aria-selected={on}
              aria-controls={`preview-panel-${t.id}`}
              type="button"
              onClick={() => {
                setActive(i);
                setManual(true);
              }}
              className={`rounded-xl border px-3 py-3 text-left lg:py-5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mkt-brand)] sm:px-5 ${
                on
                  ? "border-[var(--mkt-brand)] bg-[var(--mkt-surface)]"
                  : "border-[var(--mkt-line)] bg-[var(--mkt-surface-2)]/60 hover:border-[var(--mkt-muted)]/40"
              }`}
            >
              <span
                className={`block font-mono text-[10px] uppercase tracking-[0.14em] sm:text-[11.5px] lg:text-[13px] ${
                  on ? "text-[var(--mkt-brand-deep)]" : "text-[var(--mkt-muted)]"
                }`}
              >
                {t.label}
              </span>
              <span className="mt-3 block h-[3px] overflow-hidden rounded-full bg-[var(--mkt-line)]">
                {on && (
                  <span
                    key={`${active}-${running}`}
                    className="block h-full rounded-full bg-[var(--mkt-brand)]"
                    style={{
                      width: running ? "100%" : manual || reduced ? "100%" : "40%",
                      transition: running ? `width ${intervalMs}ms linear` : "none",
                    }}
                    ref={(el) => {
                      // Start from zero, then let the CSS transition run.
                      if (el && running) {
                        el.style.width = "0%";
                        void el.offsetWidth;
                        el.style.width = "100%";
                      }
                    }}
                  />
                )}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-3 sm:mt-4">
        {tabs.map((t, i) => (
          <div
            key={t.id}
            role="tabpanel"
            id={`preview-panel-${t.id}`}
            aria-labelledby={`preview-tab-${t.id}`}
            hidden={i !== active}
          >
            {t.panel}
          </div>
        ))}
      </div>
    </div>
  );
}
