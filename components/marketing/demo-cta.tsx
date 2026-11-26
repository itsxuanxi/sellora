"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import { Link, usePathname } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

const DemoModal = dynamic(() => import("@/components/marketing/demo-modal"), { ssr: false });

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
  const [open, setOpen] = useState(false);
  // A link followed from inside the form closes the modal behind it.
  useEffect(() => setOpen(false), [pathname]);

  /** A plain click books in place; new-tab clicks and no-script keep the link. */
  function openModal(e: React.MouseEvent) {
    if (active || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    setOpen(true);
  }

  return (
    <>
    <Link
      href="/request-demo"
      onClick={openModal}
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
    {open && <DemoModal title={t("bookDemo")} onClose={() => setOpen(false)} />}
    </>
  );
}
