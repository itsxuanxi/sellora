import { Hero } from "@/components/marketing/home/hero";
import { HomePaths } from "@/components/marketing/home/home-paths";
import { LegacyAnchors } from "@/components/marketing/home/legacy-anchors";
import { getAuthState } from "@/lib/auth";

// The sample replay prints dates, so the page is rebuilt daily to keep them current.
export const revalidate = 86400;

/**
 * The Selryn home page: the claim, the automatic demonstration of it, and
 * three ways to go further. Everything else has its own page.
 */
export default async function HomePage() {
  const { signedIn } = await getAuthState();
  // Sign-up, not sign-in: a brand-new visitor has no password to enter.
  const startHref = signedIn ? "/dashboard" : "/sign-up";

  return (
    <>
      <LegacyAnchors />
      <Hero startHref={startHref} />
      <HomePaths />
    </>
  );
}
