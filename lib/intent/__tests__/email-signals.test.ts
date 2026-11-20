import { test } from "node:test";
import assert from "node:assert/strict";
import {
  deriveEmailSignals,
  isAutomated,
  type EmailMessage,
} from "@/lib/intent/email-signals";

const NOW = new Date(Date.UTC(2026, 10, 20));
const ago = (d: number) => new Date(NOW.getTime() - d * 86_400_000);
const out = (d: number, subject = "Proposal"): EmailMessage => ({
  direction: "outbound",
  occurredAt: ago(d),
  subject,
  fromEmail: "me@us.example",
});
const inn = (d: number, email = "ana@them.example", name = "Ana", subject = "Re: Proposal"): EmailMessage => ({
  direction: "inbound",
  occurredAt: ago(d),
  subject,
  fromEmail: email,
  fromName: name,
});
const types = (m: EmailMessage[]) => deriveEmailSignals(m, NOW).map((s) => s.signalType);

test("a reply to something we sent is a reply", () => {
  const s = deriveEmailSignals([out(5), inn(2)], NOW);
  const reply = s.find((x) => x.signalType === "email_replied")!;
  assert.ok(reply);
  assert.equal(reply.title, 'Replied: "Proposal"', "the Re: prefix is stripped");
  assert.match(reply.evidence, /3 days after your message/);
});

test("an inbound message nobody wrote to is not counted as a reply to us", () => {
  assert.ok(!types([inn(2)]).includes("email_replied"));
});

test("a reply older than the recent window is not a reason to call today", () => {
  assert.ok(!types([out(60), inn(50)]).includes("email_replied"));
});

test("auto-replies and no-reply senders are not a person responding", () => {
  assert.equal(isAutomated({ fromEmail: "noreply@x.example", subject: "Hi" }), true);
  assert.equal(isAutomated({ fromEmail: "ana@x.example", subject: "Automatic reply: Proposal" }), true);
  assert.equal(isAutomated({ fromEmail: "ana@x.example", subject: "Out of office" }), true);
  assert.equal(isAutomated({ fromEmail: "ana@x.example", subject: "Re: Proposal" }), false);
  const auto: EmailMessage = { ...inn(2), subject: "Automatic reply: Proposal" };
  assert.ok(!types([out(5), auto]).includes("email_replied"));
  assert.ok(!types([out(5), auto]).includes("no_activity"), "an auto-reply is not a person who has spoken");
});

test("two different people writing is a second stakeholder, one person twice is not", () => {
  assert.ok(types([out(10), inn(6), inn(3, "ben@them.example", "Ben")]).includes("multi_stakeholder"));
  assert.ok(!types([out(10), inn(6), inn(3)]).includes("multi_stakeholder"));
});

test("writing back after a long silence is flagged, with the dates", () => {
  const s = deriveEmailSignals([out(120), inn(2)], NOW);
  const r = s.find((x) => x.signalType === "reactivated_account")!;
  assert.ok(r, "expected a reactivation");
  assert.match(r.evidence, /118 days/);
  assert.equal(r.confidence, "medium");
});

test("a normal reply cadence is not a reactivation", () => {
  assert.ok(!types([out(10), inn(8), out(6), inn(2)]).includes("reactivated_account"));
});

test("silence needs both: they have spoken before, and we wrote last more than 14 days ago", () => {
  const quiet = deriveEmailSignals([out(40), inn(35), out(20, "Following up")], NOW);
  const q = quiet.find((x) => x.signalType === "no_activity")!;
  assert.ok(q);
  assert.match(q.title, /^No reply to your message of 2026-/);

  assert.ok(!types([out(40), out(20)]).includes("no_activity"), "never replied: not 'went quiet'");
  assert.ok(!types([out(40), inn(35), out(10)]).includes("no_activity"), "only 10 days: too soon");
});

test("once they reply, the silence signal is gone", () => {
  assert.ok(!types([out(40), inn(35), out(20), inn(1)]).includes("no_activity"));
});

test("titles never carry a running count of days, so re-runs de-duplicate", () => {
  const a = deriveEmailSignals([out(40), inn(35), out(20)], NOW);
  const later = deriveEmailSignals([out(40), inn(35), out(20)], new Date(NOW.getTime() + 5 * 86_400_000));
  assert.deepEqual(a.map((s) => s.title), later.map((s) => s.title));
  assert.deepEqual(a.map((s) => +s.occurredAt), later.map((s) => +s.occurredAt));
});

test("it reads who wrote and when, never what the message says", () => {
  const withBody = { ...inn(2), body: "We are definitely buying, send the contract" } as EmailMessage;
  const s = deriveEmailSignals([out(5), withBody], NOW);
  const text = JSON.stringify(s).toLowerCase();
  assert.ok(!text.includes("definitely") && !text.includes("contract"));
});

test("messages dated in the future are ignored", () => {
  assert.deepEqual(deriveEmailSignals([out(-3)], NOW), []);
});
