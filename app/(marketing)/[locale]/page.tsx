import { Hero } from "@/components/marketing/home/hero";
import {
  EvidenceSection,
  SourcesSection,
  ThreeQuestions,
} from "@/components/marketing/home/intent-sections";
import { Pricing } from "@/components/marketing/home/pricing";
import { getAuthState } from "@/lib/auth";

/**
 * The Selryn home page.
 *
 *   1. Hero          → what it is, on the real Buyer Intent screen
 *   2. Three questions → what it does, and which part matters most
 *   3. Evidence      → why the scores can be trusted
 *   4. Sources       → where the data comes from, and what is not live yet
 *   5. Pricing       → what it costs, and how to start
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
      <ThreeQuestions />
      <EvidenceSection />
      <SourcesSection />
      <Pricing startHref={startHref} />
    </>
  );
}
