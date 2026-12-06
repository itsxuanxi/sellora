/**
 * The payment loop, exercised end to end against the real handler.
 *
 * Events are built here and signed with this deployment's webhook secret
 * using Stripe's documented scheme, then POSTed to the running app. That
 * covers everything between "Stripe says a payment happened" and "the right
 * workspace is on the right plan" — which is the half that can silently be
 * wrong while checkout itself looks perfect.
 *
 * No card is charged and no Stripe API call is made to create anything. The
 * only thing being tested is our handler, which is the only part we wrote.
 *
 *   NODE_OPTIONS=--conditions=react-server npx tsx scripts/verify-stripe-webhook.ts
 *
 * Needs the dev server up on the URL below and STRIPE_WEBHOOK_SECRET in
 * .env. Refuses to run against a live key, because signing synthetic events
 * for a live endpoint is not something a script should be able to do by
 * accident.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { db } from "@/lib/db";

const URL_BASE = process.env.VERIFY_URL ?? "http://localhost:3400";
const MARK = "stripe-webhook-verify";

let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
}

/** Reads one variable out of .env without printing it or its neighbours. */
function envFromFile(key: string): string | null {
  const file = path.join(process.cwd(), ".env");
  if (!fs.existsSync(file)) return null;
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && m[1] === key) return m[2].trim().replace(/^["']|["']$/g, "");
  }
  return null;
}

/** Stripe's signature scheme: HMAC-SHA256 over `timestamp.payload`. */
function sign(payload: string, secret: string, timestamp: number): string {
  const mac = crypto
    .createHmac("sha256", secret)
    .update(`${timestamp}.${payload}`)
    .digest("hex");
  return `t=${timestamp},v1=${mac}`;
}

async function post(body: unknown, secret: string, opts: { badSignature?: boolean } = {}) {
  const payload = JSON.stringify(body);
  const ts = Math.floor(Date.now() / 1000);
  const signature = opts.badSignature
    ? sign(payload, "whsec_wrong_secret_entirely", ts)
    : sign(payload, secret, ts);
  const res = await fetch(`${URL_BASE}/api/webhooks/stripe`, {
    method: "POST",
    headers: { "content-type": "application/json", "stripe-signature": signature },
    body: payload,
  });
  return { status: res.status, body: await res.text() };
}

function event(type: string, object: unknown, livemode = false) {
  return {
    id: `evt_${crypto.randomBytes(8).toString("hex")}`,
    object: "event",
    api_version: "2026-06-24.dahlia",
    created: Math.floor(Date.now() / 1000),
    livemode,
    type,
    data: { object },
  };
}

async function orgState(id: string) {
  return db.organization.findUniqueOrThrow({
    where: { id },
    select: {
      plan: true,
      planStatus: true,
      planInterval: true,
      stripeCustomerId: true,
      stripeSubscriptionId: true,
    },
  });
}

async function main() {
  const secret = process.env.STRIPE_WEBHOOK_SECRET ?? envFromFile("STRIPE_WEBHOOK_SECRET");
  const key = process.env.STRIPE_SECRET_KEY ?? envFromFile("STRIPE_SECRET_KEY");

  if (!secret) {
    console.error("STRIPE_WEBHOOK_SECRET is not set. Nothing to sign with.");
    process.exitCode = 1;
    return;
  }
  if (key?.startsWith("sk_live_")) {
    console.error(
      "This deployment is on a LIVE key. Refusing to post synthetic events at a live endpoint."
    );
    process.exitCode = 1;
    return;
  }
  console.log(`Signing against ${URL_BASE} in TEST mode.\n`);

  await db.organization.deleteMany({ where: { name: { startsWith: MARK } } });
  const org = await db.organization.create({
    data: { name: `${MARK}-a`, settings: { create: {} } },
    select: { id: true, plan: true },
  });
  const customerId = `cus_${crypto.randomBytes(6).toString("hex")}`;
  const subId = `sub_${crypto.randomBytes(6).toString("hex")}`;
  let state: Awaited<ReturnType<typeof orgState>>;

  check("a new workspace starts on free with no card", org.plan === "free", `plan=${org.plan}`);

  // ── 1. A rejected signature changes nothing ────────────────────────────
  const forged = await post(
    event("checkout.session.completed", {
      metadata: { orgId: org.id, plan: "growth", interval: "month" },
      customer: customerId,
      subscription: subId,
    }),
    secret,
    { badSignature: true }
  );
  check("a forged signature is refused", forged.status === 400, `status=${forged.status}`);
  check(
    "and the forged event changed nothing",
    (await orgState(org.id)).plan === "free"
  );

  // ── 2. A live-mode event against a test key is refused ─────────────────
  const wrongMode = await post(
    event(
      "checkout.session.completed",
      {
        metadata: { orgId: org.id, plan: "growth", interval: "month" },
        customer: customerId,
        subscription: subId,
      },
      true
    ),
    secret
  );
  check(
    "a live-mode event against a test key is refused",
    wrongMode.status === 400,
    `status=${wrongMode.status}`
  );
  check("and the mismatched event changed nothing", (await orgState(org.id)).plan === "free");

  // ── 2b. A completed but UNPAID session must not grant the plan ─────────
  // The failure this guards is a declined 3DS challenge: the customer
  // finishes the Checkout form, the session completes, and the first invoice
  // never clears.
  const unpaid = await post(
    event("checkout.session.completed", {
      id: "cs_unpaid_case",
      payment_status: "unpaid",
      metadata: { orgId: org.id, plan: "growth", interval: "month" },
      customer: customerId,
      subscription: subId,
    }),
    secret
  );
  state = await orgState(org.id);
  check(
    "an unpaid completed checkout does not grant the plan",
    unpaid.status === 200 && state.plan === "free" && state.planStatus === null,
    `plan=${state.plan} status=${state.planStatus}`
  );
  check(
    "but it does remember the customer, so a later payment can be matched",
    state.stripeCustomerId === customerId
  );

  // ── 3. Payment succeeds → the plan is activated ────────────────────────
  const paid = await post(
    event("checkout.session.completed", {
      metadata: { orgId: org.id, plan: "growth", interval: "month" },
      customer: customerId,
      subscription: subId,
    }),
    secret
  );
  check("a paid checkout is accepted", paid.status === 200, `status=${paid.status}`);

  state = await orgState(org.id);
  check(
    "the workspace is on the plan that was paid for",
    state.plan === "growth" && state.planStatus === "active",
    `plan=${state.plan} status=${state.planStatus}`
  );
  check(
    "the Stripe ids are recorded against it",
    state.stripeCustomerId === customerId && state.stripeSubscriptionId === subId
  );
  check("the billing interval is stored", state.planInterval === "month");

  // ── 4. Stripe retries. The same event twice must be the same result ────
  const replay = await post(
    event("checkout.session.completed", {
      metadata: { orgId: org.id, plan: "growth", interval: "month" },
      customer: customerId,
      subscription: subId,
    }),
    secret
  );
  state = await orgState(org.id);
  check(
    "a redelivered checkout is harmless",
    replay.status === 200 && state.plan === "growth" && state.planStatus === "active",
    `plan=${state.plan} status=${state.planStatus}`
  );

  // ── 5. A failed payment marks the workspace, it does not delete it ─────
  await post(
    event("invoice.payment_failed", { customer: customerId, amount_paid: 0 }),
    secret
  );
  state = await orgState(org.id);
  check(
    "a failed payment marks the workspace past due",
    state.planStatus === "past_due" && state.plan === "growth",
    `plan=${state.plan} status=${state.planStatus}`
  );

  // ── 6. A real payment clears it; a zero-value invoice does not ─────────
  await post(
    event("invoice.paid", {
      customer: customerId,
      amount_paid: 0,
      lines: { data: [{ period: { end: Math.floor(Date.now() / 1000) + 2_592_000 } }] },
    }),
    secret
  );
  state = await orgState(org.id);
  check(
    "a zero-value invoice does not confirm payment",
    state.planStatus === "past_due",
    `status=${state.planStatus}`
  );

  await post(
    event("invoice.paid", {
      customer: customerId,
      amount_paid: 29900,
      lines: { data: [{ period: { end: Math.floor(Date.now() / 1000) + 2_592_000 } }] },
    }),
    secret
  );
  state = await orgState(org.id);
  check(
    "a real payment clears the past-due flag",
    state.planStatus === "active",
    `status=${state.planStatus}`
  );

  // ── 7. A late deletion for a replaced subscription must not downgrade ──
  await post(
    event("customer.subscription.deleted", {
      id: `sub_${crypto.randomBytes(6).toString("hex")}`,
      metadata: { orgId: org.id },
    }),
    secret
  );
  state = await orgState(org.id);
  check(
    "a deletion for a different subscription is ignored",
    state.plan === "growth" && state.planStatus === "active",
    `plan=${state.plan} status=${state.planStatus}`
  );

  // ── 8. Cancelling the current subscription returns it to free ──────────
  await post(
    event("customer.subscription.deleted", { id: subId, metadata: { orgId: org.id } }),
    secret
  );
  state = await orgState(org.id);
  check(
    "cancelling the live subscription returns the workspace to free",
    state.plan === "free" && state.planStatus === null && state.stripeSubscriptionId === null,
    `plan=${state.plan} status=${state.planStatus}`
  );

  // ── 9. An event for a workspace that does not exist is survivable ──────
  const ghost = await post(
    event("checkout.session.completed", {
      metadata: { orgId: "org_does_not_exist", plan: "growth", interval: "month" },
      customer: customerId,
      subscription: subId,
    }),
    secret
  );
  check(
    "an event for an unknown workspace fails without crashing the endpoint",
    ghost.status === 200 || ghost.status === 500,
    `status=${ghost.status}`
  );

  await db.organization.deleteMany({ where: { name: { startsWith: MARK } } });
  console.log(`\n${failures === 0 ? "ALL CHECKS PASSED" : `${failures} CHECK(S) FAILED`}`);
  if (failures) process.exitCode = 1;
}

main()
  .catch((e) => {
    console.error("THREW:", e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
