import { NextResponse } from "next/server";
import type Stripe from "stripe";
import {
  eventIsCurrentSubscription,
  getStripe,
  isStripeLive,
  planFromPriceId,
  resolvePlanId,
} from "@/lib/billing";
import { db } from "@/lib/db";

/**
 * Stripe webhook: keeps subscription state in sync with reality.
 * Configure the endpoint in Stripe → Developers → Webhooks pointing at
 * /api/webhooks/stripe with events:
 *   checkout.session.completed, customer.subscription.updated,
 *   customer.subscription.deleted, invoice.paid, invoice.payment_failed
 * and set STRIPE_WEBHOOK_SECRET.
 *
 * ── Delivery is at-least-once and unordered ──
 *
 * Both of those are Stripe's documented behaviour and both can downgrade a
 * paying workspace if the handler assumes otherwise. The two guards here:
 *
 *  1. A subscription event is ignored unless it is about the subscription
 *     this org is currently on. The case that bites is a customer who
 *     cancels and re-subscribes: the older `deleted` can arrive after the
 *     newer checkout, and without this it sets them back to Free while their
 *     card is being charged.
 *
 *  2. `customer.subscription.updated` re-reads the subscription from Stripe
 *     instead of trusting the payload it arrived with. A webhook body is a
 *     snapshot of the moment the event was created; two of them delivered out
 *     of order write the older state last. Re-reading makes order irrelevant,
 *     at the cost of one API call on an uncommon event.
 *
 * The request body must be read as raw text for signature verification —
 * `await req.text()` below, which in the App Router is the unparsed body.
 */
export async function POST(req: Request) {
  const stripe = getStripe();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripe || !secret) {
    return NextResponse.json({ error: "Stripe not configured" }, { status: 503 });
  }

  const signature = req.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(await req.text(), signature, secret);
  } catch (err) {
    // Almost always one of two things, and the difference matters enough to
    // say out loud: either the body was altered in transit, or the signing
    // secret belongs to a different Stripe mode than the API key. The second
    // is the expensive one — a live key with a test endpoint secret charges
    // real cards and then fails every signature, so money moves and no
    // workspace is ever activated. The generic "Invalid signature" sends
    // whoever reads the log looking in the wrong place for an hour.
    console.error(
      `[stripe] webhook signature verification failed while the API key is in ${
        isStripeLive() ? "LIVE" : "TEST"
      } mode. If payments are succeeding but plans are not activating, the ` +
        "endpoint's signing secret is probably from the other mode — they are " +
        "not interchangeable. Underlying error:",
      err
    );
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  // The key and the endpoint agree on mode only if this matches. A verified
  // event carries the mode it was produced in, so this is the one place the
  // pairing can actually be confirmed rather than inferred from prefixes.
  if (event.livemode !== isStripeLive()) {
    console.error(
      `[stripe] mode mismatch: event.livemode=${event.livemode} but the API key is ` +
        `${isStripeLive() ? "live" : "test"}. Refusing to touch a workspace — this ` +
        "combination means one half of the integration is pointed at the wrong " +
        "Stripe account mode."
    );
    return NextResponse.json({ error: "Mode mismatch" }, { status: 400 });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object;
        const orgId = session.metadata?.orgId;
        const plan = session.metadata?.plan;
        const interval = session.metadata?.interval;
        if (!orgId || !plan) break;

        const ids = {
          stripeCustomerId:
            typeof session.customer === "string" ? session.customer : undefined,
          stripeSubscriptionId:
            typeof session.subscription === "string"
              ? session.subscription
              : undefined,
        };

        // "Completed" is not "paid". The session completes when the customer
        // finishes the form; in subscription mode the first invoice can still
        // fail afterwards — a declined 3DS challenge is the common one — and
        // the event arrives with payment_status "unpaid" and the subscription
        // in `incomplete`. Granting the plan here would hand out paid access
        // for an authorisation that never cleared, and `planOf` treats every
        // status except an expired cancellation as entitled, so there is no
        // second line of defence downstream.
        //
        // So: record who they are, leave the plan alone. When the payment does
        // clear, Stripe moves the subscription to `active` and the
        // subscription.updated handler below reads the plan out of the
        // subscription's own metadata, which startCheckout set. Nothing is
        // lost by waiting, and nothing is given away by not.
        if (session.payment_status === "unpaid") {
          console.warn(
            `[stripe] checkout ${session.id} completed unpaid for org ${orgId}; ` +
              "storing the customer but not activating the plan."
          );
          await db.organization.update({ where: { id: orgId }, data: ids });
          break;
        }

        await db.organization.update({
          where: { id: orgId },
          data: {
            plan: resolvePlanId(plan),
            planInterval: interval ?? "month",
            // Checkout no longer opens on a trial — evaluation happens on the
            // Free plan — so a paid session is a paying subscription.
            planStatus: "active",
            ...ids,
          },
        });
        break;
      }
      case "customer.subscription.updated": {
        const stale = event.data.object;
        const orgId = stale.metadata?.orgId;
        if (!orgId) break;

        const org = await db.organization.findUnique({
          where: { id: orgId },
          select: { stripeSubscriptionId: true },
        });
        if (!org) break;
        if (!eventIsCurrentSubscription(org.stripeSubscriptionId, stale.id)) {
          console.info(
            `[stripe] ignoring update for ${stale.id}; org ${orgId} is on ${org.stripeSubscriptionId}`
          );
          break;
        }

        // Current state, not the state at the moment the event was created.
        const sub = await stripe.subscriptions.retrieve(stale.id);
        const item = sub.items.data[0];
        const renewsAt = item?.current_period_end;

        // What they are billed for now, not what they signed up for.
        //
        // This event is how a Billing Portal change reaches us, and the
        // portal swaps the price on the subscription without touching its
        // metadata. Trusting metadata here records the plan the customer
        // started on: someone who moves to yearly keeps showing as monthly,
        // and someone who moves between tiers keeps the old tier's limits.
        const fromPrice = planFromPriceId(item?.price?.id);
        await db.organization.update({
          where: { id: orgId },
          data: {
            plan: fromPrice
              ? fromPrice.planId
              : sub.metadata?.plan
                ? resolvePlanId(sub.metadata.plan)
                : undefined,
            // The price's own recurring interval is authoritative even when
            // the price is not one we have configured - an older inline
            // price_data subscription still knows whether it bills monthly.
            planInterval:
              fromPrice?.interval ??
              item?.price?.recurring?.interval ??
              sub.metadata?.interval ??
              undefined,
            // Stripe can still report "trialing" for a subscription created
            // under the old card-required trial. Those orgs entered a card and
            // will be charged, and there are no trial-specific limits left to
            // meter them against, so they read as active.
            planStatus: sub.cancel_at_period_end
              ? "canceled"
              : sub.status === "trialing" || sub.status === "active"
                ? "active"
                : sub.status === "past_due"
                  ? "past_due"
                  : "canceled",
            planRenewsAt: renewsAt ? new Date(renewsAt * 1000) : null,
          },
        });
        break;
      }
      case "invoice.paid": {
        const invoice = event.data.object;
        // Stripe issues zero-dollar invoices for prorations and full-discount
        // periods. Only a real successful charge should confirm a workspace as
        // paying.
        if (invoice.amount_paid <= 0) break;
        const customerId =
          typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id;
        if (!customerId) break;
        const periodEnd = invoice.lines.data[0]?.period?.end;
        await db.organization.updateMany({
          where: { stripeCustomerId: customerId },
          data: {
            planStatus: "active",
            planRenewsAt: periodEnd ? new Date(periodEnd * 1000) : undefined,
          },
        });
        break;
      }
      case "invoice.payment_failed": {
        const invoice = event.data.object;
        const customerId =
          typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id;
        if (!customerId) break;
        await db.organization.updateMany({
          where: { stripeCustomerId: customerId },
          data: { planStatus: "past_due" },
        });
        break;
      }
      case "customer.subscription.deleted": {
        const sub = event.data.object;
        const orgId = sub.metadata?.orgId;
        if (!orgId) break;

        // The dangerous one. A delayed deletion for a subscription the org has
        // already replaced would cancel a live, paid plan.
        const org = await db.organization.findUnique({
          where: { id: orgId },
          select: { stripeSubscriptionId: true },
        });
        if (!org) break;
        if (!eventIsCurrentSubscription(org.stripeSubscriptionId, sub.id)) {
          console.info(
            `[stripe] ignoring deletion of ${sub.id}; org ${orgId} is on ${org.stripeSubscriptionId}`
          );
          break;
        }

        await db.organization.update({
          where: { id: orgId },
          data: {
            plan: "free",
            planInterval: null,
            planStatus: null,
            planRenewsAt: null,
            stripeSubscriptionId: null,
          },
        });
        break;
      }
    }
  } catch (err) {
    console.error(`[stripe] failed to handle ${event.type}:`, err);
    return NextResponse.json({ error: "Handler failed" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
