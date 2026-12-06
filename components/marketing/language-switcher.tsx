"use client";

import { useTransition } from "react";
import { useLocale } from "next-intl";
import { Check, Languages } from "lucide-react";
import { getPathname, usePathname } from "@/lib/i18n/navigation";
import { LOCALE_LABELS, routing, type Locale } from "@/lib/i18n/routing";
import { cn } from "@/lib/utils";

/**
 * Switches language without leaving the page.
 *
 * `usePathname` here is the locale-aware one, so it returns the path with the
 * prefix already stripped — `/demo` whether the visitor is on `/demo` or
 * `/fr/demo`. Pushing that same path under a new locale therefore lands on
 * the translation of the page being read, not back at the home page, which
 * is the thing language switchers most often get wrong.
 *
 * Each language is written in its own name. "French" is a word for people
 * who already read English; someone looking for their own language is
 * scanning for "Français".
 */
export function LanguageSwitcher({ className }: { className?: string }) {
  const locale = useLocale() as Locale;
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();

  function switchTo(next: Locale) {
    if (next === locale) return;
    startTransition(() => {
      // A full navigation rather than router.replace.
      //
      // <html lang> is set by the root layout, which sits above [locale]
      // because the signed-in app shares it. A client-side transition does
      // not re-render that layout, so switching language left the document
      // still declaring the old one — invisible on screen and wrong for
      // every screen reader and translation tool reading the page.
      //
      // Language is changed once per visit at most, so the cost of a real
      // page load is the right trade for getting the document right.
      window.location.assign(getPathname({ href: pathname, locale: next }));
    });
  }

  return (
    <div className={cn("flex items-center gap-1.5", className)}>
      <Languages
        className="size-3.5 shrink-0 text-[var(--mkt-muted)]"
        aria-hidden
      />
      <ul className="flex items-center gap-1">
        {routing.locales.map((code) => {
          const active = code === locale;
          return (
            <li key={code}>
              <button
                type="button"
                lang={code}
                onClick={() => switchTo(code)}
                disabled={pending}
                aria-current={active ? "true" : undefined}
                className={cn(
                  "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mkt-brand)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--mkt-page)] disabled:opacity-60",
                  active
                    ? "font-medium text-[var(--mkt-ink)]"
                    : "text-[var(--mkt-muted)] hover:text-[var(--mkt-ink)]"
                )}
              >
                {active && <Check className="size-3" aria-hidden />}
                {LOCALE_LABELS[code]}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
