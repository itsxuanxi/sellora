import "server-only";
import Stripe from "stripe";
import type { Organization } from "@prisma/client";
import { db } from "@/lib/db";
import {
  CURRENCY,
  CURRENCY_PREFIX,
  FREE_PLAN,
  PLAN_TIERS,
  type PaidPlanId,
  type PlanId,
  type PlanLimitSpec,
} from "@/lib/pricing";

/**
 * Subscription billing via Stripe Checkout. Prices are created inline
 * (price_data) so no Stripe dashboard setup is needed beyond API keys.
 * Without STRIPE_SECRET_KEY the upgrade flow activates the plan directly in
 * dev mode ("sim_" ids, no payment) so the product remains fully testable.
 *
 * The amounts are NOT declared here. They come from lib/pricing.ts, the same
 * module the marketing pricing screen renders from, so the published price and
 * the charged price are one value with one definition. Changing a price is a
 * one-line edit there that moves the card and the invoice together.
 */

export type { PlanId, PaidPlanId };
export type BillingInterval = "month" | "year";

export interface PlanLimits {
  accounts: number;
  emailsPerMonth: number;
  campaigns: number;
}

export interface PlanDef {
  id: PlanId;
  name: string;
  monthlyCents: number;
  yearlyCents: number;
  /** buyable without a sales conversation */
  selfServe: boolean;
  limits: PlanLimits;
}

/**
 * Enforceable limits per plan. These are the counters the app actually meters:
 * `accounts` is what the pricing page calls companies tracked, and
 * `emailsPerMonth` is what it calls AI actions per month — the numbers match
 * the published ones. Seats and data connections are not metered at all, which
 * is why the pricing page now states them as unlimited rather than printing a
 * per-plan count nothing here ever checked.
 *
 * The published figures used to be 1,000 and 10,000 opportunities. Nothing in
 * the target market tracks that many, so the meter never fired and a Starter
 * customer had no reason to ever become a Pro one — the pricing had no
 * expansion path at all. The numbers below are set where a growing team
 * actually crosses them.
 *
 * `emailsPerMonth` also bounds real model spend: an AI action is an OpenAI
 * call, so a generous-sounding 30,000 was a promise that would have cost more
 * to honour than the plan charged.
 */
/** `null` on a PlanLimitSpec means unlimited, which meters as Infinity. */
const cap = (n: number | null): number => n ?? Infinity;

/** Campaign ceilings are not published, so they stay local to enforcement. */
const CAMPAIGN_LIMITS: Record<PlanId, number> = {
  free: 1,
  starter: 3,
  growth: Infinity,
  enterprise: Infinity,
};

const specOf = (id: PlanId): PlanLimitSpec =>
  id === "free"
    ? FREE_PLAN.limits
    : (PLAN_TIERS.find((t) => t.id === id)?.limits ?? {
        companies: null,
        aiActions: null,
      });

const LIMITS: Record<PlanId, PlanLimits> = Object.fromEntries(
  (["free", "starter", "growth", "enterprise"] as PlanId[]).map((id) => {
    const spec = specOf(id);
    return [
      id,
      {
        accounts: cap(spec.companies),
        emailsPerMonth: cap(spec.aiActions),
        campaigns: CAMPAIGN_LIMITS[id],
      } satisfies PlanLimits,
    ];
  })
) as Record<PlanId, PlanLimits>;

export const PLANS: Record<PlanId, PlanDef> = {
  free: {
    id: "free",
    name: "Free",
    monthlyCents: 0,
    yearlyCents: 0,
    selfServe: false,
    limits: LIMITS.free,
  },
  ...Object.fromEntries(
    PLAN_TIERS.map((tier) => [
      tier.id,
      {
        id: tier.id,
        name: tier.name,
        monthlyCents: tier.monthlyCents,
        yearlyCents: tier.yearlyCents,
        selfServe: tier.selfServe,
        limits: LIMITS[tier.id],
      } satisfies PlanDef,
    ])
  ),
} as Record<PlanId, PlanDef>;

/**
 * Plan ids stored before the Starter/Growth/Enterprise rename. Orgs still
 * carrying them keep working and are read as their successor tier rather than
 * silently dropping to Free limits, which is what an unknown id would do.
 */
const LEGACY_PLAN_IDS: Record<string, PlanId> = {
  pro: "starter",
  max: "growth",
};

/** Normalises a stored `Organization.plan` string to a current plan id. */
export function resolvePlanId(stored: string): PlanId {
  if (stored in PLANS) return stored as PlanId;
  return LEGACY_PLAN_IDS[stored] ?? "free";
}

export const isStripeEnabled = Boolean(process.env.STRIPE_SECRET_KEY);

/**
 * Whether this deployment charges real money.
 *
 * Derived from the key's documented prefix, never from the key itself, so
 * the answer can be shown in the UI without the secret going anywhere near
 * a client bundle.
 *
 * It needs showing. A test key in production is the worst of the three
 * states this can be in: checkout succeeds, Stripe returns a subscription,
 * the webhook fires, the workspace flips to active, the customer sees a
 * receipt-shaped confirmation — and no money moves. Everything downstream
 * reports success, so nothing surfaces the problem until someone reconciles
 * a bank statement. "Stripe is configured" is not the same claim as
 * "customers are being billed", and the product should not conflate them.
 */
export function isStripeLive(): boolean {
  return (process.env.STRIPE_SECRET_KEY ?? "").startsWith("sk_live_");
}

/** What the billing UI should say about the mode it is running in. */
export type BillingMode = "live" | "test" | "unconfigured";

export function billingMode(): BillingMode {
  if (!process.env.STRIPE_SECRET_KEY) return "unconfigured";
  return isStripeLive() ? "live" : "test";
}

export function getStripe(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY;
  // No apiVersion passed on purpose: stripe-node sends its own pinned version
  // (`ApiVersion` in the package) rather than the account default, so the wire
  // version moves only when the dependency is upgraded. Writing it here again
  // would create a second place to keep in step with the first.
  return key ? new Stripe(key) : null;
}

/**
 * A Stripe Price id for a plan and interval, when the account has one.
 *
 * Optional by design. Without one, checkout builds the line item inline from
 * `lib/pricing.ts` and nothing needs configuring in the Stripe dashboard,
 * which is what makes the product runnable from a clean account. The cost of
 * that is one ad-hoc Product per Checkout Session: Stripe creates a new
 * product whenever `price_data.product_data` is used, so a dashboard with a
 * hundred subscribers has a hundred near-identical products and revenue
 * cannot be grouped by plan.
 *
 * Setting the four variables below switches to real Prices and fixes that,
 * without changing anything else:
 *
 *   STRIPE_PRICE_STARTER_MONTHLY   STRIPE_PRICE_STARTER_YEARLY
 *   STRIPE_PRICE_GROWTH_MONTHLY    STRIPE_PRICE_GROWTH_YEARLY
 *
 * ("growth" is the stored id of the plan displayed as Pro — see PaidPlanId.)
 */
export function priceIdFor(
  planId: PaidPlanId,
  interval: BillingInterval,
  // A plain record rather than NodeJS.ProcessEnv so a test can pass the four
  // variables it cares about instead of a whole environment.
  env: Record<string, string | undefined> = process.env
): string | null {
  const key = `STRIPE_PRICE_${planId.toUpperCase()}_${
    interval === "year" ? "YEARLY" : "MONTHLY"
  }`;
  const value = env[key]?.trim();
  return value ? value : null;
}

/**
 * Price ids this plan and interval used to be sold at.
 *
 * When a list price changes, the old Stripe Price does not disappear: every
 * subscription already on it keeps renewing at the old amount, which is the
 * promise made to those customers. Stripe will go on sending
 * `customer.subscription.updated` and `invoice.paid` events carrying that
 * old price id, and a handler that only knows the current one reads them as
 * a price it has never heard of.
 *
 * Configured as a comma-separated list per plan and interval, e.g.
 *   STRIPE_PRICE_GROWTH_MONTHLY_LEGACY=price_oldest,price_previous
 *
 * These are never charged to anyone new — `priceIdFor` is what checkout
 * uses, and it never looks here. This is read-side only: it exists so an
 * existing subscriber's events still resolve to the right plan.
 */
export function legacyPriceIdsFor(
  planId: PaidPlanId,
  interval: BillingInterval,
  env: Record<string, string | undefined> = process.env
): string[] {
  const key = `STRIPE_PRICE_${planId.toUpperCase()}_${
    interval === "year" ? "YEARLY" : "MONTHLY"
  }_LEGACY`;
  return (env[key] ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
}

/**
 * Whether a configured Stripe Price still agrees with the published one.
 *
 * The whole point of lib/pricing.ts is that the number on the marketing page
 * and the number on the invoice have one definition. A Price id configured in
 * Stripe is a second definition, editable by anyone with dashboard access and
 * invisible from here — so it is checked before it is charged, and a
 * disagreement refuses the checkout instead of billing a figure the customer
 * was never shown.
 */
export function priceMatchesPublished(
  price: { unit_amount: number | null; currency: string; recurring: { interval: string } | null },
  expected: { cents: number; interval: BillingInterval }
): { ok: true } | { ok: false; reason: string } {
  if (price.unit_amount !== expected.cents) {
    return {
      ok: false,
      reason: `Stripe has ${price.unit_amount ?? "no"} cents for this price and Selryn publishes ${expected.cents}`,
    };
  }
  if (price.currency !== CURRENCY) {
    return {
      ok: false,
      reason: `Stripe has this price in ${price.currency}, not ${CURRENCY}`,
    };
  }
  if (price.recurring?.interval !== expected.interval) {
    return {
      ok: false,
      reason: `Stripe bills this price every ${price.recurring?.interval ?? "once"}, not every ${expected.interval}`,
    };
  }
  return { ok: true };
}

/**
 * The plan and interval a Stripe price represents - the inverse of
 * `priceIdFor`.
 *
 * Needed because a subscription's metadata is not a reliable record of what
 * the customer is currently paying for. We set that metadata once, at
 * checkout, and Stripe carries it forward unchanged when the price on the
 * subscription changes afterwards - which is exactly what the Billing Portal
 * does when someone switches monthly to yearly, or Starter to Pro. Read
 * metadata after that and you get the plan they *started* on.
 *
 * The price on the subscription item is the thing the customer is actually
 * billed for, so it is what we resolve from. Metadata stays as the fallback
 * for subscriptions created before any Price was configured, whose inline
 * price_data produced an id that matches none of ours.
 *
 * Deliberately makes no assumption about Stripe Products: a plan's monthly
 * and yearly prices may live under entirely separate Products, so only the
 * price ids are compared.
 */
export function planFromPriceId(
  priceId: string | null | undefined,
  env: Record<string, string | undefined> = process.env
): { planId: PaidPlanId; interval: BillingInterval } | null {
  if (!priceId) return null;
  for (const tier of PLAN_TIERS) {
    if (!tier.selfServe || tier.customPrice) continue;
    const planId = tier.id as PaidPlanId;
    for (const interval of ["month", "year"] as BillingInterval[]) {
      if (priceIdFor(planId, interval, env) === priceId) {
        return { planId, interval };
      }
      // A customer who bought at the old list price is still on that plan.
      // Without this, a price change turns every existing subscriber's next
      // event into an unrecognised price, and the handler falls back to the
      // metadata written at their checkout — which the Billing Portal does
      // not update, so a grandfathered customer who switches cycle would be
      // recorded on the wrong one.
      if (legacyPriceIdsFor(planId, interval, env).includes(priceId)) {
        return { planId, interval };
      }
    }
  }
  return null;
}

/**
 * What a live subscription is actually billed, read from Stripe.
 *
 * Not the published price. After a list price changes, an existing customer
 * keeps renewing on the Price they bought — that is the promise — so the
 * published figure is the wrong number to show them. The billing page used
 * to render `PLAN_TIERS` for whichever plan the org was on, which meant the
 * day a price dropped, every grandfathered customer was told they pay the
 * new, lower amount. The invoice would then say otherwise.
 *
 * Returns null when there is nothing to read: no key, no subscription, a
 * simulated one, or Stripe being unreachable. Callers fall back to the
 * published price, which is correct for everyone who bought at it.
 */
export async function subscriptionAmount(
  stripeSubscriptionId: string | null
): Promise<{ cents: number; currency: string; interval: string } | null> {
  if (!stripeSubscriptionId || stripeSubscriptionId.startsWith("sim_")) return null;
  const stripe = getStripe();
  if (!stripe) return null;
  try {
    const sub = await stripe.subscriptions.retrieve(stripeSubscriptionId);
    const price = sub.items.data[0]?.price;
    if (!price?.unit_amount || !price.recurring) return null;
    return {
      cents: price.unit_amount,
      currency: price.currency,
      interval: price.recurring.interval,
    };
  } catch {
    // A billing page that throws because Stripe is slow is worse than one
    // that shows the list price.
    return null;
  }
}

/**
 * Whether a subscription event is about the subscription this org is on.
 *
 * Stripe delivers at least once and does not promise order. The case that
 * actually bites: a customer cancels and re-subscribes, and the older
 * `customer.subscription.deleted` lands after the newer checkout — which
 * would set a paying workspace back to Free. An org with no subscription id
 * recorded yet accepts the event, because that is the first one arriving.
 */
export function eventIsCurrentSubscription(
  storedSubscriptionId: string | null,
  eventSubscriptionId: string
): boolean {
  if (!storedSubscriptionId) return true;
  if (storedSubscriptionId.startsWith("sim_")) return true;
  return storedSubscriptionId === eventSubscriptionId;
}

/**
 * The plan an org is actually operating under right now — which is not always
 * the plan it is nominally on: a canceled subscription falls back to Free.
 *
 * There is no longer a trial state to resolve. Signup lands on the standing
 * Free plan, so an org is either paying or on Free, and `planStatus` only ever
 * distinguishes active from canceled.
 */
export function planOf(org: Organization): PlanDef {
  const planId = resolvePlanId(org.plan);
  const plan = PLANS[planId];

  // A cancel-at-period-end subscription keeps paid access through the date
  // Stripe already charged for. The deletion webhook clears the plan when
  // that date arrives; this time check is a safe fallback if it is delayed.
  if (
    planId !== "free" &&
    org.planStatus === "canceled" &&
    (!org.planRenewsAt || org.planRenewsAt <= new Date())
  ) {
    return PLANS.free;
  }

  // An org left on a legacy "trialing" status from the old card-required
  // trial keeps the plan it paid for. There is nothing to downgrade it to:
  // the trial-specific limits are gone, and a trialing org was always one
  // that had already entered a card.
  return plan;
}

export function formatPrice(cents: number): string {
  return `${CURRENCY_PREFIX}${(cents / 100).toFixed(2)}`;
}

/** Checks a plan limit before creating a resource. Returns an error string or null. */
export async function checkPlanLimit(
  org: Organization,
  kind: keyof PlanLimits
): Promise<string | null> {
  const plan = planOf(org);
  const limit = plan.limits[kind];
  if (!Number.isFinite(limit)) return null;

  let current = 0;
  if (kind === "accounts") {
    // Sample rows are not the customer's, and a company that is already a
    // customer is not one Selryn is working to win.
    current = await db.account.count({
      where: { orgId: org.id, isSample: false, opportunities: { none: { stage: "WON" } } },
    });
  } else if (kind === "campaigns") {
    current = await db.campaign.count({ where: { orgId: org.id } });
  } else {
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);
    const [emails, followUps] = await Promise.all([
      db.email.count({ where: { orgId: org.id, sentAt: { gte: monthStart } } }),
      db.followUp.count({
        where: { email: { orgId: org.id }, sentAt: { gte: monthStart } },
      }),
    ]);
    current = emails + followUps;
  }

  if (current >= limit) {
    const noun =
      kind === "accounts"
        ? "companies"
        : kind === "campaigns"
          ? "campaigns"
          : "emails this month";
    const scope = `${plan.name} plan`;
    return `You've reached the ${scope} limit of ${limit} ${noun}. Upgrade in Settings → Billing to continue.`;
  }
  return null;
}
