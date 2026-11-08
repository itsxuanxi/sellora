/**
 * Does this Stripe key belong to the same account as the configured Prices,
 * and do those Prices charge what the site advertises?
 *
 * Read-only. Creates nothing, charges nothing, and never prints the key or
 * any other secret — only the account it belongs to and what the Prices say.
 *
 * Run it with the production environment loaded:
 *
 *   npx vercel env pull .env.prod.check --environment=production --yes
 *   set -a && . ./.env.prod.check && set +a
 *   NODE_OPTIONS=--conditions=react-server npx tsx scripts/check-stripe-prices.ts
 *   rm -f .env.prod.check
 *
 * The four STRIPE_PRICE_* variables may also be passed inline, which is how
 * to check Prices before they are configured anywhere:
 *
 *   STRIPE_PRICE_STARTER_MONTHLY=price_... (etc) npx tsx scripts/check-stripe-prices.ts
 */
import Stripe from "stripe";
import { priceMatchesPublished, priceIdFor, type PaidPlanId } from "@/lib/billing";
import { CURRENCY, PLAN_TIERS } from "@/lib/pricing";

let problems = 0;
function fail(msg: string) {
  console.log(`  ✗ ${msg}`);
  problems++;
}
function ok(msg: string) {
  console.log(`  ✓ ${msg}`);
}

async function main() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) {
    console.log("STRIPE_SECRET_KEY is not set in this shell. Nothing to check.");
    process.exitCode = 1;
    return;
  }

  const live = key.startsWith("sk_live_");
  const stripe = new Stripe(key);

  console.log(`\nKey mode: ${live ? "LIVE — real cards" : "TEST — no real money"}`);

  // Which account the key belongs to. This is the question that matters:
  // a Price id from one account simply does not exist in another.
  // Called with no id, this returns the account the key itself belongs to.
  // stripe-node's types only describe the by-id form, hence the cast.
  const account = await (
    stripe.accounts.retrieve as unknown as () => Promise<Stripe.Account>
  )();
  console.log(
    `Account:  ${account.id}${account.business_profile?.name ? ` (${account.business_profile.name})` : ""}`
  );
  console.log(`Charges enabled: ${account.charges_enabled ? "yes" : "NO"}`);
  if (!account.charges_enabled) {
    fail("this account cannot accept charges yet — Stripe onboarding is incomplete");
  }

  console.log("\nConfigured prices:");
  let configured = 0;
  const products = new Set<string>();

  for (const tier of PLAN_TIERS) {
    if (!tier.selfServe || tier.customPrice) continue;
    for (const interval of ["month", "year"] as const) {
      const label = `${tier.id}/${interval}`;
      const id = priceIdFor(tier.id as PaidPlanId, interval);
      if (!id) {
        console.log(`  · ${label}: not configured — falls back to an inline price`);
        continue;
      }
      configured++;
      let price: Stripe.Price;
      try {
        price = await stripe.prices.retrieve(id);
      } catch {
        // The single most likely real-world failure: Price ids from the live
        // account configured against a test key, or the reverse.
        fail(
          `${label}: ${id} does not exist in account ${account.id}. ` +
            "The Prices and the key are from different Stripe accounts or modes."
        );
        continue;
      }
      products.add(String(price.product));
      const cents = interval === "year" ? tier.yearlyCents : tier.monthlyCents;
      const agrees = priceMatchesPublished(price, { cents, interval });
      const shown = `${price.currency.toUpperCase()} ${((price.unit_amount ?? 0) / 100).toFixed(2)}`;
      if (price.livemode !== live) {
        fail(`${label}: price is ${price.livemode ? "live" : "test"} but the key is ${live ? "live" : "test"}`);
      } else if (!price.active) {
        fail(`${label}: ${shown} is archived in Stripe, so checkout would refuse it`);
      } else if (!agrees.ok) {
        fail(`${label}: ${shown} — ${agrees.reason}`);
      } else {
        ok(`${label}: ${shown} every ${price.recurring?.interval}, matches the published figure`);
      }
    }
  }

  if (configured === 0) {
    console.log(
      `\nNo Prices configured, so every checkout builds an inline ${CURRENCY.toUpperCase()} line item.`
    );
  } else if (configured < 4) {
    fail(
      `only ${configured} of 4 Prices are configured — the rest fall back to inline prices, ` +
        "so the same screen would bill through two different mechanisms"
    );
  }

  if (products.size > 1) {
    console.log(
      `\nNote: these Prices span ${products.size} Stripe Products. Nothing in Selryn ` +
        "assumes they share one — plans are resolved from the price id. But if you " +
        "enable plan switching in the Billing Portal, every one of these Products " +
        "must be listed in the portal configuration or customers cannot switch."
    );
  }

  console.log(
    problems === 0
      ? "\nPrice configuration is consistent.\n"
      : `\n${problems} problem(s) found. Checkout would fail or mischarge.\n`
  );
  if (problems) process.exitCode = 1;
}

main().catch((e) => {
  console.error("Check failed:", e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
