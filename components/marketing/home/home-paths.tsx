import { ArrowRight } from "lucide-react";
import { Link } from "@/lib/i18n/navigation";
import { Section } from "@/components/marketing/section";

const PATHS = [
  { title: "Who to contact", body: "Your prospects and clients, ranked by dated signals.", href: "/product#prioritization" },
  { title: "Why now", body: "The evidence, its source and date, with facts kept apart from estimates.", href: "/product#intelligence" },
  { title: "What to do next", body: "A recommended action, its reason and an opening message you approve.", href: "/product#recommendations" },
];

export function HomePaths() {
  return (
    <Section className="bg-[var(--mkt-page)]">
      <p className="max-w-2xl text-balance text-2xl font-medium leading-snug tracking-tight text-[var(--mkt-ink)] sm:text-[1.9rem]">
        Not another CRM, and not a chatbot. One ranked list for small growth agencies that
        sell proposals to B2B tech and SaaS companies, with the reason beside every name.
      </p>
      <div className="mt-14 grid gap-10 md:grid-cols-3">
        {PATHS.map((p) => (
          <Link
            key={p.title}
            href={p.href}
            className="group border-t border-[var(--mkt-line)] pt-5 transition-colors hover:border-[var(--mkt-brand)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mkt-brand)]"
          >
            <h2 className="flex items-center gap-2 text-lg font-medium text-[var(--mkt-ink)]">
              {p.title}
              <ArrowRight className="size-4 text-[var(--mkt-brand)] transition-transform group-hover:translate-x-1" aria-hidden />
            </h2>
            <p className="mt-2 text-[14.5px] leading-relaxed text-[var(--mkt-muted)]">{p.body}</p>
          </Link>
        ))}
      </div>
    </Section>
  );
}
