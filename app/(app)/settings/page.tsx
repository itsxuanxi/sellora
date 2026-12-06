import Link from "next/link";
import { ArrowRight, CheckCircle2, XCircle } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { BillingPanel } from "@/components/settings/billing-panel";
import { NotificationsForm } from "@/components/settings/notifications-form";
import { NotificationHistory } from "@/components/settings/notification-history";
import {
  ApiKeysForm,
  CompanyForm,
  ProfileForm,
} from "@/components/settings/settings-forms";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AgentSettingsForm } from "@/components/buyers/controls";
import { isClerkEnabled, requireSession } from "@/lib/auth";
import {
  billingMode,
  isStripeEnabled,
  planOf,
  resolvePlanId,
  subscriptionAmount,
} from "@/lib/billing";
import { db } from "@/lib/db";

export const metadata = { title: "Settings" };

const TAB_VALUES = ["profile", "company", "notifications", "api-keys", "billing", "workspace"];

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; checkout?: string }>;
}) {
  const [session, params] = await Promise.all([requireSession(), searchParams]);
  const settings = session.org.settings;
  const org = session.org;
  const activeTab = TAB_VALUES.includes(params.tab ?? "") ? params.tab! : "profile";

  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const [notificationPref, notifications] = await Promise.all([
    db.notificationPreference.findUnique({ where: { userId: session.id } }),
    // Recent deliveries, so the lifecycle the Resend webhook records is
    // visible rather than a claim in a changelog.
    db.notification.findMany({
      where: { orgId: org.id, userId: session.id },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: {
        id: true,
        kind: true,
        subject: true,
        status: true,
        simulated: true,
        sentAt: true,
        createdAt: true,
        failureReason: true,
      },
    }),
  ]);

  const [accounts, campaigns, emailsSent, followUpsSent] = await Promise.all([
    db.account.count({
      where: { orgId: org.id, isSample: false, opportunities: { none: { stage: "WON" } } },
    }),
    db.campaign.count({ where: { orgId: org.id } }),
    db.email.count({ where: { orgId: org.id, sentAt: { gte: monthStart } } }),
    db.followUp.count({
      where: { email: { orgId: org.id }, sentAt: { gte: monthStart } },
    }),
  ]);

  // planOf() resolves legacy plan ids and swaps in trial limits, so the panel
  // shows the ceilings actually being enforced rather than the plan's list
  // limits. Infinity cannot cross the RSC boundary, so unlimited becomes null.
  const activePlan = planOf(org);
  const unlimitedAsNull = (n: number) => (Number.isFinite(n) ? n : null);

  return (
    <>
      <PageHeader
        title="Settings"
        description="Your profile, company voice, integrations, and billing."
      />

      {params.checkout === "success" && (
        <div className="mb-6 flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <CheckCircle2 className="size-4 shrink-0" />
          Payment successful — your plan is being activated. This page updates
          as soon as Stripe confirms (usually seconds).
        </div>
      )}
      {params.checkout === "canceled" && (
        <div className="mb-6 flex items-center gap-2.5 rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
          <XCircle className="size-4 shrink-0" />
          Checkout canceled — no charge was made.
        </div>
      )}

      <Tabs defaultValue={activeTab} className="gap-6">
        <TabsList>
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="company">Company</TabsTrigger>
          <TabsTrigger value="notifications">Notifications</TabsTrigger>
          <TabsTrigger value="api-keys">API Keys</TabsTrigger>
          <TabsTrigger value="billing">Billing</TabsTrigger>
          <TabsTrigger value="workspace">Workspace</TabsTrigger>
        </TabsList>

        <TabsContent value="profile">
          <ProfileForm
            initialName={session.name ?? ""}
            email={session.email ?? session.phone ?? ""}
            clerkEnabled={isClerkEnabled}
          />
        </TabsContent>

        <TabsContent value="company">
          <CompanyForm
            initial={{
              name: org.name,
              website: org.website ?? "",
              industry: org.industry ?? "",
              description: org.description ?? "",
              senderName: org.senderName ?? "",
              senderEmail: org.senderEmail ?? "",
            }}
          />
        </TabsContent>

        <TabsContent value="notifications">
          <div className="space-y-8">
            <NotificationsForm
              simulated={org.isSample}
              defaults={{
                dailyDigest: notificationPref?.dailyDigest ?? true,
                riskAlerts: notificationPref?.riskAlerts ?? false,
                digestHour: notificationPref?.digestHour ?? 8,
                timezone: notificationPref?.timezone ?? settings?.timezone ?? "UTC",
                weekdaysOnly: notificationPref?.weekdaysOnly ?? true,
                minAlertValue: notificationPref?.minAlertValue ?? 0,
                alertCooldownHours: notificationPref?.alertCooldownHours ?? 24,
                unsubscribed: notificationPref?.unsubscribedAt !== null &&
                  notificationPref?.unsubscribedAt !== undefined,
              }}
            />
            <NotificationHistory
              rows={notifications.map((n) => ({
                ...n,
                sentAt: n.sentAt?.toISOString() ?? null,
                createdAt: n.createdAt.toISOString(),
              }))}
            />
          </div>
        </TabsContent>

        <TabsContent value="api-keys">
          <section id="agent" className="mb-10 max-w-xl rounded-2xl border border-border/70 bg-card p-6">
            <h2 className="text-base font-semibold">Buyer intelligence agent</h2>
            <p className="mt-1 mb-5 text-sm text-muted-foreground">
              Claude powers research, discovery and drafts. Every run is logged on the Agent page with its cost, and stops before exceeding your budget.
            </p>
            <AgentSettingsForm
              hasKey={Boolean(settings?.anthropicApiKey)}
              envKey={Boolean(process.env.ANTHROPIC_API_KEY)}
              budgetCents={settings?.aiMonthlyBudgetCents ?? 2000}
              monitoring={settings?.agentMonitoring ?? true}
            />
          </section>
          <ApiKeysForm
            hasOpenAi={Boolean(settings?.openaiApiKey)}
            hasResend={Boolean(settings?.resendApiKey)}
            envOpenAi={Boolean(process.env.OPENAI_API_KEY)}
            envResend={Boolean(process.env.RESEND_API_KEY)}
          />
        </TabsContent>

        <TabsContent value="billing">
          <BillingPanel
            state={{
              plan: resolvePlanId(org.plan),
              planInterval: org.planInterval,
              planStatus: org.planStatus,
              planRenewsAt: org.planRenewsAt?.toISOString() ?? null,
              // What Stripe actually bills this subscription, when that can
              // be read. Null falls back to the published price.
              billedAmount: await subscriptionAmount(org.stripeSubscriptionId),
              stripeEnabled: isStripeEnabled,
              billingMode: billingMode(),
              simulated: Boolean(org.stripeSubscriptionId?.startsWith("sim_")),
              canManageBilling: Boolean(
                isStripeEnabled &&
                  org.stripeCustomerId &&
                  !org.stripeSubscriptionId?.startsWith("sim_")
              ),
              limits: {
                accounts: unlimitedAsNull(activePlan.limits.accounts),
                campaigns: unlimitedAsNull(activePlan.limits.campaigns),
                emails: unlimitedAsNull(activePlan.limits.emailsPerMonth),
              },
              usage: {
                accounts,
                campaigns,
                emailsThisMonth: emailsSent + followUpsSent,
              },
            }}
          />
        </TabsContent>
        <TabsContent value="workspace">
          <WorkspaceTools />
        </TabsContent>
      </Tabs>
    </>
  );
}

/**
 * The tools that used to own a permanent nav slot.
 *
 * None of them is part of the daily loop, and a rail entry is a claim that
 * something is. They are configuration and reference, so they live in
 * Settings — still one click away, not competing with the dashboard.
 */
function WorkspaceTools() {
  const tools = [
    {
      href: "/discovery",
      title: "Add buyers and signals",
      body: "Import a signal list and check which companies fit your ideal customer.",
    },
    {
      href: "/integrations",
      title: "Integrations",
      body: "Where Selryn's data comes from, and what each connection needs.",
    },
    {
      href: "/today",
      title: "Deal follow-ups",
      body: "Proposals that went quiet and the follow-up to send. Selryn's earlier focus; still works on your CRM deals.",
    },
    {
      href: "/opportunities",
      title: "Deals",
      body: "Each open deal's risk, evidence and history.",
    },
    {
      href: "/outcomes",
      title: "Outcomes",
      body: "What was sent, what came back, and what moved.",
    },
    {
      href: "/icp",
      title: "Ideal customer profile",
      body: "What Selryn scores customer fit against. Without it, fit is scored neutrally.",
    },
    {
      href: "/accounts",
      title: "Accounts",
      body: "Every company in the workspace, with its research brief and score.",
    },
    {
      href: "/prospects",
      title: "Contacts",
      body: "The people attached to those accounts.",
    },
    {
      href: "/intent",
      title: "Intent campaigns",
      body: "Import companies and signals from a CSV, and group prospects into campaigns.",
    },
    {
      href: "/agent",
      title: "Agent queue",
      body: "Autonomous actions awaiting review. Still being built out.",
    },
  ];

  return (
    <section className="rounded-2xl border border-border/70 bg-card p-5">
      <h2 className="text-sm font-semibold">Workspace tools</h2>
      <p className="mt-0.5 text-xs text-muted-foreground">
        Configuration and reference, kept out of the main navigation.
      </p>
      <ul className="mt-4 divide-y divide-border/60">
        {tools.map((tool) => (
          <li key={tool.href}>
            <Link
              href={tool.href}
              className="flex items-baseline gap-3 py-3 transition-colors hover:text-primary"
            >
              <span className="font-medium">{tool.title}</span>
              <span className="min-w-0 flex-1 text-sm text-muted-foreground">
                {tool.body}
              </span>
              <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
