import { Section } from "@/components/marketing/section";
import { ReplayNote, WorkflowReplay } from "@/components/marketing/home/agent-views";
import { groupedIntegrationClaims } from "@/lib/marketing/capabilities";
import { DRAFTS_PER_RUN } from "@/lib/intent/limits";

/**
 * The eight steps, running, followed by the honest boundary: what starts them,
 * where they stop and what is connected today.
 */

const BOUNDARIES = [
  {
    name: "When it runs",
    body: `After you import signals, and once a day, when changed scores are updated. Up to ${DRAFTS_PER_RUN} new drafts per run. “Suggest only” turns automatic drafting off.`,
  },
  {
    name: "Where it stops",
    body: "You approve, edit or reject each message. If a contact or email is missing, it asks you for it and never guesses.",
  },
  {
    name: "What it will not do",
    body: "It does not invent contacts, budgets, timelines or signals. A score tells you where to look first. It is never a probability of buying.",
  },
];

export function HowItWorks() {
  const live = groupedIntegrationClaims()
    .filter((g) => g.status === "available")
    .flatMap((g) => g.items.map((i) => i.name));

  return (
    <>
      <div className="px-5 pb-20 pt-36 md:px-8 md:pt-44">
        <div className="mx-auto max-w-5xl">
          <h1 className="max-w-3xl text-balance text-[2.5rem] font-medium leading-[1.05] tracking-[-0.03em] text-[var(--mkt-ink)] sm:text-[3.4rem]">
            From your prospect list to your next move.
          </h1>
          <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-[var(--mkt-muted)]">
            Eight steps run in order. The last one waits for you.
          </p>
          <div className="mt-12">
            <WorkflowReplay />
            <ReplayNote className="mt-4 max-w-3xl" />
          </div>
        </div>
      </div>

      <Section className="bg-[var(--mkt-page)]">
        <dl className="mx-auto grid max-w-5xl gap-10 md:grid-cols-3">
          {BOUNDARIES.map((b) => (
            <div key={b.name} className="border-t border-[var(--mkt-line)] pt-5">
              <dt className="text-lg font-medium text-[var(--mkt-ink)]">{b.name}</dt>
              <dd className="mt-2 text-[14.5px] leading-relaxed text-[var(--mkt-muted)]">{b.body}</dd>
            </div>
          ))}
        </dl>
        <p className="mx-auto mt-10 max-w-5xl text-[13.5px] leading-relaxed text-[var(--mkt-muted)]">
          Starts from what you bring: {live.join(", ")}. Live job-board, funding and
          technographic feeds are not connected yet.
        </p>
      </Section>
    </>
  );
}
