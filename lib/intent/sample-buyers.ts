import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { SIGNAL_TTL_DAYS, type SignalType } from "@/lib/intent/config";
import { computeIntentScore, type Confidence } from "@/lib/intent/scoring";
import {
  CONFIDENCE_SCORE,
  dedupeKey,
  signalImportance,
} from "@/lib/intent/signal-facts";

/**
 * Sample *buyers* — companies Selryn has found but nobody has contacted.
 *
 * The rest of the sample dataset is shaped around deals already in flight.
 * Buyer Intent is about the step before that, so the demo needs companies with
 * no opportunity at all, a spread of intent from high to low, and contacts of
 * very different seniority. The mix is deliberate: one company outside the ICP,
 * one with a low-confidence signal, one whose evidence is ageing. A demo in
 * which every row is a clean "high" would teach the opposite of what the
 * product does.
 *
 * Every row is `isSample` and every signal is attributed to the sample source,
 * so none of it can be mistaken for live detection or reach a real inbox.
 * Scores are computed by the real engine; nothing here chooses a number.
 *
 * Deliberately not `server-only`: it runs from the seed script as well.
 */

interface SampleSignal {
  type: SignalType;
  title: string;
  evidence: string;
  daysAgo: number;
  confidence?: Confidence;
  url?: string;
}

interface SampleBuyer {
  name: string;
  domain: string;
  industry: string;
  companySize: string;
  region: string;
  contacts: { name: string; position: string; email: string }[];
  signals: SampleSignal[];
}

/** What the invented seller does, and whom it sells to. The workspace seed and
 *  the public replay both read these, so they describe the same agency. */
export const SAMPLE_SELLER_PITCH = "We run growth marketing for B2B tech and SaaS companies";
export const SAMPLE_BUYER_TITLES = ["VP Marketing", "Head of Marketing", "Head of Growth", "VP of Growth", "CMO", "Founder", "CEO"];

export const SAMPLE_BUYERS: SampleBuyer[] = [
  {
    name: "Tessellate Robotics",
    domain: "tessellate-robotics.example",
    industry: "AI / Machine Learning",
    companySize: "51-200",
    region: "United States",
    contacts: [
      { name: "Priya Raman", position: "VP Marketing", email: "priya@tessellate-robotics.example" },
      { name: "Jon Ahlberg", position: "Office Manager", email: "jon@tessellate-robotics.example" },
    ],
    signals: [
      { type: "funding_round", title: "Series A announced", evidence: "Press release dated 6 days ago names a Series A round.", daysAgo: 6, confidence: "high", url: "https://example.com/sample/tessellate-series-a" },
      { type: "job_surge", title: "9 marketing and sales roles opened in two weeks", evidence: "9 postings first seen between day 0 and day 14 on the careers page.", daysAgo: 4, confidence: "high", url: "https://example.com/sample/tessellate-careers" },
      { type: "hard_to_fill_role", title: "Demand generation lead role open", evidence: "Listing first seen 9 days ago, still active.", daysAgo: 9, confidence: "medium" },
    ],
  },
  {
    name: "Harbor & Pine Software",
    domain: "harborandpine.example",
    industry: "Developer Tools",
    companySize: "11-50",
    region: "Sweden",
    contacts: [
      { name: "Elin Strand", position: "Head of Growth", email: "elin@harborandpine.example" },
    ],
    signals: [
      { type: "demo_requested", title: "Walkthrough requested from the website form", evidence: "Form submission, 3 days ago.", daysAgo: 3, confidence: "high" },
      { type: "security_review_started", title: "Vendor security questionnaire sent", evidence: "Their operations lead sent your agency a data-access questionnaire on the shared thread.", daysAgo: 5, confidence: "high" },
      { type: "multi_stakeholder", title: "Second person joined the thread", evidence: "A finance contact was added on the 8th day.", daysAgo: 8, confidence: "medium" },
    ],
  },
  {
    name: "Lumen Ridge Analytics",
    domain: "lumenridge.example",
    industry: "Data & Analytics",
    companySize: "51-200",
    region: "United Kingdom",
    contacts: [
      { name: "Marcus Webb", position: "Head of Marketing", email: "marcus@lumenridge.example" },
      { name: "Tara Osei", position: "Product Designer", email: "tara@lumenridge.example" },
    ],
    signals: [
      { type: "pricing_page_viewed", title: "Pricing page viewed twice", evidence: "Two sessions from the same company domain within 48 hours.", daysAgo: 2, confidence: "medium" },
      { type: "repeat_site_visit", title: "Returned to the site", evidence: "Third visit this month.", daysAgo: 4, confidence: "medium" },
      { type: "competitor_research", title: "Visited a comparison page", evidence: "Visited a page comparing your agency with another. Company identified by IP match, which is imprecise.", daysAgo: 6, confidence: "low" },
    ],
  },
  {
    name: "Quillstack",
    domain: "quillstack.example",
    industry: "Fintech",
    companySize: "11-50",
    region: "United States",
    contacts: [
      { name: "Dana Whitcomb", position: "Founder & CEO", email: "dana@quillstack.example" },
    ],
    signals: [
      { type: "funding_round", title: "Seed extension", evidence: "Filed 25 days ago.", daysAgo: 25, confidence: "medium", url: "https://example.com/sample/quillstack-filing" },
      { type: "job_surge", title: "5 go-to-market roles opened", evidence: "5 postings first seen within 10 days.", daysAgo: 10, confidence: "medium" },
      { type: "product_launch", title: "Shipped a new product line", evidence: "Launch post, 18 days ago.", daysAgo: 18, confidence: "medium" },
    ],
  },
  {
    name: "Foxglove Health",
    domain: "foxglovehealth.example",
    industry: "Healthcare",
    companySize: "51-200",
    region: "France",
    contacts: [],
    signals: [
      { type: "job_surge", title: "Hiring appears to have picked up", evidence: "Posting count rose, but the careers page was scraped only once.", daysAgo: 35, confidence: "low" },
    ],
  },
  {
    name: "Ardent Freight Tech",
    domain: "ardentfreight.example",
    industry: "Logistics",
    companySize: "201-1000",
    region: "Germany",
    contacts: [
      { name: "Lena Krüger", position: "Director of Operations", email: "lena@ardentfreight.example" },
    ],
    signals: [
      { type: "headcount_growth", title: "Headcount up 18% in a year", evidence: "Employee count from two dated snapshots.", daysAgo: 20, confidence: "medium" },
      { type: "new_region", title: "Opened a Netherlands entity", evidence: "Registry entry, 30 days ago.", daysAgo: 30, confidence: "medium" },
    ],
  },
];

const dayAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(10, 0, 0, 0);
  return d;
};

/**
 * Adds the sample buyers, then scores every sample account with the real
 * engine and stores the snapshot — the same rows `rescoreAccount` writes, so
 * the dashboard cannot tell sample scores from live ones except by the flag.
 */
export async function seedSampleBuyers(
  db: PrismaClient,
  orgId: string,
  sourceId: string
): Promise<{ buyers: number }> {
  for (const b of SAMPLE_BUYERS) {
    const accountId = randomUUID();
    await db.account.create({
      data: {
        id: accountId,
        orgId,
        name: b.name,
        domain: b.domain,
        industry: b.industry,
        companySize: b.companySize,
        region: b.region,
        source: "imported",
        verified: true,
        isSample: true,
      },
    });
    if (b.contacts.length > 0) {
      await db.prospect.createMany({
        data: b.contacts.map((c) => ({
          id: randomUUID(),
          orgId,
          accountId,
          name: c.name,
          position: c.position,
          email: c.email,
          company: b.name,
          website: `https://${b.domain}`,
          industry: b.industry,
          country: b.region,
          companySize: b.companySize,
          stage: "NEW_LEAD",
          isSample: true,
        })),
      });
    }
    await db.buyingSignal.createMany({
      data: b.signals.map((s) => {
        const occurredAt = dayAgo(s.daysAgo);
        const confidence = s.confidence ?? "medium";
        return {
          id: randomUUID(),
          orgId,
          accountId,
          signalType: s.type,
          title: s.title,
          evidence: s.evidence,
          sourceUrl: s.url ?? null,
          sourceId,
          occurredAt,
          confidence,
          dedupeKey: dedupeKey(s.type, s.title, occurredAt),
          expiresAt: new Date(
            occurredAt.getTime() + (SIGNAL_TTL_DAYS[s.type] ?? 60) * 86_400_000
          ),
          confidenceScore: CONFIDENCE_SCORE[confidence],
          importanceScore: signalImportance(s.type),
        };
      }),
    });
  }

  await scoreSampleAccounts(db, orgId);
  return { buyers: SAMPLE_BUYERS.length };
}

/** Scores every sample account from its stored signals. */
export async function scoreSampleAccounts(db: PrismaClient, orgId: string) {
  const accounts = await db.account.findMany({
    where: { orgId, isSample: true },
    include: { buyingSignals: { where: { expired: false } } },
  });
  for (const a of accounts) {
    const result = computeIntentScore(
      a.buyingSignals.map((s) => ({
        id: s.id,
        signalType: s.signalType,
        occurredAt: s.occurredAt,
        confidence: s.confidence as Confidence,
        expired: s.expired,
      }))
    );
    await db.intentScoreSnapshot.create({
      data: {
        orgId,
        accountId: a.id,
        score: result.score,
        confidence: result.confidence,
        whyNow: result.whyNow.join("\n"),
        version: result.version,
        components: {
          create: result.components.map((c) => ({
            signalId: c.signalId,
            ruleKey: c.ruleKey,
            label: c.label,
            points: c.points,
            reason: c.reason,
          })),
        },
      },
    });
    await db.account.update({
      where: { id: a.id },
      data: {
        buyingIntentScore: result.score,
        buyingIntentConfidence: result.confidence,
        buyingIntentWhyNow: result.whyNow.join("\n"),
        buyingIntentScoredAt: new Date(),
      },
    });
  }
}
