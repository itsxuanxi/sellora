import type { SignalType } from "@/lib/intent/config";

/**
 * Buying signals read from the user's own correspondence.
 *
 * This is the evidence a public feed cannot have: who actually wrote back, how
 * many people at the company are now involved, who went quiet. It is also the
 * strongest answer to "a click is not interest", because a reply is a person
 * doing something.
 *
 * Deliberately limited to facts about *who wrote, in which direction, and
 * when*. It does not read message bodies for meaning: guessing "they sound
 * keen" from prose would be an estimate dressed as a record, and Selryn keeps
 * those apart. Subjects are quoted only so the person can find the thread.
 *
 * Pure and deterministic: messages in, signals out, `now` injectable.
 */

export interface EmailMessage {
  direction: "inbound" | "outbound";
  occurredAt: Date;
  subject?: string | null;
  fromEmail: string;
  fromName?: string | null;
}

export interface DerivedEmailSignal {
  signalType: SignalType;
  title: string;
  evidence: string;
  occurredAt: Date;
  confidence: "high" | "medium";
}

/** An inbound message inside this window can still be a reason to call today. */
export const RECENT_DAYS = 30;
/** No message at all, either way, for this long before they wrote back. */
export const DORMANT_DAYS = 45;
/** After we wrote and they had spoken before, this long without a reply is silence. */
export const SILENCE_DAYS = 14;

const DAY = 86_400_000;

/** Auto-replies and system mail are not a person responding. */
const AUTOMATED_SENDER = /^(no-?reply|do-?not-?reply|mailer-daemon|postmaster|bounce|notifications?)@/i;
const AUTOMATED_SUBJECT =
  /^(automatic reply|auto-?reply|out of office|undeliverable|delivery status|mail delivery)/i;

export function isAutomated(m: Pick<EmailMessage, "fromEmail" | "subject">): boolean {
  return AUTOMATED_SENDER.test(m.fromEmail.trim()) || AUTOMATED_SUBJECT.test((m.subject ?? "").trim());
}

const days = (a: Date, b: Date) => Math.floor((a.getTime() - b.getTime()) / DAY);
const dayLabel = (d: Date) => d.toISOString().slice(0, 10);
const who = (m: EmailMessage) => (m.fromName?.trim() || m.fromEmail.trim()).slice(0, 60);
const subjectOf = (m: EmailMessage) =>
  (m.subject ?? "").replace(/^(re|fwd?):\s*/i, "").trim().slice(0, 80) || "(no subject)";

/**
 * Signals for one company, from the messages exchanged with its contacts.
 * Titles are stable for a given situation: they never contain "N days", which
 * would change daily and defeat de-duplication.
 */
export function deriveEmailSignals(
  all: EmailMessage[],
  now: Date = new Date()
): DerivedEmailSignal[] {
  const messages = all
    .filter((m) => m.occurredAt.getTime() <= now.getTime())
    .sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());
  if (messages.length === 0) return [];

  const out: DerivedEmailSignal[] = [];
  const people = messages.filter((m) => m.direction === "inbound" && !isAutomated(m));
  const recentPeople = people.filter((m) => days(now, m.occurredAt) <= RECENT_DAYS);

  // 1. A reply to something we sent.
  const reply = [...recentPeople].reverse().find((m) =>
    messages.some((o) => o.direction === "outbound" && o.occurredAt < m.occurredAt)
  );
  if (reply) {
    const lastSent = [...messages]
      .reverse()
      .find((o) => o.direction === "outbound" && o.occurredAt < reply.occurredAt)!;
    const gap = Math.max(0, days(reply.occurredAt, lastSent.occurredAt));
    out.push({
      signalType: "email_replied",
      title: `Replied: "${subjectOf(reply)}"`,
      evidence: `${who(reply)} replied ${gap === 0 ? "the same day" : `${gap} day${gap === 1 ? "" : "s"} after your message`}.`,
      occurredAt: reply.occurredAt,
      confidence: "high",
    });
  }

  // 2. More than one person writing from the same company.
  const firstSeen = new Map<string, EmailMessage>();
  for (const m of recentPeople) {
    const key = m.fromEmail.trim().toLowerCase();
    if (!firstSeen.has(key)) firstSeen.set(key, m);
  }
  if (firstSeen.size >= 2) {
    const ordered = [...firstSeen.values()].sort(
      (a, b) => a.occurredAt.getTime() - b.occurredAt.getTime()
    );
    const second = ordered[1];
    out.push({
      signalType: "multi_stakeholder",
      title: `${firstSeen.size} people at the company have written to you`,
      evidence: `${ordered.map(who).join(", ")}. The second voice arrived ${dayLabel(second.occurredAt)}.`,
      occurredAt: second.occurredAt,
      confidence: "high",
    });
  }

  // 3. Writing back after a long silence: the forgotten-contact case.
  for (let i = recentPeople.length - 1; i >= 0; i--) {
    const m = recentPeople[i];
    const before = messages.filter((x) => x.occurredAt < m.occurredAt);
    const prev = before[before.length - 1];
    if (!prev) continue;
    const gap = days(m.occurredAt, prev.occurredAt);
    if (gap >= DORMANT_DAYS) {
      out.push({
        signalType: "reactivated_account",
        title: `Wrote back after a long silence (${dayLabel(prev.occurredAt)} to ${dayLabel(m.occurredAt)})`,
        evidence: `${who(m)} wrote after ${gap} days with no messages either way.`,
        occurredAt: m.occurredAt,
        confidence: "medium",
      });
      break;
    }
  }

  // 4. We wrote last, they have spoken before, and nothing has come back.
  const last = messages[messages.length - 1];
  const everReplied = people.length > 0;
  if (last.direction === "outbound" && everReplied) {
    const silentSince = new Date(last.occurredAt.getTime() + SILENCE_DAYS * DAY);
    if (silentSince.getTime() <= now.getTime()) {
      out.push({
        signalType: "no_activity",
        title: `No reply to your message of ${dayLabel(last.occurredAt)}`,
        evidence: `They have written to you before, and it has been over ${SILENCE_DAYS} days since you last wrote.`,
        occurredAt: silentSince,
        confidence: "medium",
      });
    }
  }

  return out;
}
