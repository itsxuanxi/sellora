import { Check } from "lucide-react";
import { Section } from "@/components/marketing/section";
import { CapabilityReplay, ReplayNote } from "@/components/marketing/home/agent-views";
import { CAPABILITIES } from "@/components/marketing/home/capabilities-data";

export function Capabilities() {
  return (
    <>
      <div className="px-5 pb-14 pt-36 md:px-8 md:pt-44">
        <div className="mx-auto max-w-6xl">
          <h1 className="max-w-3xl text-balance text-[2.5rem] font-medium leading-[1.05] tracking-[-0.03em] text-[var(--mkt-ink)] sm:text-[3.4rem]">
            Who to contact. Why now. What to do next.
          </h1>
          <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-[var(--mkt-muted)]">
            Identify high-intent buyers, understand why they matter now, and know what to do next.
          </p>
          <ReplayNote className="mt-6 max-w-2xl" />
        </div>
      </div>

      {CAPABILITIES.map((c) => (
        <Section key={c.id} id={c.id} className="bg-[var(--mkt-page)]">
          <div className="grid items-start gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--mkt-brand-deep)]">
                {c.question}
              </p>
              <h2 className="mt-4 text-3xl font-medium leading-[1.12] tracking-tight text-[var(--mkt-ink)] sm:text-[2.4rem]">
                {c.name}
              </h2>
              <ul className="mt-8 space-y-3.5">
                {c.points.map((p) => (
                  <li key={p} className="flex gap-3 text-[15.5px] leading-snug text-[var(--mkt-ink)]">
                    <Check className="mt-0.5 size-4 shrink-0 text-[var(--mkt-brand)]" aria-hidden />
                    {p}
                  </li>
                ))}
              </ul>
            </div>
            <CapabilityReplay stage={c.stage} />
          </div>
        </Section>
      ))}
    </>
  );
}
