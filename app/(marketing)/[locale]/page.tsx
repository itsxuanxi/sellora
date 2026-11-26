import { Hero } from "@/components/marketing/home/hero";
import { Pipeline } from "@/components/marketing/home/pipeline";
import { HowItWorks } from "@/components/marketing/home/intent-sections";
import { Pricing } from "@/components/marketing/home/pricing";
import { getAuthState } from "@/lib/auth";

/**
 * The Selryn home page.
 *
 *   1. Hero          → what it is, as one buyer's brief being prepared
 *   2. Pipeline      → what runs on its own and where it stops, on the real screen
 *   3. How it works  → three questions, the rules it keeps, what is connected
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
