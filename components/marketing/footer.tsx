import { getTranslations } from "next-intl/server";
import { Logo } from "@/components/logo";
import { LanguageSwitcher } from "@/components/marketing/language-switcher";
import { Link } from "@/lib/i18n/navigation";

/**
 * Minimal footer on the warm-white surface. The redesign puts everything a
 * visitor needs into three screens, so this is navigation of last resort.
 */
/**
 * Keys rather than words. The href stays here because it is structure; the
 * label moves to the dictionary because it is copy, and the two change for
 * different reasons.
 */
const LINKS = [
  { key: "product", href: "/#how-it-works" },
  { key: "tryDemo", href: "/demo" },
  { key: "bookDemo", href: "/request-demo" },
  { key: "pricing", href: "/#pricing" },
  // Was "/#how-it-works", a marketing section with a one-paragraph note at the
  // bottom of it. A buyer following a link labelled Security expects a page
  // about security, and procurement expects to be able to send it to someone.
  { key: "security", href: "/security" },
  { key: "privacy", href: "/privacy" },
  { key: "terms", href: "/terms" },
  // Points at the form rather than a mailbox: the form routes somewhere and
  // asks the questions that make a reply useful. There is no brand mailbox
  // yet, and inventing hello@ would be a mailbox nobody reads.
  { key: "contact", href: "/request-demo" },
] as const;

export async function MarketingFooter() {
  const t = await getTranslations("footer");

  return (
    <footer className="border-t border-[var(--mkt-line)] bg-[var(--mkt-page)] px-5 py-10 md:px-8">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
        <Logo />

        <nav aria-label={t("navLabel")}>
          <ul className="flex flex-wrap gap-x-6 gap-y-2">
            {LINKS.map((l) => (
              <li key={l.key}>
                <Link
                  href={l.href}
                  className="rounded text-sm text-[var(--mkt-muted)] transition-colors hover:text-[var(--mkt-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mkt-brand)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--mkt-page)]"
                >
                  {t(l.key)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex flex-col gap-3 sm:items-end">
          <LanguageSwitcher />
          <span className="text-xs text-[var(--mkt-muted)]">
            {t("rights", { year: new Date().getFullYear() })}
          </span>
        </div>
      </div>
    </footer>
  );
}
