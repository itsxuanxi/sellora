/**
 * The single source of truth for what Selryn costs.
 *
 * Both the marketing pricing screen (components/marketing/home/pricing.tsx)
 * and the Stripe Checkout amounts (lib/billing.ts) read the cents below, so a
 * published price physically cannot drift from what a card is charged. The
 * file is deliberately free of `server-only` and of any Prisma/Stripe import
 * so the client bundle can use it too.
 *
 * Money is stored once, in cents, per plan — never once per billing cycle.
 * Everything a card shows for a cycle (headline, period, billing note, the
 * "equivalent to $x/month" line) is derived from those two numbers, which is
 * what lets the cycle toggle swap a few strings instead of a whole card.
 *
 * Feature rows carry a `planned` flag rather than being quietly listed. A row
 * marked planned is on the roadmap and is rendered with a visible badge — no
 * security, compliance or integration capability is claimed before it ships.
 *
 * ── One meter, not four ──────────────────────────────────────────────────
 * A plan is chosen on exactly one number: how many companies Selryn is
 * tracking and scoring. Seats and data connections are unlimited everywhere (see
 * UNIVERSAL_CAPACITY), and the monthly AI-action allowance is stated as an
 * inclusion rather than a limit.
 *
 * That last distinction is deliberate and it is not cosmetic. A buyer cannot
 * estimate how many AI actions they will use, so metering them as a purchase
 * decision buys confusion and then a customer who throttles their own usage
 * to stay under a cap — which is precisely the habit the product needs them
 * to form. The allowance exists to bound cost exposure, not to be shopped.
 */

/**
 * Persisted plan ids. These are written to `Organization.plan` and must not be
 * renamed: `name` below carries the display copy, which is why the two are
 * separate fields.
 *
 * In particular "growth" stays "growth" even though it now displays as "Pro".
 * `pro` is already taken as a LEGACY_PLAN_IDS key in lib/billing.ts, where it
 * maps to Starter — an org stored as "pro" predates this naming and is on the
 * cheaper tier. Promoting "pro" to a live id would silently move every one of
 * those orgs onto the $299 plan, with no way to tell the two apart afterwards.
 */
export type PaidPlanId = "starter" | "growth";
export type PlanId = "free" | PaidPlanId | "enterprise";
export type BillingCycle = "monthly" | "yearly";

export interface PlanFeature {
  label: string;
  /** on the roadmap, not yet shipped — always surfaced as a "Planned" badge */
  planned?: boolean;
}

/**
 * A plan's metered ceilings, as integers. `null` is unlimited.
 *
 * These are the only place the numbers are written down. lib/billing.ts builds
 * its enforced LIMITS from them and the cards below render their display
 * strings from them, so the figure a buyer reads and the figure the app
 * actually enforces cannot drift apart — the same guarantee this file already
 * makes for prices.
 */
export interface PlanLimitSpec {
  companies: number | null;
  aiActions: number | null;
}

/** The one number a plan is chosen on, with the sentence that explains it. */
export interface PlanHeadline {
  label: string;
  /** Plain English, set directly under the number. */
  detail: string;
}

/** "150" / "Unlimited" — the headline figure for a plan. */
export function capacityLabel(limit: number | null): string {
  return limit === null ? "Unlimited" : limit.toLocaleString("en-US");
}

/** The quiet allowance line under the headline number. */
export function allowanceLabel(limit: number | null): string {
  return limit === null
    ? "AI actions sized to your volume"
    : `Includes ${limit.toLocaleString("en-US")} AI actions a month`;
}

export interface PlanTier {
  id: PlanId;
  name: string;
  /** Monthly and yearly list price. Both are 0 on a `customPrice` tier. */
  monthlyCents: number;
  yearlyCents: number;
  /**
   * Quoted in a conversation, never printed. The card shows "Custom" and no
   * figure — publishing a number on a tier with no customers caps the ceiling
   * forever, and the first buyer who would have paid far more never does.
   */
  customPrice: boolean;
  /** can be bought without talking to anyone */
  selfServe: boolean;
  mostPopular: boolean;
  /** who the plan is for — one sentence, shown under the price */
  audience: string;
  /** the enforced ceilings, and the only place they are written down */
  limits: PlanLimitSpec;
  /** how to label the single capacity number the plan is decided on */
  headline: PlanHeadline;
  features: PlanFeature[];
  cta: { label: string; kind: "signup" | "sales" };
  /** the small line under the button */
  ctaNote: string;
}

/** Ordered as displayed, left to right. */
export const PLAN_TIERS: PlanTier[] = [
  {
    id: "starter",
    name: "Starter",
    monthlyCents: 3900,
    yearlyCents: 39000,
    customPrice: false,
    selfServe: true,
    mostPopular: false,
    audience: "For a founder or small team prioritising its own pipeline.",
    limits: { companies: 150, aiActions: 1_000 },
    headline: {
      label: "Companies tracked",
      detail:
        "Companies Selryn is scoring for you. Sample data and existing customers don't count.",
    },
    features: [
      { label: "Buyers ranked by intent, with dated evidence" },
      { label: "Observed and inferred signals, labelled" },
      { label: "ICP-fit checks and likely decision-makers" },
      { label: "Drafts you edit and approve — nothing sends itself" },
      { label: "Signal CSV import, re-importable without duplicates" },
      { label: "Deal follow-ups and outcome history" },
      { label: "Email support" },
    ],
    cta: { label: "Get Starter", kind: "signup" },
    ctaNote: "Upgrade whenever you're ready.",
  },
  {
    id: "growth",
    name: "Pro",
    monthlyCents: 9900,
    yearlyCents: 99000,
    customPrice: false,
    selfServe: true,
    mostPopular: true,
    audience: "For a team where more than one person sells.",
    limits: { companies: 750, aiActions: 3_000 },
    headline: {
      label: "Companies tracked",
      detail: "Five times Starter's capacity, plus the daily digest and alerts.",
    },
    features: [
      { label: "Everything in Starter" },
      { label: "A daily digest of what is overdue, by email" },
      { label: "An alert when a deal starts slipping" },
      { label: "HubSpot sync", planned: true },
      { label: "Slack delivery", planned: true },
      { label: "Priority support" },
    ],
    cta: { label: "Get Pro", kind: "signup" },
    ctaNote: "Cancel anytime on monthly.",
  },
  {
    id: "enterprise",
    name: "Scale",
    monthlyCents: 0,
    yearlyCents: 0,
    customPrice: true,
    selfServe: false,
    mostPopular: false,
    audience:
      "For teams tracking more than 750 companies, or with requirements of their own.",
    limits: { companies: null, aiActions: null },
    headline: {
      label: "Companies tracked",
      detail: "No cap, sized to your pipeline rather than to a tier.",
    },
    features: [
      { label: "Everything in Pro" },
      { label: "No cap on companies tracked" },
      { label: "Onboarding help with your first import" },
      { label: "A named contact, not a queue" },
      { label: "Service-level agreement", planned: true },
      { label: "Single sign-on", planned: true },
    ],
    cta: { label: "Talk to us", kind: "sales" },
    ctaNote: "Annual contracts, priced to your volume.",
  },
];

/**
 * What every plan gets regardless of price, lifted out of the cards.
 *
 * These were four rows inside each card, where a number beside "users" reads
 * as a restriction. Stated once above the cards they read as a promise, which
 * is what they actually are: neither seats nor connections are metered
 * anywhere in lib/billing.ts, so the old per-plan counts were advertising a
 * limit the product never enforced.
 */
export const UNIVERSAL_CAPACITY = {
  headline: "Unlimited team members · No per-connection charge",
  // "connect your whole stack" promised integrations that are not open. Two
  // connectors are built and waiting on their setup and four are not written,
  // so the sentence was selling a capability the buyer could not use on the
  // day they paid. The promise that survives is the pricing one: we do not
  // meter seats or connections, now or as connectors ship.
  detail:
    "On every plan, including Free. We don't charge per seat, and we won't charge per connection as connectors ship. Today that means spreadsheet import everywhere; HubSpot and Slack are built and need setting up, and are marked Planned where they appear.",
};

/**
 * The free plan, shown as a strip under the cards rather than a fourth card.
 *
 * It replaces the old 14-day card-required trial. A countdown is the wrong
 * shape for this product: signals accumulate, a draft is approved and sent,
 * and a reply lands days later — so a two-week clock tends to run out just
 * before the thing that would have convinced anyone. A standing free tier has
 * no clock to run out, and the upgrade prompt fires at the limit, when the
 * buyer is engaged and holding evidence.
 */
const FREE_LIMITS: PlanLimitSpec = { companies: 25, aiActions: 100 };

/**
 * Where a "start on this plan" button goes.
 *
 * The pricing table and the navbar both offer the free plan, and they have
 * to offer the same thing: the same URL, carrying the same plan, so a
 * visitor who presses either one is started on the plan they pressed. A
 * signed-in reader is sent to their dashboard instead, where a plan
 * parameter would mean nothing.
 */
export function startPlanHref(plan: string, base = "/sign-up"): string {
  return base === "/sign-up" ? `${base}?plan=${plan}` : base;
}

export const FREE_PLAN = {
  name: "Free",
  limits: FREE_LIMITS,
  cta: "Start free",
  // Literally true, and worth stating plainly because most "free tier"
  // buttons in this category open a card form. Signing up writes an
  // Organization on the free plan and touches Stripe nowhere — there is no
  // code path from sign-up to a payment method.
  note: "No card, now or later. No time limit.",
  /** Built from the limits above rather than typed beside them, so the
   *  sentence cannot end up quoting a number the app does not enforce. */
  summary:
    `Track ${capacityLabel(FREE_LIMITS.companies)} companies and ` +
    `${capacityLabel(FREE_LIMITS.aiActions)} AI actions a month, with your whole ` +
    `team included. Spreadsheet import, same as every plan.`,
};

/** The three terms a buyer stalls on, answered where they stall. */
export const METRIC_DEFINITIONS: { term: string; definition: string }[] = [
  {
    term: "Company tracked",
    definition:
      "One company in your workspace — imported, synced or added by hand — that Selryn scores for buying intent. Sample data and companies that are already customers don't count.",
  },
  {
    term: "AI action",
    definition:
      "One piece of work Selryn does for you — researching an account or drafting outreach. Scoring a company from signals you imported and ranking your list are not AI actions and are never counted against the allowance; only work that calls a model is.",
  },
  {
    term: "Data connection",
    definition:
      "A source Selryn reads from. Spreadsheet import works today on every plan. HubSpot and Slack are built and need setting up on this deployment. An inbox and a calendar are planned, not available. Connections are not metered on any plan.",
  },
  {
    // The question every metered plan gets asked, and the one place a product
    // is most tempted to invent a policy. There is no overage billing in
    // lib/billing.ts, so the honest answer is that nothing is charged.
    term: "What happens at the limit",
    definition:
      "Selryn stops taking on new companies and says so in the app. Nothing is deleted, nothing you already have stops working, and there is no overage charge — there is no overage billing in the product at all. You upgrade, or you remove companies you no longer follow.",
  },
];

/** Capabilities every plan gets. Only things that exist today. */
export const UNIVERSAL_FEATURES = [
  "Pipeline monitoring",
  "Explainable recommendations",
  "Human-controlled customer actions",
  "Your data is never used to train shared models",
  "Secure data handling",
  "Cancel anytime on monthly plans",
];

/** Rounded whole-percent saving from paying yearly, across the self-serve
 *  plans. Computed, so it can never contradict the prices. */
export const YEARLY_SAVING_PERCENT = (() => {
  const selfServe = PLAN_TIERS.filter((t) => t.selfServe && !t.customPrice);
  const savings = selfServe.map(
    (t) => 1 - t.yearlyCents / (t.monthlyCents * 12)
  );
  return Math.round(Math.min(...savings) * 100);
})();

/** "$99" / "$2,990" — whole dollars, no trailing ".00". */
/**
 * The currency Selryn charges in, in one place.
 *
 * Every published figure, every Stripe line item and the check that the two
 * agree all read from here. The alternative - a literal in the formatter, a
 * second one in the Checkout call, a third in the agreement check - is how a
 * site ends up advertising one number and charging another, which is the
 * single most expensive class of bug this file can produce.
 *
 * Canadian dollars. The prefix is written out rather than left as a bare "$"
 * because an unqualified dollar sign reads as USD to most of the web, and
 * CA$99 and US$99 are not the same price.
 */
export const CURRENCY = "cad";
export const CURRENCY_PREFIX = "CA$";

export function formatDollars(cents: number): string {
  return `${CURRENCY_PREFIX}${(cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`;
}

/** "CA$82.50" — always two decimals, for the yearly-to-monthly equivalent. */
export function formatDollarsExact(cents: number): string {
  return `${CURRENCY_PREFIX}${(cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export interface DisplayPrice {
  /** the big number, e.g. "$1,490" — or "Custom" on a quoted tier */
  amount: string;
  /** the unit beside it, e.g. "/year" — empty when the note carries it */
  period: string;
  /** the line under the price, e.g. "billed yearly" */
  note: string | null;
  /** the softer second line, e.g. "Equivalent to $124.17/month" */
  equivalent: string | null;
}

/**
 * Everything the price block of a card renders, for one plan and one cycle.
 * The card itself holds no pricing logic, so switching cycle updates these
 * few strings and nothing about the card's structure or height.
 */
export function displayPrice(tier: PlanTier, cycle: BillingCycle): DisplayPrice {
  if (tier.customPrice) {
    return {
      amount: "Custom",
      period: "",
      note: "Annual contract",
      equivalent: null,
    };
  }

  if (cycle === "monthly") {
    return {
      amount: formatDollars(tier.monthlyCents),
      period: "/month",
      note: "billed monthly",
      equivalent: null,
    };
  }

  return {
    amount: formatDollars(tier.yearlyCents),
    period: "/year",
    note: "billed yearly",
    equivalent: `Equivalent to ${formatDollarsExact(tier.yearlyCents / 12)}/month`,
  };
}

export function tierById(id: PlanId): PlanTier | undefined {
  return PLAN_TIERS.find((t) => t.id === id);
}
