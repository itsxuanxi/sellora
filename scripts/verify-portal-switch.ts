/**
 * Does a Billing Portal plan change reach the database correctly?
 *
 * The portal swaps the price on a subscription and leaves its metadata
 * untouched, so a handler that reads metadata records the plan the customer
 * signed up for rather than the one they are now billed for. This builds that
 * exact situation in the Stripe sandbox — two prices under two separate
 * Products, matching the production setup — performs the swap through the
 * API, and forwards the real event Stripe emits at the running handler.
 *
 *   NODE_OPTIONS=--conditions=react-server npx tsx scripts/verify-portal-switch.ts
 *
 * Needs the dev server up and the two sandbox price ids in .env. Test mode
 * only; refuses to run against a live key. Everything it creates in Stripe is
 * cancelled, deleted or archived before it exits.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getStripe, planFromPriceId } from "@/lib/billing";
import { db } from "@/lib/db";

const URL_BASE = process.env.VERIFY_URL ?? "http://localhost:3400";
const MARK = "portal-switch-verify";

let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
}

function envFromFile(key: string): string | null {
  const file = path.join(process.cwd(), ".env");
  if (!fs.existsSync(file)) return null;
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && m[1] === key) return m[2].trim().replace(/^["']|["']$/g, "");
  }
  return null;
}

async function forward(event: unknown, secret: string) {
  const payload = JSON.stringify(event);
  const ts = Math.floor(Date.now() / 1000);
  const mac = crypto.createHmac("sha256", secret).update(`${ts}.${payload}`).digest("hex");
  const res = await fetch(`${URL_BASE}/api/webhooks/stripe`, {
    method: "POST",
    headers: { "content-type": "application/json", "stripe-signature": `t=${ts},v1=${mac}` },
    body: payload,
  });
  return res.status;
}

async function main() {
  const secret = process.env.STRIPE_WEBHOOK_SECRET ?? envFromFile("STRIPE_WEBHOOK_SECRET");
  const key = process.env.STRIPE_SECRET_KEY ?? envFromFile("STRIPE_SECRET_KEY");
  if (!secret) throw new Error("no STRIPE_WEBHOOK_SECRET");
  if (key?.startsWith("sk_live_")) throw new Error("live key — refusing");
  const stripe = getStripe();
  if (!stripe) throw new Error("no Stripe key");

  const monthlyId = process.env.STRIPE_PRICE_GROWTH_MONTHLY ?? envFromFile("STRIPE_PRICE_GROWTH_MONTHLY");
  const yearlyId = process.env.STRIPE_PRICE_GROWTH_YEARLY ?? envFromFile("STRIPE_PRICE_GROWTH_YEARLY");
  if (!monthlyId || !yearlyId) throw new Error("sandbox price ids are not in .env");

  const [pm, py] = await Promise.all([
    stripe.prices.retrieve(monthlyId),
    stripe.prices.retrieve(yearlyId),
  ]);
  check(
    "the two prices live under separate Stripe Products, as in production",
    pm.product !== py.product,
    `${String(pm.product)} vs ${String(py.product)}`
  );
  check(
    "both resolve to the same plan on different intervals",
    planFromPriceId(monthlyId)?.planId === "growth" &&
      planFromPriceId(monthlyId)?.interval === "month" &&
      planFromPriceId(yearlyId)?.planId === "growth" &&
      planFromPriceId(yearlyId)?.interval === "year"
  );

  await db.organization.deleteMany({ where: { name: { startsWith: MARK } } });
  const org = await db.organization.create({
    data: { name: `${MARK}-a`, settings: { create: {} } },
    select: { id: true },
  });

  const customer = await stripe.customers.create({ name: MARK });
  const sub = await stripe.subscriptions.create({
    customer: customer.id,
    items: [{ price: monthlyId }],
    metadata: { orgId: org.id, plan: "growth", interval: "month" },
    payment_behavior: "default_incomplete",
  });
  await db.organization.update({
    where: { id: org.id },
    data: {
      plan: "growth",
      planInterval: "month",
      planStatus: "active",
      stripeCustomerId: customer.id,
      stripeSubscriptionId: sub.id,
    },
  });

  // The portal's move: swap the item's price, metadata untouched.
  const after = await stripe.subscriptions.update(sub.id, {
    items: [{ id: sub.items.data[0].id, price: yearlyId }],
    proration_behavior: "none",
  });
  check(
    "after the swap Stripe bills yearly",
    after.items.data[0].price.recurring?.interval === "year"
  );
  check(
    "and the subscription's metadata still says monthly — the trap",
    after.metadata.interval === "month"
  );

  // The real event Stripe emitted for that change.
  const events = await stripe.events.list({ limit: 10, type: "customer.subscription.updated" });
  const ev = events.data.find(
    (e) => (e.data.object as { id?: string }).id === sub.id
  );
  check("Stripe emitted customer.subscription.updated", Boolean(ev), ev?.id ?? "not found");
  if (ev) {
    const status = await forward(ev, secret);
    check("the handler accepted it", status === 200, `status=${status}`);
  }

  const state = await db.organization.findUniqueOrThrow({
    where: { id: org.id },
    select: { plan: true, planInterval: true, planStatus: true },
  });
  check(
    "the workspace now records the yearly billing it is actually on",
    state.planInterval === "year",
    `planInterval=${state.planInterval}`
  );
  check(
    "and is still on the same plan",
    state.plan === "growth",
    `plan=${state.plan}`
  );

  // ── Cleanup ───────────────────────────────────────────────────────────
  await stripe.subscriptions.cancel(sub.id).catch(() => {});
  await stripe.customers.del(customer.id).catch(() => {});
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
