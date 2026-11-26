import { Hero } from "@/components/marketing/home/hero";
import { Pipeline } from "@/components/marketing/home/pipeline";
import { HowItWorks } from "@/components/marketing/home/intent-sections";
import { Pricing } from "@/components/marketing/home/pricing";
import { getAuthState } from "@/lib/auth";

// The sample replay prints dates, so the page is rebuilt daily to keep them current.
export const revalidate = 86400;

/**
 * The Selryn home page.
 *
 *   1. Hero          → what it is: who, why now, what to do, replayed
 *   2. Pipeline      → what runs on its own and where it stops
 *   3. How it works  → the nine steps, three questions, rules and connections
 *   4. Pricing       → what it costs, and how to start
 *
 * Every product surface on this page is rendered from the sample dataset by
 * the same scoring engine the app uses, and labelled as sample data.
 */
export default async function HomePage() {
  const { signedIn } = await getAuthState();
  // Sign-up, not sign-in: a brand-new visitor has no password to enter.
  const startHref = signedIn ? "/dashboard" : "/sign-up";

  return (
    <>
      <Hero startHref={startHref} />
      <Pipeline />
      <HowItWorks />
      <Pricing startHref={startHref} />
    </>
  );
}
