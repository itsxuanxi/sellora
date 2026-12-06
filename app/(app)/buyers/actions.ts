"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { recordAudit } from "@/lib/security/audit";
import { encryptSecret, isEncryptionConfigured } from "@/lib/security/crypto";
import { can } from "@/lib/security/rbac";
import { actionError, type ActionResult } from "@/lib/types";
import { rescoreAllBuyers, rescoreBuyer, runBuyerAgent } from "@/lib/buyers/service";
import { applyProfile, proposeProfile, rejectProfile, revertToDefaults } from "@/lib/buyers/learning-service";
import {
  approveAndSendBuyerDraft,
  createBuyerDraft,
  rejectBuyerDraft,
  updateBuyerDraft,
} from "@/lib/buyers/drafts";

/**
 * Server actions for the Buyer Intelligence Agent. Every one resolves the
 * workspace from the session — never from input — and every write is scoped
 * by that orgId.
 */

function revalidateBuyers(id?: string) {
  revalidatePath("/buyers");
  revalidatePath("/agent");
  if (id) revalidatePath(`/buyers/${id}`);
}

function deny(): { ok: false; error: string } {
  return { ok: false, error: "Your role does not allow this." };
}

const id = z.string().trim().min(1).max(64);

// ── Agent runs ─────────────────────────────────────────────────────────────

export async function runDiscovery(input: { focus?: string }): Promise<ActionResult<{ runId: string; status: string; summary: string | null }>> {
  try {
    const session = await requireSession();
    if (!can(session.role, "opportunity:write")) return deny();
    const focus = z.string().trim().max(300).optional().parse(input.focus) || null;
    await recordAudit({ orgId: session.orgId, action: "agent.run_requested", actorId: session.id, metadata: { kind: "discover" } });
    const out = await runBuyerAgent({ orgId: session.orgId, kind: "discover", trigger: "manual", focus, requestedBy: session.id });
    revalidateBuyers();
    if (!out.ok) return { ok: false, error: out.message };
    return { ok: true, data: { runId: out.runId, status: out.status, summary: out.summary } };
  } catch (err) {
    return actionError(err, "The discovery run failed to start.");
  }
}

export async function runBuyerResearch(input: { accountId: string; kind: "research" | "monitor" | "recover" }): Promise<ActionResult<{ runId: string; status: string; summary: string | null }>> {
  try {
    const session = await requireSession();
    if (!can(session.role, "opportunity:write")) return deny();
    const accountId = id.parse(input.accountId);
    const kind = z.enum(["research", "monitor", "recover"]).parse(input.kind);
    await recordAudit({ orgId: session.orgId, action: "agent.run_requested", actorId: session.id, targetType: "account", targetId: accountId, metadata: { kind } });
    const out = await runBuyerAgent({ orgId: session.orgId, kind, trigger: "manual", accountId, requestedBy: session.id });
    revalidateBuyers(accountId);
    if (!out.ok) return { ok: false, error: out.message };
    return { ok: true, data: { runId: out.runId, status: out.status, summary: out.summary } };
  } catch (err) {
    return actionError(err, "The research run failed to start.");
  }
}

// ── Review ─────────────────────────────────────────────────────────────────

export async function reviewCandidate(input: { accountId: string; decision: "accept" | "dismiss" }): Promise<ActionResult> {
  try {
    const session = await requireSession();
    if (!can(session.role, "opportunity:write")) return deny();
    const accountId = id.parse(input.accountId);
    const decision = z.enum(["accept", "dismiss"]).parse(input.decision);
    const { count } = await db.account.updateMany({
      where: { id: accountId, orgId: session.orgId },
      data:
        decision === "accept"
          ? { discoveryStatus: "accepted", verified: true }
          : { discoveryStatus: "dismissed" },
    });
    if (count === 0) return { ok: false, error: "Buyer not found." };
    if (decision === "dismiss") {
      // A dismissal is feedback too: it teaches the scorer what a bad find looks like.
      await db.userFeedback.create({
        data: { orgId: session.orgId, accountId, label: "not_relevant", createdBy: session.id, note: "Dismissed from discovery" },
      });
    }
    await recordAudit({
      orgId: session.orgId,
      action: decision === "accept" ? "buyer.accepted" : "buyer.dismissed",
      actorId: session.id,
      targetType: "account",
      targetId: accountId,
    });
    await rescoreBuyer(session.orgId, accountId);
    revalidateBuyers(accountId);
    return { ok: true, data: undefined };
  } catch (err) {
    return actionError(err, "Could not update the buyer.");
  }
}

const FEEDBACK = ["relevant", "not_relevant", "meeting_booked", "qualified", "won"] as const;

export async function giveBuyerFeedback(input: { accountId: string; label: (typeof FEEDBACK)[number]; note?: string }): Promise<ActionResult> {
  try {
    const session = await requireSession();
    const accountId = id.parse(input.accountId);
    const label = z.enum(FEEDBACK).parse(input.label);
    const note = z.string().trim().max(500).optional().parse(input.note) || null;
    const owned = await db.account.count({ where: { id: accountId, orgId: session.orgId } });
    if (!owned) return { ok: false, error: "Buyer not found." };
    await db.userFeedback.create({ data: { orgId: session.orgId, accountId, label, note, createdBy: session.id } });
    revalidateBuyers(accountId);
    return { ok: true, data: undefined };
  } catch (err) {
    return actionError(err, "Could not save feedback.");
  }
}

export async function rescoreBuyers(): Promise<ActionResult<{ count: number }>> {
  try {
    const session = await requireSession();
    const count = await rescoreAllBuyers(session.orgId);
    revalidateBuyers();
    return { ok: true, data: { count } };
  } catch (err) {
    return actionError(err, "Could not re-rank buyers.");
  }
}

// ── Learning ───────────────────────────────────────────────────────────────

export async function proposeScoringUpdate(): Promise<ActionResult<{ created: boolean; basedOnFeedback: number }>> {
  try {
    const session = await requireSession();
    const out = await proposeProfile(session.orgId);
    revalidateBuyers();
    return { ok: true, data: { created: out.created, basedOnFeedback: out.basedOnFeedback } };
  } catch (err) {
    return actionError(err, "Could not analyse feedback.");
  }
}

export async function decideScoringUpdate(input: { profileId: string; decision: "apply" | "reject" | "revert" }): Promise<ActionResult> {
  try {
    const session = await requireSession();
    if (!can(session.role, "playbook:write")) return deny();
    const decision = z.enum(["apply", "reject", "revert"]).parse(input.decision);
    if (decision === "revert") {
      await revertToDefaults(session.orgId);
      await recordAudit({ orgId: session.orgId, action: "scoring.profile_reverted", actorId: session.id });
    } else {
      const profileId = id.parse(input.profileId);
      if (decision === "apply") await applyProfile(session.orgId, profileId, session.id);
      else await rejectProfile(session.orgId, profileId, session.id);
      await recordAudit({
        orgId: session.orgId,
        action: decision === "apply" ? "scoring.profile_applied" : "scoring.profile_rejected",
        actorId: session.id,
        targetType: "scoring_profile",
        targetId: profileId,
      });
    }
    revalidateBuyers();
    return { ok: true, data: undefined };
  } catch (err) {
    return actionError(err, err instanceof Error ? err.message : "Could not update scoring.");
  }
}

// ── Drafts ─────────────────────────────────────────────────────────────────

export async function draftForBuyer(input: { accountId: string; purpose: "outreach" | "reengagement" }): Promise<ActionResult<{ draftId: string }>> {
  try {
    const session = await requireSession();
    if (!can(session.role, "opportunity:write")) return deny();
    const accountId = id.parse(input.accountId);
    const purpose = z.enum(["outreach", "reengagement"]).parse(input.purpose);
    const draft = await createBuyerDraft({ orgId: session.orgId, accountId, purpose });
    revalidateBuyers(accountId);
    return { ok: true, data: { draftId: draft.id } };
  } catch (err) {
    // These errors are written for people (no evidence, suppressed, never engaged).
    return { ok: false, error: err instanceof Error ? err.message : "Could not write a draft." };
  }
}

export async function saveBuyerDraft(input: { draftId: string; subject: string; body: string }): Promise<ActionResult> {
  try {
    const session = await requireSession();
    await updateBuyerDraft(session.orgId, id.parse(input.draftId), z.string().min(1).max(200).parse(input.subject), z.string().min(1).max(8000).parse(input.body));
    revalidateBuyers();
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Could not save the draft." };
  }
}

export async function discardBuyerDraft(input: { draftId: string }): Promise<ActionResult> {
  try {
    const session = await requireSession();
    await rejectBuyerDraft(session.orgId, id.parse(input.draftId), session.id);
    revalidateBuyers();
    return { ok: true, data: undefined };
  } catch (err) {
    return actionError(err, "Could not discard the draft.");
  }
}

export async function sendBuyerDraft(input: {
  draftId: string;
  confirmedSubject: string;
  confirmedBody: string;
  confirmed: boolean;
}): Promise<ActionResult<{ simulated: boolean }>> {
  try {
    const session = await requireSession();
    if (!can(session.role, "action:execute")) return deny();
    const out = await approveAndSendBuyerDraft({
      orgId: session.orgId,
      userId: session.id,
      draftId: id.parse(input.draftId),
      confirmedSubject: input.confirmedSubject,
      confirmedBody: input.confirmedBody,
      confirmed: input.confirmed === true,
    });
    await recordAudit({ orgId: session.orgId, action: "buyer.draft_sent", actorId: session.id, targetType: "buyer_draft", targetId: input.draftId, metadata: { simulated: out.simulated } });
    revalidateBuyers();
    return { ok: true, data: out };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Could not send." };
  }
}

// ── Settings ───────────────────────────────────────────────────────────────

export async function saveAgentSettings(input: {
  anthropicApiKey?: string | null;
  aiMonthlyBudgetCents?: number;
  agentMonitoring?: boolean;
}): Promise<ActionResult> {
  try {
    const session = await requireSession();
    if (!can(session.role, "integration:connect")) return deny();
    const parsed = z
      .object({
        anthropicApiKey: z.string().trim().max(300).nullish(),
        aiMonthlyBudgetCents: z.number().int().min(0).max(1_000_000).optional(),
        agentMonitoring: z.boolean().optional(),
      })
      .parse(input);

    const data: { anthropicApiKey?: string | null; aiMonthlyBudgetCents?: number; agentMonitoring?: boolean } = {};
    if (parsed.anthropicApiKey !== undefined) {
      if (parsed.anthropicApiKey === null || parsed.anthropicApiKey === "") {
        data.anthropicApiKey = null;
      } else {
        if (!isEncryptionConfigured()) {
          return { ok: false, error: "Set ENCRYPTION_KEY on the server before storing a workspace API key, or use ANTHROPIC_API_KEY." };
        }
        data.anthropicApiKey = encryptSecret(parsed.anthropicApiKey);
      }
    }
    if (parsed.aiMonthlyBudgetCents !== undefined) data.aiMonthlyBudgetCents = parsed.aiMonthlyBudgetCents;
    if (parsed.agentMonitoring !== undefined) data.agentMonitoring = parsed.agentMonitoring;

    await db.settings.upsert({ where: { orgId: session.orgId }, update: data, create: { orgId: session.orgId, ...data } });
    await recordAudit({
      orgId: session.orgId,
      action: "settings.ai_updated",
      actorId: session.id,
      metadata: { keyChanged: parsed.anthropicApiKey !== undefined, budgetCents: parsed.aiMonthlyBudgetCents, monitoring: parsed.agentMonitoring },
    });
    revalidatePath("/settings");
    revalidateBuyers();
    return { ok: true, data: undefined };
  } catch (err) {
    return actionError(err, "Could not save agent settings.");
  }
}
