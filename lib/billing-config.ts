import "server-only";
import {
  billingMode,
  getStripe,
  legacyPriceIdsFor,
  priceIdFor,
  priceMatchesPublished,
  type BillingMode,
  type PaidPlanId,
} from "@/lib/billing";
import { PLAN_TIERS } from "@/lib/pricing";

/**
 * Is this deployment's billing actually wired up correctly?
 *
 * The question can only be answered where the configuration lives, which is
 * the deployment itself. Answering it anywhere else means copying production
 * secrets onto a laptop, and a secret that has been copied somewhere is a
 * secret that now lives in two places. So the check runs on the server and
 * reports its findings — the account, the mode, what each price says — while
 * the key never leaves the environment it was set in.
 *
 * Nothing here is written, created or charged. Every Stripe call is a read.
 */

export type PriceVerdict =
  | "ok"
  /** A price we no longer sell, kept so existing subscribers keep renewing. */
  | "grandfathered"
  | "not-configured"
  | "not-in-this-account"
  | "wrong-mode"
  | "archived"
  | "disagrees";

export interface PriceCheck {
  plan: string;
  planLabel: string;
  interval: "month" | "year";
  /** false for a legacy price: it bills an old amount, and should. */
  sold?: boolean;
  verdict: PriceVerdict;
  /** What the price says, in plain words. Never an id or a secret. */
  detail: string;
  /** The Stripe Product, so a portal configuration can be checked against it. */
  product: string | null;
}

export interface BillingConfigReport {
  mode: BillingMode;
  account: { id: string; name: string | null; chargesEnabled: boolean } | null;
  /** The public URL Stripe sends customers back to after paying. */
  appUrl: string | null;
  /** Presence only. The value is never read into the report. */
  webhookSecretConfigured: boolean;
  prices: PriceCheck[];
  products: string[];
  problems: string[];
  checkedAt: string;
}

export async function checkBillingConfig(): Promise<BillingConfigReport> {
  const mode = billingMode();
  const problems: string[] = [];
  const prices: PriceCheck[] = [];
  const products = new Set<string>();

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? null;
  const webhookSecretConfigured = Boolean(process.env.STRIPE_WEBHOOK_SECRET);

  if (!appUrl) {
    problems.push(
      "No public app URL is set, so Stripe would send paying customers back to localhost."
    );
  } else if (!appUrl.startsWith("https://")) {
    problems.push(`The public app URL is "${appUrl}", which is not an https address.`);
  }
  if (!webhookSecretConfigured) {
    problems.push(
      "No webhook signing secret is set, so every event Stripe sends would be rejected and no payment would ever activate a plan."
    );
  }

  const stripe = getStripe();
  if (!stripe) {
    problems.push("No Stripe key is set, so this deployment cannot take payment at all.");
    return {
      mode,
      account: null,
      appUrl,
      webhookSecretConfigured,
      prices,
      products: [],
      problems,
      checkedAt: new Date().toISOString(),
    };
  }

  const live = mode === "live";

  let account: BillingConfigReport["account"] = null;
  try {
    // With no id this returns the account the key belongs to. stripe-node
    // only types the by-id form.
    const acct = await (
      stripe.accounts.retrieve as unknown as () => Promise<{
        id: string;
        business_profile?: { name?: string | null } | null;
        charges_enabled?: boolean;
      }>
    )();
    account = {
      id: acct.id,
      name: acct.business_profile?.name ?? null,
      chargesEnabled: Boolean(acct.charges_enabled),
    };
    if (!account.chargesEnabled) {
      problems.push(
        "This Stripe account cannot accept charges yet — its onboarding is incomplete."
      );
    }
  } catch {
    problems.push("The Stripe key was rejected by Stripe.");
  }

  let configured = 0;
  for (const tier of PLAN_TIERS) {
    if (!tier.selfServe || tier.customPrice) continue;
    for (const interval of ["month", "year"] as const) {
      const base = { plan: tier.id, planLabel: tier.name, interval };
      const id = priceIdFor(tier.id as PaidPlanId, interval);
      if (!id) {
        prices.push({
          ...base,
          verdict: "not-configured",
          detail: "No Stripe price is configured; checkout builds the line item inline.",
          product: null,
        });
        continue;
      }
      configured++;
      const cents = interval === "year" ? tier.yearlyCents : tier.monthlyCents;
      try {
        const price = await stripe.prices.retrieve(id);
        const shown = `${price.currency.toUpperCase()} ${((price.unit_amount ?? 0) / 100).toFixed(2)}`;
        products.add(String(price.product));
        if (price.livemode !== live) {
          prices.push({
            ...base,
            verdict: "wrong-mode",
            detail: `The price is a ${price.livemode ? "live" : "test"} price but the key is ${live ? "live" : "test"}.`,
            product: String(price.product),
          });
          problems.push(`${tier.name} ${interval}ly: price and key are in different Stripe modes.`);
          continue;
        }
        if (!price.active) {
          prices.push({
            ...base,
            verdict: "archived",
            detail: `${shown} but archived in Stripe, so checkout would refuse it.`,
            product: String(price.product),
          });
          problems.push(`${tier.name} ${interval}ly: the price is archived.`);
          continue;
        }
        const agrees = priceMatchesPublished(price, { cents, interval });
        if (!agrees.ok) {
          prices.push({
            ...base,
            verdict: "disagrees",
            detail: `${shown} — ${agrees.reason}.`,
            product: String(price.product),
          });
          problems.push(`${tier.name} ${interval}ly: ${agrees.reason}.`);
          continue;
        }
        prices.push({
          ...base,
          verdict: "ok",
          detail: `${shown} every ${price.recurring?.interval}, matching the published price.`,
          product: String(price.product),
        });
      } catch {
        prices.push({
          ...base,
          verdict: "not-in-this-account",
          detail:
            "This price does not exist in the account the key belongs to — the price and the key are from different Stripe accounts.",
          product: null,
        });
        problems.push(
          `${tier.name} ${interval}ly: the configured price is not in this Stripe account.`
        );
      }
    }
  }

  // Prices we no longer sell but must keep honouring. Deliberately NOT
  // checked against the published figure: the whole point of a legacy price
  // is that it charges the old amount, so "disagrees" would be the correct
  // state and a permanent false alarm.
  for (const tier of PLAN_TIERS) {
    if (!tier.selfServe || tier.customPrice) continue;
    for (const interval of ["month", "year"] as const) {
      for (const id of legacyPriceIdsFor(tier.id as PaidPlanId, interval)) {
        const base = { plan: tier.id, planLabel: tier.name, interval, sold: false };
        try {
          const price = await stripe.prices.retrieve(id);
          products.add(String(price.product));
          const shown = `${price.currency.toUpperCase()} ${((price.unit_amount ?? 0) / 100).toFixed(2)}`;
          if (price.livemode !== live) {
            problems.push(
              `${tier.name} ${interval}ly legacy price is a ${price.livemode ? "live" : "test"} price but the key is ${live ? "live" : "test"}.`
            );
          }
          prices.push({
            ...base,
            verdict: "grandfathered",
            detail: `${shown} every ${price.recurring?.interval} — no longer sold, still renewing for existing subscribers.`,
            product: String(price.product),
          });
        } catch {
          prices.push({
            ...base,
            verdict: "not-in-this-account",
            detail:
              "A legacy price is configured that this Stripe account does not have, so existing subscribers on it would not be recognised.",
            product: null,
          });
          problems.push(
            `${tier.name} ${interval}ly: a legacy price id is not in this Stripe account.`
          );
        }
      }
    }
  }

  if (configured > 0 && configured < 4) {
    problems.push(
      `Only ${configured} of 4 prices are configured, so the same screen would bill some plans through Stripe prices and others through inline ones.`
    );
  }

  return {
    mode,
    account,
    appUrl,
    webhookSecretConfigured,
    prices,
    products: [...products],
    problems,
    checkedAt: new Date().toISOString(),
  };
}
