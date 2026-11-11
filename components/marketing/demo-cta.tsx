"use client";

import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

/**
 * The nav's "Book a demo" link.
 *
 * It was the bar's only filled button, which made booking a call the primary
 * action for a product whose free plan needs no card and no call. A visitor
 * ready to try it had to find the pricing section to do so. It is a text
 * link now, beside the other secondary actions, and the filled button is
 * "Start free".
 *
 * Still a client component so it can read the pathname: on /request-demo the
 * link that would take you there is the one you already used, and leaving it
 * looking untaken makes the nav disagree with the page. It stays a link
 * rather than becoming inert text, so a visitor who has scrolled into the
 * page still has a way back to the top of the form.
 */
export function NavDemoCta({ className }: { className?: string }) {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const active = pathname === "/request-demo";

  return (
    <Link
      href="/request-demo"
      aria-current={active ? "page" : undefined}
      className={cn(
        "hidden rounded px-2 py-1 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mkt-brand)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--mkt-page)] md:block",
        active
          ? "text-[var(--mkt-brand-deep)]"
          : "text-[var(--mkt-muted)] hover:text-[var(--mkt-ink)]",
        className
      )}
    >
      {t("bookDemo")}
    </Link>
  );
}
