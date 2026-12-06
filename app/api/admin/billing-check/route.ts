import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { checkBillingConfig } from "@/lib/billing-config";
import { can } from "@/lib/security/rbac";

/**
 * Reports whether this deployment's billing is correctly configured.
 *
 * Exists so the question can be answered without copying production secrets
 * onto anyone's laptop. The check runs here, where the configuration already
 * is, and returns findings: which Stripe account the key belongs to, whether
 * it is live or test, and what each configured price actually charges.
 *
 * It returns no secrets. Not the key, not the webhook signing secret, not any
 * environment variable's value — the webhook secret is reported as a boolean,
 * and the only configuration value echoed back is the public app URL, which
 * is public by construction and is the thing most likely to be wrong.
 *
 * Restricted to roles that administer the workspace. A Stripe account id is
 * not a credential, but it is not something a viewer needs either.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  let role: string | null | undefined;
  try {
    const session = await requireSession();
    role = session.role;
  } catch {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  if (!can(role, "member:manage")) {
    return NextResponse.json(
      { error: "This is only available to workspace owners and admins." },
      { status: 403 }
    );
  }

  const report = await checkBillingConfig();
  return NextResponse.json(report, {
    headers: { "cache-control": "no-store" },
  });
}
