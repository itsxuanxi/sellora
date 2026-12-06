import type { Metadata } from "next";
import { Pricing } from "@/components/marketing/home/pricing";
import { getAuthState } from "@/lib/auth";

export const metadata: Metadata = { title: "Pricing" };

/** The pricing screen exactly as it was, now at its own address. */
export default async function PricingPage() {
  const { signedIn } = await getAuthState();
  return (
    // Clears the fixed header, which the section did not need while it sat
    // further down the home page.
    <div className="bg-[var(--mkt-page)] pt-12">
      <Pricing startHref={signedIn ? "/dashboard" : "/sign-up"} />
    </div>
  );
}
