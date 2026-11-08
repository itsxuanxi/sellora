/**
 * Prints the billing configuration report for whatever environment this
 * shell has loaded.
 *
 * Same check the deployment runs at /api/admin/billing-check, sharing one
 * implementation in lib/billing-config.ts. Prefer the endpoint for
 * production: it answers the question without production secrets ever
 * leaving the deployment. This script is for a local or staging environment
 * whose keys are already on the machine.
 *
 *   NODE_OPTIONS=--conditions=react-server npx tsx scripts/check-stripe-prices.ts
 *
 * Read-only. Creates nothing, charges nothing, prints no secret.
 */
import { checkBillingConfig } from "@/lib/billing-config";

const MARK = { ok: "✓", bad: "✗", none: "·", old: "↺" };

async function main() {
  const r = await checkBillingConfig();

  console.log(`\nMode:     ${r.mode === "live" ? "LIVE — real cards" : r.mode === "test" ? "TEST — no real money" : "no Stripe key set"}`);
  console.log(
    `Account:  ${r.account ? `${r.account.id}${r.account.name ? ` (${r.account.name})` : ""}` : "could not be read"}`
  );
  if (r.account) console.log(`Charges:  ${r.account.chargesEnabled ? "enabled" : "NOT ENABLED"}`);
  console.log(`App URL:  ${r.appUrl ?? "not set"}`);
  console.log(`Webhook signing secret: ${r.webhookSecretConfigured ? "set" : "NOT SET"}`);

  console.log("\nPrices:");
  for (const p of r.prices) {
    const mark = p.verdict === "ok" ? MARK.ok : p.verdict === "grandfathered" ? MARK.old : p.verdict === "not-configured" ? MARK.none : MARK.bad;
    console.log(`  ${mark} ${p.planLabel} ${p.interval}ly — ${p.detail}`);
  }

  if (r.products.length > 1) {
    console.log(
      `\nThese prices span ${r.products.length} Stripe Products. Selryn resolves plans from` +
        "\nthe price id, so that is fine — but if you enable plan switching in the" +
        "\nBilling Portal, every one of those Products must be listed there."
    );
  }

  if (r.problems.length === 0) {
    console.log("\nNo problems found.\n");
  } else {
    console.log("\nProblems:");
    for (const p of r.problems) console.log(`  ${MARK.bad} ${p}`);
    console.log();
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error("Check failed:", e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
