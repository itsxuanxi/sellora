import { Section } from "@/components/marketing/section";
import { IntentPreview } from "@/components/marketing/home/intent-preview";
import { DRAFTS_PER_RUN } from "@/lib/intent/limits";

/**
 * What runs on its own, and where it stops. Each step is something the
 * import or the daily preparation does today.
 */

const STEPS = [
  {
    name: "Reads your signals",
    body: "Import a signal list. Each company is matched, repeats are skipped, and every signal keeps its date and source.",
  },
  {
    name: "Keeps the ranking current",
    body: "Companies are scored on import. Once a day, scores that have changed as evidence ages are updated.",
  },
  {
    name: "Checks and drafts",
    body: "It looks for a current reason, a sourced fact, a contact, an email and fit. With a contact and email on file, a buyer at medium intent or higher gets a draft.",
  },
  {
    name: "Stops for you",
    body: "You approve, edit or reject. If a contact or email is missing, it asks you for it and never guesses.",
  },
];

export function Pipeline() {
  return (
    <Section id="automation" className="bg-[var(--mkt-surface-2)]">
      <h2 className="max-w-2xl text-balance text-3xl font-medium leading-[1.12] tracking-tight text-[var(--mkt-ink)] sm:text-4xl md:text-[2.7rem]">
        The prep runs on its own. The call stays yours.
      </h2>

      <ol className="mt-12 grid gap-px overflow-hidden rounded-2xl border border-[var(--mkt-line)] bg-[var(--mkt-line)] sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((s, i) => (
          <li key={s.name} className="bg-[var(--mkt-surface)] p-7">
            <p className="font-mono text-xs text-[var(--mkt-brand-deep)]">0{i + 1}</p>
            <h3 className="mt-3 text-lg font-medium tracking-tight text-[var(--mkt-ink)]">{s.name}</h3>
            <p className="mt-3 text-[14.5px] leading-relaxed text-[var(--mkt-muted)]">{s.body}</p>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-[13.5px] text-[var(--mkt-muted)]">
        Up to {DRAFTS_PER_RUN} new drafts per run. Choose &ldquo;Suggest only&rdquo; to turn automatic drafting off.
      </p>

      <div className="mx-auto mt-14 max-w-3xl">
        <IntentPreview />
      </div>
    </Section>
  );
}
