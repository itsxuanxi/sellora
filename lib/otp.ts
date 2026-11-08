import "server-only";
import { createHash, randomInt } from "node:crypto";

/**
 * One-time sign-in codes for the built-in auth mode. Works with either an
 * email address or a phone number as the identifier.
 */

export const OTP_TTL_MINUTES = 10;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_SECONDS = 60;

export type OtpChannel = "email" | "phone";

export interface NormalizedIdentifier {
  value: string;
  channel: OtpChannel;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * E.164, which is what an SMS provider requires: a leading `+`, a country
 * code that does not start with 0, and at most 15 digits in total.
 *
 * This used to be `/^\+?\d{6,15}$/` — the `+` optional. Two things followed
 * from that, both bad and neither visible until someone tried to sign in:
 *
 *  - The number was the account key, so "4388557668" and "+14388557668"
 *    were two different people. One human, two workspaces, and whichever
 *    one they typed second looked like a brand-new account with none of
 *    their data in it.
 *  - Twilio guesses the country from the sending number's own country,
 *    so a bare North American number happens to arrive while anything
 *    else is misrouted or refused. Relying on that is relying on where
 *    the Twilio number was bought.
 *
 * An earlier version of this note claimed Twilio rejects a number with no
 * country code outright and that no code ever arrived. That was wrong: the
 * message log shows bare numbers being normalised and delivered. The
 * account-key problem above is real on its own, and it is the reason.
 */
const PHONE_RE = /^\+[1-9]\d{6,14}$/;

/** What we used to accept, kept only to tell the two failures apart. */
const PHONE_MISSING_COUNTRY_CODE_RE = /^\d{6,15}$/;

function stripPhonePunctuation(raw: string): string {
  return raw.trim().replace(/[\s\-()]/g, "");
}

/**
 * Accepts an email or an E.164 phone number (spaces/dashes/parens
 * tolerated) and returns the canonical form, or null if it's neither.
 */
export function normalizeIdentifier(raw: string): NormalizedIdentifier | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.includes("@")) {
    const email = trimmed.toLowerCase();
    return EMAIL_RE.test(email) && email.length <= 200
      ? { value: email, channel: "email" }
      : null;
  }
  const phone = stripPhonePunctuation(trimmed);
  return PHONE_RE.test(phone) ? { value: phone, channel: "phone" } : null;
}

/**
 * Did they type a plausible phone number and leave the country code off?
 *
 * Only ever used to choose the error message. "Enter a valid email address
 * or phone number" is useless to someone who entered their phone number and
 * believes it is valid — it is, it just isn't dialable from anywhere else.
 */
export function phoneNeedsCountryCode(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes("@")) return false;
  return PHONE_MISSING_COUNTRY_CODE_RE.test(stripPhonePunctuation(trimmed));
}

export function generateOtpCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

export function hashOtpCode(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}
