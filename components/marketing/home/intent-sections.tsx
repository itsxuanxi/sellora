import { Section } from "@/components/marketing/section";
import {
  BasisPill,
  EvidenceRows,
  rankedSampleBuyers,
} from "@/components/marketing/home/intent-preview";
import { groupedIntegrationClaims } from "@/lib/marketing/capabilities";

/**
 * Screens 2–4: how it works, why the evidence can be trusted, and where the
 * data comes from. Plain server-rendered content — nothing here waits on a
 * script before it is visible.
 */

const QUESTIONS = [
  {
    n: "01",
    name: "Buyer Intent",
    question: "Who is showing genuine intent, and why?",
    primary: true,
    points: [
      "A 0–100 intent score with High, Medium and Low bands",
      "Every point traces to a dated signal, with its source and age",
      "Observed facts kept apart from Selryn's inferences",
      "ICP fit, timeline and readiness — only when evidence supports them",
      "A confidence level on every score",
    ],
  },
  {
    n: "02",
    name: "Buyer Discovery",
    question: "Who are the right potential buyers?",
    primary: false,
    points: [
      "Check companies against your ICP: industry, size, location",
      "See who is likely to decide, from titles you define",
      "Bring companies in by CSV or CRM sync — never invented",
    ],
  },
  {
    n: "03",
    name: "Next Best Action",
    question: "What should the team do next?",
    primary: false,
    points: [
      "Who to contact, why now, and when",
      "A draft built from the evidence — you edit and approve it",
      "Nothing is sent or changed without your say-so",
    ],
  },
];

export function ThreeQuestions() {
  return (
    <Section id="how-it-works" className="bg-[var(--mkt-page)]">
      <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-[var(--mkt-brand-deep)]">
        How it works
      </p>
      <h2 className="mt-4 max-w-2xl text-balance text-3xl font-medium leading-[1.12] tracking-tight text-[var(--mkt-ink)] sm:text-4xl md:text-[2.7rem]">
        Three questions. One place to answer them.
      </h2>
      <p className="mt-5 max-w-2xl text-pretty text-[16px] leading-relaxed text-[var(--mkt-muted)]">
        Selryn is not a CRM, a lead database or a cold-email robot. It is the
        layer that tells a sales team where to look first, and shows its work.
      </p>

      <div className="mt-12 grid gap-5 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]">
        {QUESTIONS.map((q) => (
          <article
            key={q.name}
            className={`rounded-2xl border border-[var(--mkt-line)] bg-[var(--mkt-surface)] p-6 shadow-[var(--mkt-shadow-card)] sm:p-8 ${
              q.primary ? "lg:row-span-2" : ""
            }`}
          >
            <p className="font-mono text-xs text-[var(--mkt-brand-deep)]">{q.n}</p>
            <h3 className="mt-3 text-xl font-medium tracking-tight text-[var(--mkt-ink)]">
              {q.name}
            </h3>
            <p className="mt-1 text-[15px] text-[var(--mkt-muted)]">{q.question}</p>
            <ul className="mt-5 space-y-2.5 text-[14.5px] leading-snug text-[var(--mkt-ink)]">
              {q.points.map((p) => (
                <li key={p} className="flex gap-3">
                  <span
                    className="mt-[7px] size-1.5 shrink-0 rounded-full bg-[var(--mkt-brand)]"
                    aria-hidden
                  />
                  {p}
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </Section>
  );
}

export function EvidenceSection() {
  const now = new Date();
  // Lumen Ridge is the sample company whose signals mix a fact with an
  // inference, which is the point of this section.
  const buyer = rankedSampleBuyers(now).find((b) => b.name === "Lumen Ridge Analytics")!;

  return (
    <Section className="bg-[var(--mkt-band)]">
      <div className="grid items-start gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-16">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-[var(--mkt-brand-deep)]">
            Evidence, not guesses
          </p>
          <h2 className="mt-4 text-balance text-3xl font-medium leading-[1.12] tracking-tight text-[var(--mkt-ink)] sm:text-4xl">
            Facts and inferences, kept apart.
          </h2>
          <p className="mt-5 text-pretty text-[16px] leading-relaxed text-[var(--mkt-muted)]">
            A funding announcement with a link is a fact. A guess that a
            company is comparing vendors, read from a few page visits, is an
            inference. Selryn labels which is which on every signal, and scores
            the second with less certainty.
          </p>
          <ul className="mt-8 space-y-3 text-[14.5px] text-[var(--mkt-ink)]">
            {[
              "No invented contacts, budgets, timelines or purchase intent",
              "A score is a way to prioritise, never a probability of buying",
              "Sample data is labelled as sample wherever it appears",
              "Nothing is sent, posted or changed without explicit approval",
            ].map((t) => (
              <li key={t} className="flex gap-3">
                <span className="mt-0.5 text-[var(--mkt-success)]" aria-hidden>
                  ✓
                </span>
                {t}
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl border border-[var(--mkt-line)] bg-[var(--mkt-surface)] p-5 shadow-[var(--mkt-shadow-panel)] sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-[15px] font-semibold text-[var(--mkt-ink)]">{buyer.name}</p>
              <p className="text-xs text-[var(--mkt-muted)]">
                Score {buyer.score} · {buyer.confidence} confidence — held down by one low-confidence inference
              </p>
            </div>
            <span className="rounded bg-[var(--mkt-warn)]/15 px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--mkt-warn-ink)]">
              Sample data
            </span>
          </div>
          <EvidenceRows buyer={buyer} now={now} />
          <p className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--mkt-line)] pt-3 text-xs text-[var(--mkt-muted)]">
            <BasisPill basis="observed" /> a dated record from a named source
            <BasisPill basis="inferred" /> derived by Selryn from other records
          </p>
        </div>
      </div>
    </Section>
  );
}

const STATUS_COPY = {
  available: "Available",
  needs_setup: "Needs setup",
  planned: "Planned",
} as const;

export function SourcesSection() {
  const groups = groupedIntegrationClaims();
  return (
    <Section id="data" className="bg-[var(--mkt-page)]">
      <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-[var(--mkt-brand-deep)]">
        Where the data comes from
      </p>
      <h2 className="mt-4 max-w-2xl text-balance text-3xl font-medium leading-[1.12] tracking-tight text-[var(--mkt-ink)] sm:text-4xl">
        Your data in. Honest about what is live.
      </h2>
      <p className="mt-5 max-w-2xl text-pretty text-[16px] leading-relaxed text-[var(--mkt-muted)]">
        Selryn scores the companies and signals you bring or sync. It does not
        scrape, buy lists or simulate demand. Live job-board, funding and
        technographic feeds are not connected yet, and the list below says so.
      </p>

      <div className="mt-10 grid gap-5 sm:grid-cols-3">
        {groups.map((g) => (
          <div
            key={g.status}
            className="rounded-2xl border border-[var(--mkt-line)] bg-[var(--mkt-surface)] p-5"
          >
            <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-[var(--mkt-muted)]">
              {STATUS_COPY[g.status as keyof typeof STATUS_COPY] ?? g.status}
            </p>
            <ul className="mt-3 space-y-1.5 text-[14.5px] text-[var(--mkt-ink)]">
              {g.items.map((i) => (
                <li key={i.name}>{i.name}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Section>
  );
}
