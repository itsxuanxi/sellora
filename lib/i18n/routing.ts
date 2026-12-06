import { defineRouting } from "next-intl/routing";

/**
 * Which languages the public site is served in.
 *
 * Marketing only. Everything behind sign-in — Today, Deals, Outcomes,
 * settings — stays English, and so do the emails and Slack messages Selryn
 * sends. A visitor decides whether to pay from these pages; the product
 * itself is a separate, larger job and translating half of it would be worse
 * than translating none.
 *
 * `as-needed` keeps English exactly where it is, at `/`, `/demo`, `/pricing`.
 * Every existing link and every indexed URL still resolves. French lives
 * under `/fr`. The alternative, prefixing both, would have moved the English
 * site to `/en` and broken every inbound link on the day it shipped.
 */
export const routing = defineRouting({
  locales: ["en", "fr"],
  defaultLocale: "en",
  localePrefix: "as-needed",
  // No automatic redirect on Accept-Language. A visitor who opened a link to
  // the English page should land on the English page; guessing from a browser
  // header moves people off the page they chose. The language switcher in the
  // footer is the way across, and the choice is remembered.
  localeDetection: false,
});

export type Locale = (typeof routing.locales)[number];

/** Display names for the switcher, each written in its own language. */
export const LOCALE_LABELS: Record<Locale, string> = {
  en: "English",
  fr: "Français",
};

export function isLocale(value: string): value is Locale {
  return (routing.locales as readonly string[]).includes(value);
}
