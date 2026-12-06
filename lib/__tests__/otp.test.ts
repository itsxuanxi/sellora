import { test } from "node:test";
import assert from "node:assert/strict";
import {
  generateOtpCode,
  hashOtpCode,
  normalizeIdentifier,
  phoneNeedsCountryCode,
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_SECONDS,
  OTP_TTL_MINUTES,
} from "@/lib/otp";

// The identifier is the account key AND the delivery address. Anything it
// accepts that an SMS provider will not is an account that can be created
// and then never signed into again.

test("a phone number is only accepted in E.164", () => {
  assert.deepEqual(normalizeIdentifier("+14165550133"), {
    value: "+14165550133",
    channel: "phone",
  });
  assert.deepEqual(normalizeIdentifier("+86 138 0013 8000"), {
    value: "+8613800138000",
    channel: "phone",
  });
  assert.deepEqual(normalizeIdentifier(" +1 (416) 555-0133 "), {
    value: "+14165550133",
    channel: "phone",
  });
});

test("a phone number with no country code is refused, not silently accepted", () => {
  // It used to be accepted. Twilio then rejected the send, and the account
  // was keyed on a string no provider could reach.
  assert.equal(normalizeIdentifier("4165550133"), null);
  assert.equal(normalizeIdentifier("416 555 0133"), null);
  assert.ok(phoneNeedsCountryCode("4165550133"));
  assert.ok(phoneNeedsCountryCode("(416) 555-0133"));
});

test("the country-code hint is only offered when that is the problem", () => {
  assert.equal(phoneNeedsCountryCode("+14165550133"), false);
  assert.equal(phoneNeedsCountryCode("alex@example.com"), false);
  assert.equal(phoneNeedsCountryCode("not a phone"), false);
  assert.equal(phoneNeedsCountryCode(""), false);
});

test("one person cannot end up as two accounts via the same number", () => {
  // The whole point of canonicalising: every way of writing one number has
  // to land on one string, because that string is the account.
  const written = ["+14165550133", "+1 416 555 0133", "+1 (416) 555-0133", "+1-416-555-0133"];
  const canonical = new Set(written.map((w) => normalizeIdentifier(w)?.value));
  assert.equal(canonical.size, 1, [...canonical].join(" / "));
});

test("a country code may not start with zero, and 15 digits is the ceiling", () => {
  assert.equal(normalizeIdentifier("+0416555013"), null);
  assert.equal(normalizeIdentifier("+1234567890123456"), null); // 16 digits
  assert.ok(normalizeIdentifier("+123456789012345")); // 15, the E.164 maximum
});

test("an email identifier is lower-cased and bounded", () => {
  assert.deepEqual(normalizeIdentifier("  Alex@Example.COM "), {
    value: "alex@example.com",
    channel: "email",
  });
  assert.equal(normalizeIdentifier("alex@"), null);
  assert.equal(normalizeIdentifier("@example.com"), null);
  assert.equal(normalizeIdentifier(`${"a".repeat(200)}@example.com`), null);
});

test("codes are six digits, including the ones with leading zeros", () => {
  for (let i = 0; i < 200; i++) {
    assert.match(generateOtpCode(), /^\d{6}$/);
  }
});

test("a code is stored hashed, never as itself", () => {
  const code = "018011";
  const hash = hashOtpCode(code);
  assert.notEqual(hash, code);
  assert.equal(hash, hashOtpCode(code), "hashing is not stable");
  assert.notEqual(hash, hashOtpCode("018012"));
  assert.match(hash, /^[0-9a-f]{64}$/);
});

test("the limits are the ones the UI and the rate limiter assume", () => {
  // The sign-in form counts down from 60 with its own timer; if these move
  // apart the resend button offers itself before the server will honour it.
  assert.equal(OTP_RESEND_SECONDS, 60);
  assert.ok(OTP_TTL_MINUTES > OTP_RESEND_SECONDS / 60, "a code expires before it can be resent");
  assert.ok(OTP_MAX_ATTEMPTS >= 3 && OTP_MAX_ATTEMPTS <= 10);
});
