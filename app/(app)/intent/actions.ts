"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { actionError, type ActionResult } from "@/lib/types";
import { TONES } from "@/lib/constants";
import { SIGNAL_TYPES } from "@/lib/intent/config";
import { parseSignalsCsv } from "@/lib/intent/providers/csv-provider";
import { generateMockSignals, mockProvider } from "@/lib/intent/providers/mock-provider";
import { ingestDetectedSignals } from "@/lib/intent/import";
import {
  approveAndSendDraft,
  ensureDefaultCampaign,
  createOutreachDraftForAccount,
  editDraft,
  rejectDraft,
} from "@/lib/intent/drafts";
import { prepareBuyers } from "@/lib/intent/autopilot";
import { recordFeedback, type FeedbackLabel } from "@/lib/intent/feedback";
import { rescoreAccount } from "@/lib/intent/signals";

function revalidateIntent(campaignId?: string, accountId?: string) {
  revalidatePath("/intent");
  revalidatePath("/dashboard");
  revalidatePath("/next-actions");
  if (campaignId) revalidatePath(`/intent/${campaignId}`);
  if (accountId) revalidatePath(`/intent/company/${accountId}`);
}

const campaignSchema = z.object({
  name: z.string().trim().min(1, "Campaign name is required").max(120),
  industries: z.string().trim().max(400).optional().or(z.literal("")),
  regions: z.string().trim().max(400).optional().or(z.literal("")),
  companySizes: z.string().trim().max(200).optional().or(z.literal("")),
  targetTitles: z.string().trim().max(400).optional().or(z.literal("")),
  mustHave: z.string().trim().max(1000).optional().or(z.literal("")),
  exclusions: z.string().trim().max(1000).optional().or(z.literal("")),
  signalTypes: z.array(z.enum(SIGNAL_TYPES as [string, ...string[]])).default([]),
  minIntentScore: z.coerce.number().int().min(0).max(100).default(50),
  tone: z.enum(TONES).default("professional"),
  cta: z.string().trim().max(300).optional().or(z.literal("")),
  dailyRecommendations: z.coerce.number().int().min(1).max(200).default(10),
  requireApproval: z.coerce.boolean().default(true),
});

export async function createIntentCampaign(
  input: z.infer<typeof campaignSchema>
): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requireSession();
    const parsed = campaignSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
    const d = parsed.data;

    const campaign = await db.intentCampaign.create({
      data: {
        orgId: session.orgId,
        name: d.name,
        industries: d.industries || null,
        regions: d.regions || null,
        companySizes: d.companySizes || null,
        targetTitles: d.targetTitles || null,
        mustHave: d.mustHave || null,
        exclusions: d.exclusions || null,
        signalTypes: d.signalTypes.length ? d.signalTypes.join(",") : null,
        minIntentScore: d.minIntentScore,
        tone: d.tone,
        cta: d.cta || null,
        dailyRecommendations: d.dailyRecommendations,
        requireApproval: true, // MVP: sending always requires approval, regardless of input
      },
    });
    revalidateIntent();
    return { ok: true, data: { id: campaign.id } };
  } catch (err) {
    return actionError(err, "Could not create the campaign.");
  }
}

/** CSV import — real, user-supplied data. See providers/csv-provider.ts for
 * the expected column format. */
export async function importSignalsCsv(
  campaignId: string | null,
  csvText: string
): Promise<ActionResult<{ created: number; matched: number; signals: number; deduped: number; drafted: number; errors: string[] }>> {
  try {
    const session = await requireSession();
    campaignId = campaignId || (await ensureDefaultCampaign(session.orgId));
    const campaign = await db.intentCampaign.findFirst({
      where: { id: campaignId, orgId: session.orgId },
    });
    if (!campaign) return { ok: false, error: "Campaign not found." };

    const { detected, errors } = parseSignalsCsv(csvText);
    if (detected.length === 0) {
      return {
        ok: false,
        error: errors[0]?.message ?? "No valid rows found in the CSV.",
      };
    }

    const summary = await ingestDetectedSignals(session, campaignId, detected);
    const prepared = await prepareQuietly(session.orgId);
    revalidateIntent(campaignId);
    if (summary.limitMessage && summary.accountsCreated + summary.accountsMatched === 0) {
      return { ok: false, error: summary.limitMessage };
    }
    return {
      ok: true,
      data: {
        created: summary.accountsCreated,
        matched: summary.accountsMatched,
        signals: summary.signalsCreated,
        deduped: summary.signalsDeduped,
        drafted: prepared,
        errors: [
          ...errors.map((e) => `Row ${e.row}: ${e.message}`),
          ...(summary.skippedAtLimit > 0
            ? [`${summary.skippedAtLimit} row(s) skipped: ${summary.limitMessage}`]
            : []),
        ],
      },
    };
  } catch (err) {
    return actionError(err, "CSV import failed part-way — check the file and retry.");
  }
}

/** Demo-data detection — clearly labeled mock signals, never real facts.
 * Lets a user evaluate the full flow before wiring up a real provider. */
export async function runMockDetection(
  campaignId: string | null,
  companyNamesRaw: string
): Promise<ActionResult<{ created: number; matched: number; signals: number; deduped: number; drafted: number }>> {
  try {
    const session = await requireSession();
    campaignId = campaignId || (await ensureDefaultCampaign(session.orgId));
    const campaign = await db.intentCampaign.findFirst({
      where: { id: campaignId, orgId: session.orgId },
    });
    if (!campaign) return { ok: false, error: "Campaign not found." };

    const names = companyNamesRaw
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 25);
    if (names.length === 0) {
      return { ok: false, error: "Enter at least one company name, one per line." };
    }

    const detected = generateMockSignals(names);
    const summary = await ingestDetectedSignals(session, campaignId, detected);

    await db.integration.upsert({
      where: { orgId_provider: { orgId: session.orgId, provider: mockProvider.key } },
      update: { lastRunAt: new Date(), status: "CONNECTED" },
      create: { orgId: session.orgId, provider: mockProvider.key, status: "CONNECTED", lastRunAt: new Date() },
    });

    const prepared = await prepareQuietly(session.orgId);
    revalidateIntent(campaignId);
    return {
      ok: true,
      data: {
        created: summary.accountsCreated,
        matched: summary.accountsMatched,
        signals: summary.signalsCreated,
        deduped: summary.signalsDeduped,
        drafted: prepared,
      },
    };
  } catch (err) {
    return actionError(err, "Demo detection failed — please retry.");
  }
}

/** Preparation is a bonus on top of an import: its failure never fails one. */
async function prepareQuietly(orgId: string, accountId?: string): Promise<number> {
  try {
    const report = await prepareBuyers(orgId, { accountId });
    return report.drafted;
  } catch (err) {
    console.error("[autopilot] preparation failed:", err);
    return 0;
  }
}

export async function prepareNow(): Promise<ActionResult<{ drafted: number }>> {
  try {
    const session = await requireSession();
    const report = await prepareBuyers(session.orgId);
    revalidateIntent();
    return { ok: true, data: { drafted: report.drafted } };
  } catch (err) {
    return actionError(err, "Could not prepare drafts. Please try again.");
  }
}

const buyerContactSchema = z.object({
  name: z.string().trim().min(1, "Add the person's name.").max(120),
  position: z.string().trim().max(120),
  email: z.string().trim().email("Enter a valid email address."),
});

/**
 * Supplies the one thing a blocked brief was waiting for — a contact, or that
 * contact's email — then drafts straight away.
 */
export async function saveBuyerContact(
  accountId: string,
  contactId: string | null,
  input: { name: string; position: string; email: string }
): Promise<ActionResult<{ drafted: number }>> {
  try {
    const session = await requireSession();
    const parsed = buyerContactSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
    const account = await db.account.findFirst({ where: { id: accountId, orgId: session.orgId } });
    if (!account) return { ok: false, error: "Account not found." };

    const data = { ...parsed.data, position: parsed.data.position || null };
    if (contactId) {
      const { count } = await db.prospect.updateMany({
        where: { id: contactId, accountId, orgId: session.orgId },
        data,
      });
      if (count === 0) return { ok: false, error: "Contact not found." };
      // A draft already waiting now has someone to go to.
      await db.outreachDraft.updateMany({
        where: { accountId, orgId: session.orgId, status: "DRAFT", prospectId: null },
        data: { prospectId: contactId },
      });
    } else {
      const created = await db.prospect.create({
        data: {
          ...data,
          orgId: session.orgId,
          accountId,
          company: account.name,
          isSample: account.isSample,
        },
      });
      await db.outreachDraft.updateMany({
        where: { accountId, orgId: session.orgId, status: "DRAFT", prospectId: null },
        data: { prospectId: created.id },
      });
    }

    const drafted = await prepareQuietly(session.orgId, accountId);
    revalidateIntent(undefined, accountId);
    return { ok: true, data: { drafted } };
  } catch (err) {
    return actionError(err, "Could not save the contact.");
  }
}

export async function rescoreAccountNow(accountId: string): Promise<ActionResult> {
  try {
    const session = await requireSession();
    const account = await db.account.findFirst({ where: { id: accountId, orgId: session.orgId } });
    if (!account) return { ok: false, error: "Account not found." };
    await rescoreAccount(session, accountId);
    revalidateIntent(undefined, accountId);
    return { ok: true, data: undefined };
  } catch (err) {
    return actionError(err, "Scoring failed. Please try again.");
  }
}

export async function generateDraft(
  campaignId: string | null,
  accountId: string
): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requireSession();
    const draft = await createOutreachDraftForAccount(session, campaignId, accountId);
    revalidateIntent(draft.campaignId, accountId);
    revalidatePath("/dashboard");
    revalidatePath("/next-actions");
    return { ok: true, data: { id: draft.id } };
  } catch (err) {
    return actionError(err, "Could not generate an outreach draft.");
  }
}

/** Replaces a waiting draft with one built from the latest evidence. */
export async function redraft(accountId: string, draftId: string): Promise<ActionResult> {
  try {
    const session = await requireSession();
    const old = await db.outreachDraft.findFirst({
      where: { id: draftId, accountId, orgId: session.orgId, status: "DRAFT" },
    });
    if (!old) return { ok: false, error: "That draft is no longer waiting." };
    await createOutreachDraftForAccount(session, old.campaignId, accountId, {
      useModel: !session.org.isSample,
    });
    // Retired only once its replacement exists, so a failure keeps the old one,
    // and retired so it can't be approved from another screen.
    await db.outreachDraft.update({ where: { id: old.id }, data: { status: "REJECTED" } });
    revalidateIntent(old.campaignId, accountId);
    return { ok: true, data: undefined };
  } catch (err) {
    return actionError(err, "Could not redraft. The earlier draft is unchanged.");
  }
}

export async function approveDraft(draftId: string): Promise<ActionResult> {
  try {
    const session = await requireSession();
    const draft = await approveAndSendDraft(session, draftId);
    revalidateIntent(draft.campaignId, draft.accountId);
    return { ok: true, data: undefined };
  } catch (err) {
    return actionError(err, err instanceof Error ? err.message : "Send failed.");
  }
}

export async function rejectDraftAction(draftId: string): Promise<ActionResult> {
  try {
    const session = await requireSession();
    const draft = await rejectDraft(session, draftId);
    revalidateIntent(draft.campaignId, draft.accountId);
    return { ok: true, data: undefined };
  } catch (err) {
    return actionError(err, "Could not reject the draft.");
  }
}

export async function editDraftAction(
  draftId: string,
  subject: string,
  body: string
): Promise<ActionResult> {
  try {
    const session = await requireSession();
    const draft = await editDraft(session, draftId, subject, body);
    revalidateIntent(draft.campaignId, draft.accountId);
    return { ok: true, data: undefined };
  } catch (err) {
    return actionError(err, err instanceof Error ? err.message : "Could not save edits.");
  }
}

export async function markFeedback(
  accountId: string,
  label: FeedbackLabel,
  draftId?: string
): Promise<ActionResult> {
  try {
    const session = await requireSession();
    await recordFeedback(session, accountId, label, { draftId });
    revalidateIntent(undefined, accountId);
    return { ok: true, data: undefined };
  } catch (err) {
    return actionError(err, "Could not save feedback.");
  }
}
