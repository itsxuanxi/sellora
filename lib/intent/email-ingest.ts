import "server-only";
import { db } from "@/lib/db";
import { deriveEmailSignals, type EmailMessage } from "@/lib/intent/email-signals";
import { rescoreAccountForOrg, upsertSignal } from "@/lib/intent/signals";

/** Correspondence older than this no longer changes who to contact today. */
const LOOKBACK_DAYS = 120;
export const EMAIL_SOURCE_KEY = "gmail_correspondence";

export interface EmailSignalReport {
  accounts: number;
  created: number;
  expired: number;
  rescored: number;
}

/**
 * Turns synced correspondence into buying signals, then rescores the accounts
 * whose evidence changed. Runs after every mailbox sync.
 *
 * Only accounts with linked messages are touched, and only real workspaces:
 * a sample company has no mailbox behind it.
 *
 * One signal is state, not history. "No reply to your message" stops being
 * true the moment they reply, so a silence signal no longer produced by the
 * current messages is expired. A reply, by contrast, stays a true fact.
 */
export async function deriveAndStoreEmailSignals(
  orgId: string,
  now: Date = new Date()
): Promise<EmailSignalReport> {
  const report: EmailSignalReport = { accounts: 0, created: 0, expired: 0, rescored: 0 };
  const since = new Date(now.getTime() - LOOKBACK_DAYS * 86_400_000);

  const rows = await db.message.findMany({
    where: { orgId, accountId: { not: null }, occurredAt: { gte: since }, account: { isSample: false } },
    select: {
      accountId: true,
      direction: true,
      occurredAt: true,
      subject: true,
      fromEmail: true,
      fromName: true,
    },
    orderBy: { occurredAt: "asc" },
  });

  const byAccount = new Map<string, EmailMessage[]>();
  for (const r of rows) {
    if (!r.accountId || (r.direction !== "inbound" && r.direction !== "outbound")) continue;
    const list = byAccount.get(r.accountId) ?? [];
    list.push({
      direction: r.direction,
      occurredAt: r.occurredAt,
      subject: r.subject,
      fromEmail: r.fromEmail,
      fromName: r.fromName,
    });
    byAccount.set(r.accountId, list);
  }

  for (const [accountId, messages] of byAccount) {
    report.accounts++;
    const derived = deriveEmailSignals(messages, now);

    let changed = false;
    for (const s of derived) {
      const before = await db.buyingSignal.count({ where: { accountId } });
      await upsertSignal(orgId, accountId, {
        signalType: s.signalType,
        title: s.title,
        evidence: s.evidence,
        sourceKey: EMAIL_SOURCE_KEY,
        occurredAt: s.occurredAt,
        confidence: s.confidence,
      });
      const after = await db.buyingSignal.count({ where: { accountId } });
      if (after > before) {
        report.created++;
        changed = true;
      }
    }

    // A silence that the messages no longer show is no longer true.
    const current = new Set(derived.filter((s) => s.signalType === "no_activity").map((s) => s.title));
    const open = await db.buyingSignal.findMany({
      where: {
        accountId,
        expired: false,
        signalType: "no_activity",
        source: { key: EMAIL_SOURCE_KEY },
      },
      select: { id: true, title: true },
    });
    const stale = open.filter((s) => !current.has(s.title)).map((s) => s.id);
    if (stale.length > 0) {
      await db.buyingSignal.updateMany({ where: { id: { in: stale } }, data: { expired: true } });
      report.expired += stale.length;
      changed = true;
    }

    if (changed) {
      await rescoreAccountForOrg(orgId, accountId);
      report.rescored++;
    }
  }

  return report;
}
