import {
  SCORE_BANDS,
  SIGNAL_LABELS,
  type SignalType,
} from "@/lib/intent/config";

/**
 * How Buyer Intent is read by a person.
 *
 * Everything here is pure and deterministic: the number comes from
 * `computeIntentScore`, and this module only decides how to *describe* it —
 * which band it falls in, whether each piece of evidence was observed or
 * inferred, how well a company matches the ICP, and who to contact next.
 *
 * Two rules hold throughout, and the tests pin both:
 *
 *  1. Nothing is invented. A budget, a timeline or a decision-maker is only
 *     reported when a dated record supports it; otherwise the answer is "no
 *     evidence", not a guess.
 *  2. A score is a prioritisation aid, never a probability of purchase.
 */

/* ─────────────────────────── intent bands ─────────────────────────── */

export type IntentBand = "high" | "medium" | "low";

/** Same cut-offs the scorer has always used; only the vocabulary changed. */
export function intentBand(score: number): IntentBand {
  if (score >= SCORE_BANDS.hot) return "high";
  if (score >= SCORE_BANDS.warm) return "medium";
  return "low";
}

export const BAND_LABEL: Record<IntentBand, string> = {
  high: "High intent",
  medium: "Medium intent",
  low: "Low intent",
};

/** Shown wherever a score is. Deliberately blunt. */
export const SCORE_DISCLAIMER =
  "An intent score ranks companies by dated, observable signals. It is a way to decide where to look first — not a probability that anyone will buy.";

/* ───────────────────────────── evidence ───────────────────────────── */

/**
 * Signal types Selryn derives from other records rather than seeing directly.
 * "No activity" is an absence; "comparing alternatives" is read from a pattern
 * of visits; hiring pace and headcount growth are trends computed over
 * snapshots. Each is useful, and each is an inference.
 */
const DERIVED_SIGNAL_TYPES: ReadonlySet<string> = new Set([
  "no_activity",
  "competitor_research",
  "hiring_velocity_up",
  "headcount_growth",
  "reactivated_account",
]);

/** Provider kinds that represent a record someone actually supplied. */
const SUPPLIED_SOURCE_KINDS: ReadonlySet<string> = new Set([
  "csv",
  "manual",
  "api",
  "crm",
]);

export type EvidenceBasis = "observed" | "inferred";

export interface EvidenceClassification {
  /**
   * `observed`: a dated record from a named source says this happened.
   * `inferred`: Selryn derived it, or nothing names where it came from.
   */
  basis: EvidenceBasis;
  /** Sample data is orthogonal to basis: a demo row can be either. */
  isSample: boolean;
  /** One line a reader can use to see why it was classified that way. */
  reason: string;
}

export function classifyEvidence(input: {
  signalType: string;
  sourceKind?: string | null;
  sourceUrl?: string | null;
  accountIsSample?: boolean | null;
}): EvidenceClassification {
  const isSample = input.sourceKind === "mock" || Boolean(input.accountIsSample);

  if (DERIVED_SIGNAL_TYPES.has(input.signalType)) {
    return {
      basis: "inferred",
      isSample,
      reason: "Derived by Selryn from a pattern across other records.",
    };
  }
  const named =
    Boolean(input.sourceUrl) ||
    (input.sourceKind != null && SUPPLIED_SOURCE_KINDS.has(input.sourceKind)) ||
    input.sourceKind === "mock";
  if (!named) {
    return {
      basis: "inferred",
      isSample,
      reason: "No source is recorded for this signal, so it is treated as an estimate.",
    };
  }
  return {
    basis: "observed",
    isSample,
    reason: input.sourceUrl
      ? "A dated record with a source link."
      : "A dated record from a named source.",
  };
}

/** "today", "3 days ago", "6 weeks ago" — for evidence rows. */
export function recencyLabel(occurredAt: Date, now: Date = new Date()): string {
  const days = Math.max(
    0,
    Math.floor((now.getTime() - occurredAt.getTime()) / 86_400_000)
  );
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.round(days / 7)} weeks ago`;
  return `${Math.round(days / 30)} months ago`;
}

export type Freshness = "fresh" | "recent" | "ageing";

export function freshness(occurredAt: Date, now: Date = new Date()): Freshness {
  const days = (now.getTime() - occurredAt.getTime()) / 86_400_000;
  if (days <= 7) return "fresh";
  if (days <= 30) return "recent";
  return "ageing";
}

/* ────────────────────────────── ICP fit ───────────────────────────── */

export interface IcpCriteria {
  industries: string[];
  regions: string[];
  companySizes: string[];
  buyerTitles: string[];
}

export function parseList(value: string | null | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function icpCriteria(
  icp: {
    industries?: string | null;
    regions?: string | null;
    companySizes?: string | null;
    buyerTitles?: string | null;
  } | null
): IcpCriteria {
  return {
    industries: parseList(icp?.industries),
    regions: parseList(icp?.regions),
    companySizes: parseList(icp?.companySizes),
    buyerTitles: parseList(icp?.buyerTitles),
  };
}

export type FitLabel = "Strong" | "Partial" | "Weak" | "Unknown";

export interface IcpFit {
  /** 0–100 over the dimensions that could be checked; null when none could. */
  score: number | null;
  label: FitLabel;
  matched: string[];
  missed: string[];
  /** Dimensions we could not judge — never counted against the company. */
  unknown: string[];
}

const norm = (s: string) => s.trim().toLowerCase();

function listIncludes(list: string[], value: string): boolean {
  const v = norm(value);
  return list.some((item) => {
    const i = norm(item);
    return i === v || i.includes(v) || v.includes(i);
  });
}

/**
 * Fit against the workspace's own ICP, on the three firmographic dimensions
 * Selryn actually stores. A dimension is judged only if both sides are known:
 * an account with no recorded region is "unknown", not a miss, and an ICP with
 * no regions listed excludes nobody. "Strong" needs at least two dimensions
 * checked, so a single matching field can never read as a strong fit.
 */
export function icpFit(
  account: {
    industry?: string | null;
    region?: string | null;
    companySize?: string | null;
  },
  criteria: IcpCriteria
): IcpFit {
  const matched: string[] = [];
  const missed: string[] = [];
  const unknown: string[] = [];

  const dims: [string, string | null | undefined, string[]][] = [
    ["Industry", account.industry, criteria.industries],
    ["Location", account.region, criteria.regions],
    ["Company size", account.companySize, criteria.companySizes],
  ];

  for (const [name, value, wanted] of dims) {
    if (!value || wanted.length === 0) {
      unknown.push(name);
      continue;
    }
    // Size ranges are compared exactly; the others by containment, so
    // "Sweden" matches a "Nordics, Sweden" entry and vice versa.
    const hit =
      name === "Company size"
        ? wanted.some((w) => norm(w) === norm(value))
        : listIncludes(wanted, value);
    (hit ? matched : missed).push(name);
  }

  const checked = matched.length + missed.length;
  if (checked === 0) {
    return { score: null, label: "Unknown", matched, missed, unknown };
  }
  const score = Math.round((matched.length / checked) * 100);
  let label: FitLabel = "Weak";
  if (score >= 80 && checked >= 2) label = "Strong";
  else if (score >= 50) label = "Partial";
  return { score, label, matched, missed, unknown };
}

/* ───────────────────── timeline & readiness indicators ───────────────────── */

export interface DatedSignal {
  signalType: string;
  occurredAt: Date;
}

export interface Indicator {
  label: string;
  /** The signals that justify the label. Empty means "no evidence". */
  basis: string[];
  supported: boolean;
}

const label = (t: string) => SIGNAL_LABELS[t as SignalType] ?? t;

function within(s: DatedSignal, days: number, now: Date) {
  return (now.getTime() - s.occurredAt.getTime()) / 86_400_000 <= days;
}

/**
 * Where the buyer appears to be in their own process, from evidence only.
 * These describe what has been *seen*, not a date they will buy.
 */
export function timelineIndicator(
  signals: DatedSignal[],
  now: Date = new Date()
): Indicator {
  const evaluating = signals.filter(
    (s) =>
      [
        "procurement_started",
        "legal_review_started",
        "security_review_started",
        "demo_requested",
        "proposal_opened",
      ].includes(s.signalType) && within(s, 45, now)
  );
  if (evaluating.length > 0) {
    return {
      label: "Evaluating now",
      basis: evaluating.map((s) => label(s.signalType)),
      supported: true,
    };
  }
  const planning = signals.filter(
    (s) =>
      [
        "funding_round",
        "job_surge",
        "new_hiring_leader",
        "leadership_change",
        "product_launch",
        "new_region",
      ].includes(s.signalType) && within(s, 90, now)
  );
  if (planning.length > 0) {
    return {
      label: "Early signs of planning",
      basis: planning.map((s) => label(s.signalType)),
      supported: true,
    };
  }
  return { label: "No timing evidence", basis: [], supported: false };
}

/** Budget or purchase-readiness — only when a record actually says so. */
export function readinessIndicator(
  signals: DatedSignal[],
  now: Date = new Date()
): Indicator {
  const ready = signals.filter(
    (s) =>
      ["procurement_started", "legal_review_started", "security_review_started"].includes(
        s.signalType
      ) && within(s, 120, now)
  );
  if (ready.length > 0) {
    return {
      label: "Buying process under way",
      basis: ready.map((s) => label(s.signalType)),
      supported: true,
    };
  }
  const funded = signals.filter((s) => s.signalType === "funding_round" && within(s, 180, now));
  if (funded.length > 0) {
    return {
      label: "Recent funding on record",
      basis: funded.map((s) => label(s.signalType)),
      supported: true,
    };
  }
  return { label: "No budget evidence", basis: [], supported: false };
}

/* ───────────────────────────── next best action ───────────────────────────── */

export interface ContactLike {
  id: string;
  name: string;
  position?: string | null;
  email?: string | null;
}

export interface NextAction {
  /** Null when no contact is linked — we never invent a decision-maker. */
  contact: ContactLike | null;
  contactReason: string;
  timing: { label: string; detail: string };
  action: string;
  followUps: string[];
}

/** Titles that sign for things when the workspace hasn't named its own. */
const GENERIC_DECISION_TITLES = [
  "ceo",
  "founder",
  "chief",
  "president",
  "owner",
  "vp",
  "head of",
  "director",
];

export function pickContact(
  contacts: ContactLike[],
  buyerTitles: string[]
): { contact: ContactLike | null; reason: string } {
  if (contacts.length === 0) {
    return {
      contact: null,
      reason: "No contact is linked to this company yet. Identify the decision-maker before reaching out.",
    };
  }
  const has = (c: ContactLike, hints: string[]) =>
    hints.some((h) => norm(c.position ?? "").includes(norm(h)));
  const ranked = [...contacts]
    .map((c) => ({
      c,
      rank: has(c, buyerTitles) ? 3 : has(c, GENERIC_DECISION_TITLES) ? 2 : c.email ? 1 : 0,
    }))
    .sort((a, b) => b.rank - a.rank);
  const best = ranked[0];
  const reason =
    best.rank === 3
      ? `Their title matches one you listed as a buyer${best.c.position ? ` (${best.c.position})` : ""}.`
      : best.rank === 2
        ? `Senior title (${best.c.position}) — none of the buyer titles you listed match.`
        : "The only contact on record; the title does not confirm they decide.";
  return { contact: best.c, reason };
}

/** Signals about someone's own browsing: good for timing, bad to quote. */
const WATCHING_SIGNALS: ReadonlySet<string> = new Set([
  "pricing_page_viewed",
  "demo_page_viewed",
  "repeat_site_visit",
  "competitor_research",
  "email_opened",
  "email_clicked",
]);

export function recommendNextAction(input: {
  band: IntentBand;
  signals: DatedSignal[];
  contacts: ContactLike[];
  buyerTitles: string[];
  now?: Date;
}): NextAction {
  const now = input.now ?? new Date();
  const { contact, reason } = pickContact(input.contacts, input.buyerTitles);
  const newest = [...input.signals].sort(
    (a, b) => b.occurredAt.getTime() - a.occurredAt.getTime()
  )[0];
  const ageDays = newest
    ? (now.getTime() - newest.occurredAt.getTime()) / 86_400_000
    : Infinity;

  let timing: NextAction["timing"];
  if (input.band === "high" && ageDays <= 7) {
    timing = { label: "Today", detail: "Strong evidence and the newest signal is under a week old." };
  } else if (input.band !== "low" && ageDays <= 14) {
    timing = { label: "This week", detail: "Evidence is real but not urgent; the newest signal is under two weeks old." };
  } else if (input.band === "low") {
    timing = { label: "Monitor", detail: "Not enough evidence to act on. Revisit when new signals arrive." };
  } else {
    timing = { label: "Soon, with a fresh reason", detail: "The strongest signals are ageing; look for something newer before you write." };
  }

  const strongest = [...input.signals].sort(
    (a, b) => b.occurredAt.getTime() - a.occurredAt.getTime()
  )[0];
  let action: string;
  if (input.band === "low" || !strongest) {
    action = "Hold outreach. Watch for new signals rather than contacting on thin evidence.";
  } else if (!contact) {
    action = `Find who owns this decision, then reference “${label(strongest.signalType)}”.`;
  } else if (WATCHING_SIGNALS.has(strongest.signalType)) {
    // A page view tells you when to write, not what to say. Quoting it back at
    // someone reads as surveillance, so the recommendation uses it for timing.
    action = `Contact ${contact.name}. “${label(strongest.signalType)}” tells you when to reach out — lead with their problem, not with what you saw them do.`;
  } else {
    action = `Contact ${contact.name} and open with “${label(strongest.signalType)}” — the most recent thing you can point to.`;
  }

  const followUps =
    input.band === "low"
      ? ["Re-check after the next signal import."]
      : [
          "If there is no reply in three business days, follow up once with a new reason, not a nudge.",
          "Log the outcome so you can see which signals lead to meetings.",
        ];

  return { contact, contactReason: reason, timing, action, followUps };
}
