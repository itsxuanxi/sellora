"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { prepareBuyers } from "@/lib/intent/autopilot";
import {
  createSandboxWorkspace,
  isClerkEnabled,
  provisionWorkspace,
} from "@/lib/auth";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import {
  createSession,
  destroySession,
  getLocalSessionUser,
} from "@/lib/local-auth";
import {
  generateOtpCode,
  hashOtpCode,
  normalizeIdentifier,
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_SECONDS,
  OTP_TTL_MINUTES,
  phoneNeedsCountryCode,
  type OtpChannel,
} from "@/lib/otp";
import { hashPassword, verifyPassword } from "@/lib/password";
import { isSmsEnabled, sendSms } from "@/lib/sms";
import { actionError, type ActionResult } from "@/lib/types";
import { signInSchema, signUpSchema } from "@/lib/validators";

/**
 * Built-in email/password auth. These actions are only reachable when Clerk
 * is not configured — with Clerk enabled, its components own these flows.
 */

export async function signUp(input: {
  name: string;
  email: string;
  password: string;
}): Promise<ActionResult> {
  if (isClerkEnabled) return { ok: false, error: "Managed sign-up is enabled." };
  try {
    const parsed = signUpSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0].message };
    }
    const { name, email, password } = parsed.data;

    const existing = await db.user.findUnique({ where: { email } });
    if (existing) {
      return { ok: false, error: "An account with this email already exists. Sign in instead." };
    }

    const user = await provisionWorkspace(
      `local_${crypto.randomUUID().replace(/-/g, "")}`,
      email,
      name,
      { passwordHash: hashPassword(password) }
    );
    await createSession(user.id);
  } catch (err) {
    return actionError(err, "Could not create your account. Please try again.");
  }
  redirect("/dashboard");
}

export async function signIn(input: {
  email: string;
  password: string;
}): Promise<ActionResult> {
  if (isClerkEnabled) return { ok: false, error: "Managed sign-in is enabled." };
  try {
    const parsed = signInSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0].message };
    }
    const { email, password } = parsed.data;

    const user = await db.user.findUnique({ where: { email } });
    if (!user?.passwordHash || !verifyPassword(password, user.passwordHash)) {
      return { ok: false, error: "Invalid email or password." };
    }
    await createSession(user.id);
  } catch (err) {
    return actionError(err, "Could not sign you in. Please try again.");
  }
  redirect("/dashboard");
}

// ── OTP (email / phone verification-code) sign-in ─────────────────────────

/**
 * Why we would not accept what they typed.
 *
 * A phone number with no country code is not a typo, so telling someone to
 * "enter a valid phone number" sends them off to re-read digits that were
 * right all along.
 */
function identifierError(raw: string): string {
  return phoneNeedsCountryCode(raw)
    ? "Add your country code — +1 416 555 0133, not 416 555 0133."
    : "Enter a valid email address or phone number.";
}

/**
 * Sends a 6-digit sign-in code to an email address or phone number.
 * Email codes go through Resend when a key is configured; without one (and
 * for SMS, until a provider is wired up) the code is returned as `devCode`
 * so the flow stays fully usable in development.
 */
export async function requestOtp(rawIdentifier: string): Promise<
  ActionResult<{ channel: OtpChannel; devCode?: string }>
> {
  if (isClerkEnabled) return { ok: false, error: "Managed sign-in is enabled." };
  try {
    const identifier = normalizeIdentifier(rawIdentifier);
    if (!identifier) {
      return { ok: false, error: identifierError(rawIdentifier) };
    }

    const existing = await db.verificationCode.findUnique({
      where: { identifier: identifier.value },
    });
    if (
      existing &&
      Date.now() - existing.createdAt.getTime() < OTP_RESEND_SECONDS * 1000
    ) {
      return {
        ok: false,
        error: `Please wait ${OTP_RESEND_SECONDS} seconds before requesting another code.`,
      };
    }

    // The code is only ever surfaced in the UI during local development.
    // In production it must reach the user through a real channel.
    const devMode = process.env.NODE_ENV !== "production";
    const code = generateOtpCode();
    const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000);
    await db.verificationCode.upsert({
      where: { identifier: identifier.value },
      create: { identifier: identifier.value, codeHash: hashOtpCode(code), expiresAt },
      update: { codeHash: hashOtpCode(code), expiresAt, attempts: 0, createdAt: new Date() },
    });

    if (identifier.channel === "email") {
      const result = await sendEmail({
        to: identifier.value,
        subject: `${code} is your Selryn sign-in code`,
        body: `Your Selryn sign-in code is:\n\n${code}\n\nIt expires in ${OTP_TTL_MINUTES} minutes. If you didn't request this, you can ignore this email.`,
      });
      if (result.simulated && !devMode) {
        return {
          ok: false,
          error: "Email delivery isn't set up yet. Please try again later.",
        };
      }
      return {
        ok: true,
        data: {
          channel: "email",
          ...(result.simulated && devMode ? { devCode: code } : {}),
        },
      };
    }

    if (isSmsEnabled) {
      try {
        await sendSms(
          identifier.value,
          `${code} is your Selryn sign-in code. It expires in ${OTP_TTL_MINUTES} minutes.`
        );
      } catch (err) {
        // The provider's own words go to the log, not to the visitor: they
        // name the account and its plan. A Twilio trial, for instance, can
        // only text numbers verified in its console and rejects every other
        // one with 21608 — which read as "Could not send the code. Please
        // try again." and invited the visitor to try again forever.
        console.error("[otp] SMS send failed", err);
        return {
          ok: false,
          error:
            "We couldn't text that number. Check it, or sign in with your email address instead.",
        };
      }
      return { ok: true, data: { channel: "phone" } };
    }
    // No SMS provider configured. Never leak the code in production; steer
    // the user to email instead.
    if (!devMode) {
      return {
        ok: false,
        error: "Phone sign-in isn't available yet — please sign in with your email.",
      };
    }
    return { ok: true, data: { channel: "phone", devCode: code } };
  } catch (err) {
    return actionError(err, "Could not send the code. Please try again.");
  }
}

/**
 * Verifies a sign-in code. Unknown identifiers get a fresh workspace
 * automatically (sign-up and sign-in are the same flow).
 */
export async function verifyOtp(
  rawIdentifier: string,
  code: string
): Promise<ActionResult> {
  if (isClerkEnabled) return { ok: false, error: "Managed sign-in is enabled." };
  try {
    const identifier = normalizeIdentifier(rawIdentifier);
    if (!identifier) {
      return { ok: false, error: identifierError(rawIdentifier) };
    }
    const cleanCode = code.trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      return { ok: false, error: "Enter the 6-digit code." };
    }

    const record = await db.verificationCode.findUnique({
      where: { identifier: identifier.value },
    });
    if (!record || record.expiresAt < new Date()) {
      return { ok: false, error: "This code has expired — request a new one." };
    }
    if (record.attempts >= OTP_MAX_ATTEMPTS) {
      return { ok: false, error: "Too many attempts — request a new code." };
    }
    if (record.codeHash !== hashOtpCode(cleanCode)) {
      await db.verificationCode.update({
        where: { id: record.id },
        data: { attempts: { increment: 1 } },
      });
      return { ok: false, error: "That code isn't right — check and try again." };
    }

    await db.verificationCode.delete({ where: { id: record.id } });

    const user =
      identifier.channel === "email"
        ? await db.user.findUnique({ where: { email: identifier.value } })
        : await db.user.findUnique({ where: { phone: identifier.value } });

    const sessionUser =
      user ??
      (await provisionWorkspace(
        `local_${crypto.randomUUID().replace(/-/g, "")}`,
        identifier.channel === "email" ? identifier.value : null,
        null,
        identifier.channel === "phone" ? { phone: identifier.value } : undefined
      ));

    await createSession(sessionUser.id);
  } catch (err) {
    return actionError(err, "Could not verify the code. Please try again.");
  }
  redirect("/dashboard");
}

/**
 * Opens a private sandbox workspace — the real product, seeded with sample
 * data, with every outbound side effect simulated.
 *
 * A visitor who already holds a sandbox session keeps it, so a refresh or a
 * second click does not throw away the work they have done in the tour.
 */
export async function signInToDemo(
  opts: { guided?: boolean } = {}
): Promise<ActionResult> {
  if (isClerkEnabled) return { ok: false, error: "Demo mode is disabled." };
  try {
    const existing = await getLocalSessionUser();
    if (!existing?.org.isSample) {
      const sandbox = await createSandboxWorkspace();
      await createSession(sandbox.id);
      // Drafted once the visitor is already inside: waiting for it here kept
      // them on a spinner. Sample drafts use the local template, so preparing
      // all of them is free, and the tour reaches the draft a few steps in.
      after(() =>
        prepareBuyers(sandbox.orgId, { limit: 20 }).catch((err) =>
          console.error("[sandbox] could not prepare drafts:", err)
        )
      );
    }
  } catch (err) {
    // Returned, not thrown: the caller renders the reason and offers a retry.
    // `redirect` below throws its own control-flow signal, so it must stay
    // outside this try or a successful entry would be reported as a failure.
    return actionError(err, "Could not open the sandbox workspace.");
  }
  redirect(opts.guided ? "/dashboard/buyers?tour=start" : "/dashboard");
}

export async function signOut(): Promise<void> {
  await destroySession();
  redirect("/");
}
