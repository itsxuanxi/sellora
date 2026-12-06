/**
 * Forwards real Stripe events to a local handler. The same job `stripe listen`
 * does, for a machine that has no Stripe CLI and no public URL.
 *
 * The event bodies are Stripe's own, pulled from the Events API — nothing here
 * invents an event. Only the transport differs from a dashboard-configured
 * endpoint: the signature is recomputed with the local endpoint secret,
 * because the body has to be signed by whoever is delivering it.
 *
 *   npx tsx scripts/forward-stripe-events.ts <since-unix-ts>
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getStripe } from "@/lib/billing";

const URL_BASE = process.env.VERIFY_URL ?? "http://localhost:3400";

function envFromFile(key: string): string | null {
  const file = path.join(process.cwd(), ".env");
  if (!fs.existsSync(file)) return null;
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && m[1] === key) return m[2].trim().replace(/^["']|["']$/g, "");
  }
  return null;
}

async function main() {
  const since = Number(process.argv[2]);
  if (!Number.isFinite(since)) throw new Error("pass a unix timestamp");
  const secret = process.env.STRIPE_WEBHOOK_SECRET ?? envFromFile("STRIPE_WEBHOOK_SECRET");
  if (!secret) throw new Error("no STRIPE_WEBHOOK_SECRET");
  const stripe = getStripe();
  if (!stripe) throw new Error("no Stripe key");

  const handled = new Set([
    "checkout.session.completed",
    "customer.subscription.updated",
    "customer.subscription.deleted",
    "invoice.paid",
    "invoice.payment_failed",
  ]);

  const page = await stripe.events.list({ created: { gte: since }, limit: 100 });
  // Stripe lists newest first; deliver in the order they happened.
  const events = page.data.slice().reverse();
  console.log(`${events.length} real event(s) from Stripe since ${since}\n`);

  for (const ev of events) {
    const relevant = handled.has(ev.type);
    if (!relevant) {
      console.log(`  ·    ${ev.type} (endpoint does not subscribe to this)`);
      continue;
    }
    const payload = JSON.stringify(ev);
    const ts = Math.floor(Date.now() / 1000);
    const mac = crypto
      .createHmac("sha256", secret)
      .update(`${ts}.${payload}`)
      .digest("hex");
    const res = await fetch(`${URL_BASE}/api/webhooks/stripe`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "stripe-signature": `t=${ts},v1=${mac}`,
      },
      body: payload,
    });
    console.log(`  ${res.status === 200 ? "->" : "!!"}   ${ev.type}  ${res.status}  ${ev.id}`);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
