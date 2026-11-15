/**
 * What the marketing site may claim about integrations and trust.
 *
 * The homepage used to run animated scripted demos from this file; those are
 * gone, replaced by the real Buyer Intent screen rendered from the sample
 * dataset (see `intent-preview.tsx`). What remains is the part that is a
 * claim about the deployment rather than a picture of the product.
 */

export type IntegrationKey =
  | "csv"
  | "google_signin"
  | "outbound_email"
  | "hubspot"
  | "slack"
  | "salesforce"
  | "pipedrive"
  | "gmail"
  | "calendar";

/**
 * What a visitor can actually do with a feature today.
 *
 * Three states, not two. The missing middle was doing real damage: a finished
 * HubSpot connector with no OAuth app registered for this deployment had to be
 * called either "available", which offers a connection nobody can make, or
 * "planned", which denies months of shipped work. Neither is what a buyer
 * asked — they asked "can I use this?", and the true answer for that case is
 * "yes, once it is configured".
 *
 *   available    works now, nothing to set up
 *   needs_setup  built and tested; needs credentials or a connection first
 *   planned      not built. Never shown as though it were.
 */
export type CapabilityStatus = "available" | "needs_setup" | "planned";

export const CAPABILITY_STATUS_LABEL: Record<CapabilityStatus, string> = {
  available: "Available",
  needs_setup: "Needs setup",
  planned: "Planned",
};

export const CAPABILITY_STATUS_HELP: Record<CapabilityStatus, string> = {
  available: "Works now, with nothing to configure.",
  needs_setup: "Built and tested. Needs credentials or a connection before you can use it.",
  planned: "Not built yet. Listed so you know what is and is not here.",
};

/**
 * The integration catalog.
 *
 * `built` means the code exists and is tested. It is deliberately NOT the same
 * question as whether a visitor can use it, because for an OAuth integration
 * those come apart: HubSpot is ~1,400 lines of finished connector — OAuth with
 * state verification, encrypted token refresh, a rate-limited client,
 * incremental sync, webhook signature checks and a cron-driven job queue — and
 * a customer still cannot connect it until this deployment has a HubSpot app
 * registered and its credentials set.
 *
 * So the status a visitor sees is resolved per-deployment, server-side, in
 * lib/marketing/capabilities.ts. A finished connector with no credentials
 * reads as planned rather than offering a connection nobody can make, and it
 * flips to available the moment the keys land — with no code change, which is
 * the point. The old hard-coded list had HubSpot marked planned months after
 * the connector shipped.
 */
export const INTEGRATION_CATALOG: {
  key: IntegrationKey;
  name: string;
  built: boolean;
}[] = [
  { key: "csv", name: "CSV import (companies and signals)", built: true },
  { key: "google_signin", name: "Google sign-in", built: true },
  { key: "outbound_email", name: "Outbound email", built: true },
  { key: "hubspot", name: "HubSpot", built: true },
  { key: "slack", name: "Slack", built: true },
  { key: "salesforce", name: "Salesforce", built: false },
  { key: "pipedrive", name: "Pipedrive", built: false },
  // Built: OAuth, sync and send all exist. Not usable until this deployment
  // has credentials AND Google has verified the app for restricted scopes —
  // see lib/integrations/gmail/oauth.ts. "needs setup" is the honest state.
  { key: "gmail", name: "Gmail", built: true },
  { key: "calendar", name: "Google Calendar", built: false },
];

/**
 * Every line checked against the codebase.
 *
 * Role-based access moved from planned to available: it is no longer a column
 * nobody reads. lib/security/rbac.ts defines five roles and a permission
 * matrix, and requirePermission() guards 16 call sites — approval, execution
 * and every integration connect path, in server actions and API routes alike.
 *
 * SSO is gone from the list rather than left as a roadmap row. No SAML or SSO
 * code exists, and the tier it was there to prop up (Enterprise) no longer
 * exists either — a 2-20 person buyer is not asking for it.
 */
export const TRUST_POINTS: { text: string; status: CapabilityStatus }[] = [
  { text: "Human approval for customer-facing actions", status: "available" },
  { text: "Evidence and reasoning behind every score", status: "available" },
  { text: "Role-based access across five roles", status: "available" },
  { text: "Auditable action history", status: "available" },
  { text: "Customer data is not used to train shared models", status: "available" },
  { text: "Works alongside your existing CRM", status: "available" },
];
