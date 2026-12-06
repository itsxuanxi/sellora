import "server-only";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { decideSend } from "@/lib/followup/send-guard";
import { isSimulated } from "@/lib/sandbox";
import { SIGNAL_LABELS, type SignalType } from "@/lib/intent/config";
import { DEFAULT_MODEL } from "@/lib/buyers/config";
import { usageCostMicros } from "@/lib/buyers/budget";
import { createClaudeClient, type ClaudeClient } from "@/lib/buyers/agent/claude";
import { anthropicKeyFor, budgetState, contactHistory } from "@/lib/buyers/service";

/**
 * Evidence-grounded outreach and re-engagement drafts.
 *
 *  - A draft is written only around evidence a person can check (verified,
 *    reported or demo signals). No evidence, no draft: Selryn will not write
 *    a message around a guess.
 *  - Suppression is checked when drafting *and again* when sending.
 *  - Sending requires the exact confirmed text (lib/followup/send-guard.ts)
 *    and a claim that is never cleared, so a double click sends once.
 */

const SUPPRESSING = ["do_not_contact", "unsubscribed", "explicit_rejection"];

export type DraftPurpose = "outreach" | "reengagement";

async function isSuppressed(orgId: string, accountId: string): Promise<boolean> {
  const n = await db.recoveryExclusion.count({
    where: { orgId, reason: { in: SUPPRESSING }, opportunity: { accountId } },
  });
  return n > 0;
}

function localDraft(opts: {
  purpose: DraftPurpose;
  company: string;
  firstName: string | null;
  agency: string;
  offering: string | null;
  evidence: { title: string; signalType: string }[];
}) {
  const hi = opts.firstName ? `Hi ${opts.firstName},` : "Hi,";
  const lead = opts.evidence[0];
  const noticed = `I saw ${lead.title.charAt(0).toLowerCase()}${lead.title.slice(1)} at ${opts.company}.`;
  const what = opts.offering ? ` At ${opts.agency} we help teams with ${opts.offering.toLowerCase()}.` : "";
  if (opts.purpose === "reengagement") {
    return {
      subject: `${opts.company} — picking things back up?`,
      body: `${hi}\n\nWe spoke a while back and it went quiet, which is completely fine. ${noticed} That often changes priorities, so I wanted to check whether it makes sense to reconnect.${what}\n\nWould a short call in the next couple of weeks be useful? If not, no problem at all.\n\nBest,`,
    };
  }
  return {
    subject: `${SIGNAL_LABELS[lead.signalType as SignalType] ?? "A quick note"} at ${opts.company}`,
    body: `${hi}\n\n${noticed}${what}\n\nIf it would help, I can share how we have approached this for similar teams. Worth a short conversation?\n\nBest,`,
  };
}

function parseJsonObject(text: string): { subject?: string; body?: string } | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

export async function createBuyerDraft(opts: {
  orgId: string;
  accountId: string;
  purpose: DraftPurpose;
  client?: ClaudeClient;
}) {
  const account = await db.account.findFirst({
    where: { id: opts.accountId, orgId: opts.orgId },
    include: {
      prospects: { where: { email: { not: "" } }, select: { id: true, name: true, email: true, position: true }, take: 5 },
      org: { select: { name: true, isSample: true, icpProfile: { select: { offering: true } } } },
    },
  });
  if (!account) throw new Error("Buyer not found.");
  if (await isSuppressed(opts.orgId, account.id)) {
    throw new Error("This buyer is on a suppression list. Selryn will not draft outreach to them.");
  }

  const evidence = await db.buyingSignal.findMany({
    where: { orgId: opts.orgId, accountId: account.id, expired: false, evidenceKind: { in: ["verified", "reported", "demo"] } },
    orderBy: { occurredAt: "desc" },
    take: 3,
    select: { id: true, title: true, signalType: true, occurredAt: true, citedText: true, sourceUrl: true },
  });
  if (evidence.length === 0) {
    throw new Error("No checkable evidence on this buyer yet. Research them first — Selryn does not write outreach around a guess.");
  }

  if (opts.purpose === "reengagement") {
    const h = await contactHistory(opts.orgId, account.id);
    if (!h.everEngaged) throw new Error("This buyer never engaged, so there is nothing to re-engage. Use an outreach draft instead.");
  }

  const contact = account.prospects[0] ?? null;
  const agency = account.org.name;
  const offering = account.org.icpProfile?.offering ?? null;

  let draft = localDraft({
    purpose: opts.purpose,
    company: account.name,
    firstName: contact?.name.split(" ")[0] ?? null,
    agency,
    offering,
    evidence,
  });
  let aiSource: "claude" | "local" = "local";
  let runId: string | null = null;

  const apiKey = opts.client ? "injected" : await anthropicKeyFor(opts.orgId);
  const budget = await budgetState(opts.orgId);
  if (apiKey && !account.org.isSample && budget.decision.ok) {
    const model = process.env.ANTHROPIC_MODEL || DEFAULT_MODEL;
    const client = opts.client ?? createClaudeClient({ apiKey });
    const run = await db.agentRun.create({
      data: { orgId: opts.orgId, kind: "draft", trigger: "manual", goal: `Draft ${opts.purpose} for ${account.name}`, accountId: account.id, model },
    });
    runId = run.id;
    try {
      const res = await client.createMessage({
        model,
        max_tokens: 800,
        system: `You write short, specific B2B emails for ${agency}, a growth and marketing agency${offering ? ` that sells ${offering}` : ""}. Use ONLY the facts provided. Never invent results, clients, numbers or claims. No flattery, no hype, under 120 words, one clear low-pressure ask. ${opts.purpose === "reengagement" ? "This is a re-engagement: acknowledge the past conversation went quiet, name what changed, ask if it is worth reconnecting." : "Reference the specific event naturally."} Reply with JSON only: {"subject": "...", "body": "..."}. Leave the sign-off name off; the sender adds it.`,
        messages: [
          {
            role: "user",
            content: JSON.stringify({
              company: account.name,
              contact: contact ? { firstName: contact.name.split(" ")[0], title: contact.position } : null,
              evidence: evidence.map((e) => ({ event: e.title, date: e.occurredAt.toISOString().slice(0, 10), quote: e.citedText })),
            }),
          },
        ],
        tools: [],
      });
      const text = res.content.filter((b): b is { type: "text"; text: string } => b.type === "text").map((b) => b.text).join("");
      const parsed = parseJsonObject(text);
      if (parsed?.subject && parsed?.body) {
        draft = { subject: parsed.subject.slice(0, 200), body: parsed.body.slice(0, 4000) };
        aiSource = "claude";
      }
      await db.agentRun.update({
        where: { id: run.id, orgId: opts.orgId },
        data: {
          status: "DONE",
          turns: 1,
          inputTokens: res.usage.input_tokens ?? 0,
          outputTokens: res.usage.output_tokens ?? 0,
          costMicros: usageCostMicros(model, res.usage),
          finishedAt: new Date(),
          summary: aiSource === "claude" ? "Draft written." : "Model reply unusable; template used.",
        },
      });
    } catch (err) {
      await db.agentRun.update({
        where: { id: run.id, orgId: opts.orgId },
        data: { status: "FAILED", error: err instanceof Error ? err.message.slice(0, 500) : "error", finishedAt: new Date() },
      });
    }
  }

  return db.buyerDraft.create({
    data: {
      orgId: opts.orgId,
      accountId: account.id,
      prospectId: contact?.id ?? null,
      purpose: opts.purpose,
      subject: draft.subject,
      body: draft.body,
      toAddress: contact?.email ?? null,
      evidenceIds: JSON.stringify(evidence.map((e) => e.id)),
      aiSource,
      agentRunId: runId,
    },
  });
}

export async function updateBuyerDraft(orgId: string, draftId: string, subject: string, body: string) {
  const { count } = await db.buyerDraft.updateMany({
    where: { id: draftId, orgId, status: "DRAFT", sendClaimedAt: null },
    data: { subject: subject.slice(0, 200), body: body.slice(0, 8000) },
  });
  if (count === 0) throw new Error("Only an unsent draft can be edited.");
}

export async function rejectBuyerDraft(orgId: string, draftId: string, userId: string) {
  await db.buyerDraft.updateMany({
    where: { id: draftId, orgId, status: "DRAFT", sendClaimedAt: null },
    data: { status: "REJECTED", approvedBy: userId, approvedAt: new Date() },
  });
}

/** The only path from a draft to an inbox. */
export async function approveAndSendBuyerDraft(opts: {
  orgId: string;
  userId: string;
  draftId: string;
  confirmedSubject: string;
  confirmedBody: string;
  confirmed: boolean;
}) {
  const draft = await db.buyerDraft.findFirst({
    where: { id: opts.draftId, orgId: opts.orgId },
    include: { account: { select: { isSample: true } }, org: { select: { isSample: true, senderEmail: true, settings: { select: { resendApiKey: true } } } } },
  });
  const decision = decideSend(
    draft ? { status: draft.status, toAddress: draft.toAddress, subject: draft.subject, body: draft.body, sendClaimedAt: draft.sendClaimedAt, sentAt: draft.sentAt } : null,
    { confirmed: opts.confirmed, confirmedBody: opts.confirmedBody, confirmedSubject: opts.confirmedSubject }
  );
  if (!decision.allowed) throw new Error(decision.message);
  if (draft!.status !== "DRAFT") throw new Error("This draft was already decided.");

  // Suppression can change between drafting and sending.
  if (await isSuppressed(opts.orgId, draft!.accountId)) {
    throw new Error("This buyer was added to a suppression list after the draft was written. Not sent.");
  }

  // Claim atomically: only one request can move sendClaimedAt from null.
  const claim = await db.buyerDraft.updateMany({
    where: { id: draft!.id, orgId: opts.orgId, sendClaimedAt: null, status: "DRAFT" },
    data: { sendClaimedAt: new Date(), status: "APPROVED", approvedBy: opts.userId, approvedAt: new Date() },
  });
  if (claim.count === 0) throw new Error("This draft is already being sent.");

  let result;
  try {
    result = await sendEmail({
      to: draft!.toAddress!,
      subject: draft!.subject,
      body: draft!.body,
      orgApiKey: draft!.org.settings?.resendApiKey,
      from: draft!.org.senderEmail,
      sandbox: isSimulated({ orgIsSample: draft!.org.isSample, recordIsSample: draft!.account.isSample }),
    });
  } catch (err) {
    // The claim stands: after a transport error we cannot know whether the
    // provider accepted it, so this row is never retried (see send-guard).
    await db.buyerDraft.update({ where: { id: draft!.id, orgId: opts.orgId }, data: { status: "FAILED" } });
    throw new Error(
      `Sending failed${err instanceof Error ? `: ${err.message.slice(0, 160)}` : ""}. Check whether it arrived before writing a new draft.`
    );
  }

  await db.buyerDraft.update({ where: { id: draft!.id, orgId: opts.orgId }, data: { status: "SENT", sentAt: new Date() } });
  return { simulated: result.simulated };
}

