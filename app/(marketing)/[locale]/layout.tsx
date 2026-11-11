import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { MarketingNavbar } from "@/components/marketing/navbar";
import { MarketingFooter } from "@/components/marketing/footer";
import { SmoothScroll } from "@/components/marketing/smooth-scroll";
import { routing } from "@/lib/i18n/routing";

/**
 * Marketing shell — light enterprise surface.
 *
 * `.mkt` carries the palette (see app/globals.css). The `dark` class and the
 * full-bleed near-black background that used to live here are gone: the page
 * is now warm white throughout, with exactly one dark band at the closing CTA.
 *
 * ── Why this segment is dynamic ──────────────────────────────────────────
 * `[locale]` sits at the root of the public site, so it matches any single
 * unclaimed path segment. `/fr` is a language; `/pricng` is a typo. The
 * check below is what keeps the second from rendering a page in English and
 * returning 200 to a crawler — an unrecognised segment is a 404, as it was
 * before the locale layer existed.
 */
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function MarketingLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  // Lets the pages below render statically instead of opting the whole
  // public site into dynamic rendering the first time one reads a message.
  setRequestLocale(locale);

  return (
    <div className="mkt min-h-svh bg-[var(--mkt-page)] font-sans text-[var(--mkt-ink)] antialiased selection:bg-[var(--mkt-brand-wash)] selection:text-[var(--mkt-brand-deep)]">
      <NextIntlClientProvider>
        <SmoothScroll />
        <MarketingNavbar />
        <main className="flex-1">{children}</main>
        <MarketingFooter />
      </NextIntlClientProvider>
    </div>
  );
}
