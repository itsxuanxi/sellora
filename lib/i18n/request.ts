import { getRequestConfig } from "next-intl/server";
import { hasLocale } from "next-intl";
import { routing } from "@/lib/i18n/routing";

/**
 * Loads the dictionary for the locale the request resolved to.
 *
 * An unrecognised segment falls back to English rather than throwing. `/fr`
 * is a locale; `/frobnicate` is a 404 and the layout raises it — but a
 * request that gets this far with something unexpected should still render a
 * page rather than a stack trace.
 */
export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested)
    ? requested
    : routing.defaultLocale;

  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
