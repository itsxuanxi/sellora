import { getTranslations } from "next-intl/server";
import { Logo } from "@/components/logo";
import { Link } from "@/lib/i18n/navigation";
import { NavShell } from "@/components/marketing/nav-shell";
import { MobileNavMenu } from "@/components/marketing/home/mobile-nav-menu";
import { NavDemoCta } from "@/components/marketing/demo-cta";
import { getAuthState } from "@/lib/auth";

/**
 * Destinations on the left, calls to action on the right.
 *
 * "Try the demo" used to appear in both halves — twice in one bar, four words
 * apart. It is an action, so it lives with the other actions.
 */
const LINKS = [
  { key: "product", href: "/product" },
  { key: "howItWorks", href: "/how-it-works" },
  { key: "pricing", href: "/pricing" },
] as const;

/** The mobile sheet has no text buttons of its own, so both become entries. */
const MOBILE_LINKS = [
  ...LINKS,
  { key: "bookDemo", href: "/request-demo" },
  { key: "tryDemo", href: "/demo" },
] as const;

export async function MarketingNavbar() {
  const { signedIn } = await getAuthState();
  const t = await getTranslations("nav");
  // Signed out, the app asks for sign-in on the way to the dashboard.
  const appHref = signedIn ? "/dashboard" : "/sign-in";
  const primary = { href: "/dashboard", label: t("dashboard") };

  return (
    <NavShell>
      <Logo />

      <div className="hidden items-center gap-7 md:flex">
        {LINKS.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className="rounded text-sm text-[var(--mkt-ink)] transition-colors hover:text-[var(--mkt-brand-deep)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mkt-brand)] focus-visible:ring-offset-4 focus-visible:ring-offset-[var(--mkt-page)]"
          >
            {t(link.key)}
          </Link>
        ))}
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        <NavDemoCta />
        <Link
          href="/demo"
          prefetch={false}
          className="hidden rounded px-2 py-1 text-sm text-[var(--mkt-muted)] transition-colors hover:text-[var(--mkt-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mkt-brand)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--mkt-page)] md:block"
        >
          {t("tryDemo")}
        </Link>
        <Link
          href={primary.href}
          className="inline-flex h-9 shrink-0 items-center rounded-full bg-[var(--mkt-ink)] px-4 text-sm font-medium text-[var(--mkt-page)] transition-colors hover:bg-[var(--mkt-brand-deep)] active:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mkt-brand)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--mkt-page)]"
        >
          {primary.label}
        </Link>
        <MobileNavMenu
          links={MOBILE_LINKS}
          appHref={appHref}
          signedIn={signedIn}
          primary={primary}
        />
      </div>
    </NavShell>
  );
}
