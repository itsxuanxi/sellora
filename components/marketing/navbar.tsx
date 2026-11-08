import Link from "next/link";
import { Logo } from "@/components/logo";
import { NavShell } from "@/components/marketing/nav-shell";
import { MobileNavMenu } from "@/components/marketing/home/mobile-nav-menu";
import { NavDemoCta } from "@/components/marketing/demo-cta";
import { getAuthState, isClerkEnabled } from "@/lib/auth";
import { FREE_PLAN, startPlanHref } from "@/lib/pricing";

/**
 * Destinations on the left, calls to action on the right.
 *
 * "Try the demo" used to appear in both halves — twice in one bar, four words
 * apart. It is an action, so it lives with the other actions.
 */
const LINKS = [
  // Every entry is an anchor that exists on the page. A nav padded out with
  // Docs / Careers / Blog looks like a bigger company right up until a visitor
  // clicks one, which is the moment the whole page stops being credible.
  { href: "/#product", label: "Product" },
  { href: "/#how-it-works", label: "How it works" },
  { href: "/#pricing", label: "Pricing" },
];

/**
 * The mobile sheet has no CTA buttons of its own, so both actions become list
 * entries there. Desktop must not repeat them: it renders them as buttons.
 */
const MOBILE_LINKS = [
  ...LINKS,
  { href: "/demo", label: "Try the demo" },
  { href: "/request-demo", label: "Book a demo" },
];

export async function MarketingNavbar() {
  const { signedIn } = await getAuthState();
  const appHref = signedIn ? "/dashboard" : "/sign-in";
  void isClerkEnabled;

  /**
   * The one filled button in the bar.
   *
   * Signed out it starts the free plan, at the same URL and carrying the
   * same plan as the button in the pricing section — one entry point, two
   * places to press it. Signed in there is nothing to start, so it becomes
   * the way back into the app.
   */
  const primary = signedIn
    ? { href: "/dashboard", label: "Dashboard" }
    : { href: startPlanHref("free"), label: FREE_PLAN.cta };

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
            {link.label}
          </Link>
        ))}
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        <NavDemoCta />
        <Link
          href="/demo"
          className="hidden rounded px-2 py-1 text-sm text-[var(--mkt-muted)] transition-colors hover:text-[var(--mkt-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mkt-brand)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--mkt-page)] md:block"
        >
          Try the demo
        </Link>
        {/* Signed out, this is "Sign in" and the filled button beside it is
            "Start free" — the returning visitor and the new one each have
            their own control, and neither has to read the other's. Signed
            in, the filled button is already Dashboard, so repeating it here
            would put the same destination in the bar twice. */}
        {!signedIn && (
          <Link
            href={appHref}
            className="hidden rounded px-2 py-1 text-sm text-[var(--mkt-muted)] transition-colors hover:text-[var(--mkt-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mkt-brand)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--mkt-page)] sm:block"
          >
            Sign in
          </Link>
        )}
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
