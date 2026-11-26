import { Section } from "@/components/marketing/section";
import { ReplayNote, WorkflowReplay } from "@/components/marketing/home/agent-views";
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
    name: "Who first",
    question: "Who is worth my time today?",
    body: "Your contacts and target companies, ranked from 0 to 100 by real, dated signals. A score tells you where to look first.",
  },
  {
    name: "Why now",
    question: "What is the reason?",
    body: "Every ranking shows its proof: what happened, when, and where it came from. Facts are kept apart from estimates.",
  },
  {
    name: "What to say",
    question: "What do I say first?",
    body: "A contact, a timing and an opening line drafted from that evidence. You review it, and nothing is sent without you.",
  },
];

const RULES = [
  "Nothing made up: no guessed contacts, budgets or timelines",
  "A score tells you where to look first. It is never a probability of buying",
  "Sample data is always labelled",
];

export function HowItWorks() {
  const live = groupedIntegrationClaims()
    .filter((g) => g.status === "available")
    .flatMap((g) => g.items.map((i) => i.name));

  return (
    <Section id="how-it-works" className="bg-[var(--mkt-page)]">
      <h2 className="max-w-2xl text-balance text-3xl font-medium leading-[1.12] tracking-tight text-[var(--mkt-ink)] sm:text-4xl md:text-[2.7rem]">
        Spend your calls on the right people.
      </h2>

      <p className="mt-4 max-w-xl text-[15.5px] leading-relaxed text-[var(--mkt-muted)]">
        Nine steps, from your list to a draft that waits for you.
      </p>

      <div className="mt-10">
        <WorkflowReplay />
        <ReplayNote className="mt-3 max-w-3xl" />
      </div>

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
        Starts from what you bring: {live.join(", ")}. No list yet? Describe
        your ideal customer and begin with companies that fit. Live job-board,
        funding and technographic feeds are not connected yet.
      </p>
    </Section>
  );
}
