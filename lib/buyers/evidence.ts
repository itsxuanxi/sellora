import { SIGNAL_TYPES, type SignalType } from "@/lib/intent/config";

/**
 * The evidence verification guard.
 *
 * The agent proposes signals; this module decides what they are. A model can
 * be confidently wrong about a URL, a date or a quote, so nothing it says
 * about its own evidence is taken on trust. A claim is stored as `verified`
 * only when all of these hold:
 *
 *  1. Its source URL was actually returned by a web search *in this run*.
 *     The URL set is collected from the API's own `web_search_tool_result`
 *     blocks, not from anything the model wrote.
 *  2. It carries a supporting passage of real length.
 *  3. It has an event date that parses and is not in the future.
 *
 * Anything else is downgraded to `inferred` and labelled that way in every
 * screen, with the reason. The model cannot promote its own claims.
 *
 * Pure: no I/O, injectable clock, so every rule is a unit test.
 */

export type EvidenceKind = "verified" | "reported" | "inferred" | "demo";

export interface SignalClaim {
  signalType: string;
  title: string;
  sourceUrl?: string | null;
  citedText?: string | null;
  /** ISO date the real-world event happened. */
  occurredAt?: string | null;
}

export interface RunEvidence {
  /** Normalized URL → what the search API said about it. */
  seenSources: Map<string, { title: string; pageAge: string | null }>;
  /** Normalized URL → passages the API itself cited from that page. */
  citations: Map<string, string[]>;
}

export type Verdict =
  | {
      accepted: true;
      kind: "verified" | "inferred";
      confidence: "high" | "medium" | "low";
      sourceUrl: string | null;
      occurredAt: Date;
      /** Every rule's outcome, shown on the evidence card. */
      reasons: string[];
    }
  | { accepted: false; reason: string };

export const MIN_QUOTE_CHARS = 20;
const MAX_FUTURE_SKEW_MS = 36 * 60 * 60 * 1000; // time zones, not prophecy
const EARLIEST_PLAUSIBLE = Date.UTC(2000, 0, 1);

const TRACKING_PARAMS = /^(utm_|fbclid$|gclid$|mc_cid$|mc_eid$|ref$|ref_src$)/i;

/** Normalizes a URL so the same page compares equal however it was written. */
export function normalizeUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  url.hash = "";
  url.hostname = url.hostname.toLowerCase().replace(/^www\./, "");
  for (const key of [...url.searchParams.keys()]) {
    if (TRACKING_PARAMS.test(key)) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  let out = `${url.hostname}${url.pathname.replace(/\/+$/, "")}`;
  const qs = url.searchParams.toString();
  if (qs) out += `?${qs}`;
  return out;
}

function normText(s: string): string {
  return s.toLowerCase().replace(/[“”"'’`]/g, "").replace(/\s+/g, " ").trim();
}

/** True when one passage contains a substantial run of the other. */
export function quoteMatches(claimed: string, cited: string): boolean {
  const a = normText(claimed);
  const b = normText(cited.replace(/\.\.\.$|…$/, ""));
  if (a.length < MIN_QUOTE_CHARS || b.length < MIN_QUOTE_CHARS) return false;
  if (a.includes(b) || b.includes(a)) return true;
  // Overlap on a 40-char window: citations are truncated at ~150 chars, so the
  // model's quote is often longer than, or offset from, what the API cited.
  const window = Math.min(40, a.length, b.length);
  for (let i = 0; i + window <= b.length; i += 10) {
    if (a.includes(b.slice(i, i + window))) return true;
  }
  return false;
}

function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function isKnownSignalType(t: string): t is SignalType {
  return (SIGNAL_TYPES as string[]).includes(t);
}

export function verifyClaim(claim: SignalClaim, run: RunEvidence, now: Date): Verdict {
  if (!isKnownSignalType(claim.signalType)) {
    return { accepted: false, reason: `Unknown signal type "${claim.signalType}".` };
  }
  if (!claim.title?.trim()) {
    return { accepted: false, reason: "A signal needs a title." };
  }

  const reasons: string[] = [];
  const occurred = parseDate(claim.occurredAt);
  if (occurred && occurred.getTime() > now.getTime() + MAX_FUTURE_SKEW_MS) {
    return { accepted: false, reason: "Event date is in the future." };
  }
  if (occurred && occurred.getTime() < EARLIEST_PLAUSIBLE) {
    return { accepted: false, reason: "Event date is implausibly old." };
  }

  const url = normalizeUrl(claim.sourceUrl);
  const seen = url ? run.seenSources.get(url) : undefined;
  const quote = claim.citedText?.trim() ?? "";

  let verified = true;

  if (!claim.sourceUrl) {
    verified = false;
    reasons.push("No source given — recorded as the agent's inference.");
  } else if (!url) {
    verified = false;
    reasons.push("Source is not a valid web address.");
  } else if (!seen) {
    verified = false;
    reasons.push("Source was not returned by any search in this run, so it could not be checked.");
  } else {
    reasons.push(`Source returned by search: ${seen.title || url}.`);
  }

  if (quote.length < MIN_QUOTE_CHARS) {
    verified = false;
    reasons.push("No supporting passage quoted.");
  }

  if (!occurred) {
    verified = false;
    reasons.push("No event date — cannot judge how recent this is.");
  }

  // Quote check against the API's own citations for that page, when present.
  let quoteConfirmed = false;
  if (verified && url) {
    const cited = run.citations.get(url) ?? [];
    quoteConfirmed = cited.some((c) => quoteMatches(quote, c));
    reasons.push(
      quoteConfirmed
        ? "Quoted passage matches the search API's citation."
        : "Quoted passage not matched to a citation; source link still verified."
    );
  }

  const occurredAt = occurred ?? now;

  if (!verified) {
    return {
      accepted: true,
      kind: "inferred",
      confidence: "low",
      // Keep a link that was given even if unchecked: a person can open it.
      sourceUrl: claim.sourceUrl && url ? claim.sourceUrl : null,
      occurredAt,
      reasons,
    };
  }
  return {
    accepted: true,
    kind: "verified",
    confidence: quoteConfirmed ? "high" : "medium",
    sourceUrl: claim.sourceUrl!,
    occurredAt,
    reasons,
  };
}
