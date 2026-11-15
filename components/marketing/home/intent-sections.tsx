import { Section } from "@/components/marketing/section";
import { groupedIntegrationClaims } from "@/lib/marketing/capabilities";

/**
 * Screen 2: what it does, and why the output can be trusted — one section.
 *
 * It used to be four (how it works, evidence, sources, then pricing). The
 * argument is the same three questions and one promise, so it is said once:
 * three columns, then the rules Selryn holds itself to, then an honest line
 * about what is connected. Plain server-rendered content.
 */

const QUESTIONS = [
  {
    name: "Buyer Intent",
    question: "Who is showing real intent, and why?",
    body: "A 0–100 score where every point traces to a dated, sourced signal — observed facts kept apart from inferences.",
  },
  {
    name: "Discovery",
    question: "Who are the right buyers?",
    body: "Check companies against your ICP and see who likely decides. Imported or synced, never invented.",
  },
  {
    name: "Next Action",
    question: "What should we do next?",
    body: "Who to contact, why now, and a draft you edit and approve. Nothing sends on its own.",
  },
];

const RULES = [
  "No invented contacts, budgets or timelines",
  "A score prioritises; it is never a probability of buying",
  "Sample data is labelled wherever it appears",
];

export function HowItWorks() {
  const live = groupedIntegrationClaims()
    .filter((g) => g.status === "available")
    .flatMap((g) => g.items.map((i) => i.name));

  return (
    <Section id="how-it-works" className="bg-[var(--mkt-page)]">
      <h2 className="max-w-2xl text-balance text-3xl font-medium leading-[1.12] tracking-tight text-[var(--mkt-ink)] sm:text-4xl md:text-[2.7rem]">
        Three questions. Answered with evidence.
      </h2>

      <div className="mt-12 grid gap-px overflow-hidden rounded-2xl border border-[var(--mkt-line)] bg-[var(--mkt-line)] md:grid-cols-3">
        {QUESTIONS.map((q, i) => (
          <article key={q.name} className="bg-[var(--mkt-surface)] p-7 sm:p-8">
            <p className="font-mono text-xs text-[var(--mkt-brand-deep)]">0{i + 1}</p>
            <h3 className="mt-3 text-xl font-medium tracking-tight text-[var(--mkt-ink)]">{q.name}</h3>
            <p className="mt-1 text-[15px] text-[var(--mkt-muted)]">{q.question}</p>
            <p className="mt-4 text-[14.5px] leading-relaxed text-[var(--mkt-ink)]">{q.body}</p>
          </article>
        ))}
      </div>

      <ul className="mt-8 flex flex-col gap-x-8 gap-y-2 text-[14px] text-[var(--mkt-ink)] sm:flex-row sm:flex-wrap">
        {RULES.map((t) => (
          <li key={t} className="flex gap-2.5">
            <span className="text-[var(--mkt-success)]" aria-hidden>
              ✓
            </span>
            {t}
          </li>
        ))}
      </ul>

      <p className="mt-6 max-w-3xl text-[13.5px] leading-relaxed text-[var(--mkt-muted)]">
        Works with what you bring: {live.join(", ")}. Live job-board, funding and
        technographic feeds are not connected yet.
      </p>
    </Section>
  );
}
