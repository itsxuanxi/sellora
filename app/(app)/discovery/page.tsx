import Link from "next/link";
import { Building2 } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { ImportPanel } from "@/components/intent/import-panel";
import { AccountsToolbar } from "@/components/accounts/accounts-toolbar";
import { FitLabelText, SampleTag } from "@/components/intent/intent-ui";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  icpCriteria,
  icpFit,
  pickContact,
  type FitLabel,
} from "@/lib/intent/presentation";

export const metadata = { title: "Discovery" };

const QUALIFICATION: Record<FitLabel, string> = {
  Strong: "Matches your ideal customer",
  Partial: "Review",
  Weak: "Not a match",
  Unknown: "Needs firmographic data",
};

const FIT_ORDER: Record<FitLabel, number> = { Strong: 3, Partial: 2, Unknown: 1, Weak: 0 };

/**
 * Discovery — which companies are worth watching at all.
 *
 * Companies come only from data the workspace supplied: a CSV, a CRM sync, or
 * a manual entry. Selryn does not scrape or invent them. Each is judged
 * against the ICP on the dimensions it actually has, and anything it cannot
 * judge says so rather than scoring zero.
 */
export default async function DiscoveryPage() {
  const session = await requireSession();
  const [icp, accounts, unlinkedContacts, campaign] = await Promise.all([
    db.icpProfile.findUnique({ where: { orgId: session.orgId } }),
    db.account.findMany({
      // Existing customers are not discovery targets.
      where: { orgId: session.orgId, opportunities: { none: { stage: "WON" } } },
      include: { prospects: true },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    db.prospect.count({ where: { orgId: session.orgId, accountId: null } }),
    db.intentCampaign.findFirst({
      where: { orgId: session.orgId },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    }),
  ]);

  const criteria = icpCriteria(icp);
  const icpConfigured = Boolean(icp?.completed);

  const rows = accounts
    .map((a) => {
      const fit = icpFit(a, criteria);
      const { contact, reason } = pickContact(
        a.prospects.map((p) => ({ id: p.id, name: p.name, position: p.position, email: p.email })),
        criteria.buyerTitles
      );
      return { a, fit, contact, reason };
    })
    .sort(
      (x, y) =>
        FIT_ORDER[y.fit.label] - FIT_ORDER[x.fit.label] ||
        (y.a.buyingIntentScore ?? -1) - (x.a.buyingIntentScore ?? -1)
    );

  const list = (items: string[]) => (items.length ? items.join(", ") : "Not set");

  return (
    <>
      <PageHeader
        title="Discovery"
        description="Bring in the companies you already know about, see which ones fit your ideal customer, and who decides. Selryn only lists companies you supply or sync — it never invents them."
      >
        <AccountsToolbar unlinkedContacts={unlinkedContacts} />
      </PageHeader>

      <section className="mb-6 rounded-2xl border border-border/70 bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-medium">Your ideal customer</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {icp?.idealCustomer ?? "No ideal customer described yet."}
            </p>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link href={icpConfigured ? "/icp" : "/onboarding"}>
              {icpConfigured ? "Edit" : "Set up"}
            </Link>
          </Button>
        </div>
        <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Industries", criteria.industries],
            ["Locations", criteria.regions],
            ["Company sizes", criteria.companySizes],
            ["Buyer titles", criteria.buyerTitles],
          ].map(([k, v]) => (
            <div key={k as string}>
              <dt className="text-xs text-muted-foreground">{k as string}</dt>
              <dd>{list(v as string[])}</dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="mb-6 grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <ImportPanel campaignId={campaign?.id ?? null} />
        <section className="rounded-2xl border border-border/70 bg-card p-5 sm:p-6">
          <h2 className="font-medium">Other ways in</h2>
          <ul className="mt-3 space-y-3 text-sm text-muted-foreground">
            <li>
              <span className="font-medium text-foreground">CRM sync.</span> HubSpot accounts and
              contacts import automatically once connected.{" "}
              <Link href="/integrations" className="underline underline-offset-2">
                Integrations
              </Link>
            </li>
            <li>
              <span className="font-medium text-foreground">Add a company.</span> Use the button
              above for one you already know.
            </li>
            <li>
              <span className="font-medium text-foreground">Live signal feeds.</span> Job-board,
              funding and technographic providers are not connected yet — see the signal CSV format
              for what a feed must supply.
            </li>
          </ul>
        </section>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No companies yet"
          description="Import a signals CSV, connect your CRM, or add a company by hand. Each one is checked against your ideal customer as soon as it arrives."
        />
      ) : (
        <section aria-label="Companies">
          <h2 className="mb-3 font-medium">
            Companies <span className="text-muted-foreground">({rows.length})</span>
          </h2>
          <div className="overflow-x-auto rounded-2xl border border-border/70 bg-card">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-border/70 text-left text-xs text-muted-foreground">
                  <th className="px-4 py-2.5 font-medium">Company</th>
                  <th className="px-4 py-2.5 font-medium">Qualification</th>
                  <th className="px-4 py-2.5 font-medium">Profile</th>
                  <th className="px-4 py-2.5 font-medium">Likely decision-maker</th>
                  <th className="px-4 py-2.5 font-medium text-right">Intent</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {rows.map(({ a, fit, contact }) => (
                  <tr key={a.id}>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{a.name}</span>
                        {a.isSample && <SampleTag />}
                      </div>
                      {a.domain && <p className="text-xs text-muted-foreground">{a.domain}</p>}
                    </td>
                    <td className="px-4 py-3">
                      <FitLabelText label={fit.label} />
                      <p className="text-xs text-muted-foreground">{QUALIFICATION[fit.label]}</p>
                      {fit.missed.length > 0 && (
                        <p className="text-xs text-muted-foreground">Not a match: {fit.missed.join(", ")}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {[a.industry, a.companySize && `${a.companySize} emp.`, a.region]
                        .filter(Boolean)
                        .join(" · ") || "Not recorded"}
                    </td>
                    <td className="px-4 py-3">
                      {contact ? (
                        <>
                          <span className="font-medium">{contact.name}</span>
                          <p className="text-xs text-muted-foreground">
                            {contact.position ?? "title not recorded"}
                          </p>
                        </>
                      ) : (
                        <span className="text-xs text-muted-foreground">None on record</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {a.buyingIntentScore !== null ? (
                        <Link
                          href={`/dashboard/buyers?buyer=${a.id}#profile`}
                          className="font-medium tabular-nums underline-offset-2 hover:underline"
                        >
                          {a.buyingIntentScore}
                        </Link>
                      ) : (
                        <span className="text-xs text-muted-foreground">No signals</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
