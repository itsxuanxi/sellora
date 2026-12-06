import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { SIGNAL_TTL_DAYS, type SignalType } from "@/lib/intent/config";
import { ensureSignalSource } from "@/lib/intent/signals";
import { dedupeKey, signalImportance, CONFIDENCE_SCORE } from "@/lib/intent/signal-facts";
import type { BuyerStore, StoredSignalInput } from "@/lib/buyers/agent/tools";

/**
 * The Prisma-backed BuyerStore. Constructed with one orgId and one runId;
 * every query below filters on that orgId, so nothing the agent does can
 * read or write another workspace.
 */

export const AGENT_SOURCE_KEY = "agent_web_research";

const EVIDENCE_RANK: Record<string, number> = { inferred: 0, demo: 0, reported: 1, verified: 2 };

export function createPrismaBuyerStore(orgId: string, runId: string): BuyerStore {
  return {
    async getIcp() {
      const icp = await db.icpProfile.findUnique({ where: { orgId } });
      if (!icp) return null;
      return {
        offering: icp.offering,
        idealCustomer: icp.idealCustomer,
        industries: icp.industries,
        regions: icp.regions,
        companySizes: icp.companySizes,
        buyerTitles: icp.buyerTitles,
        signals: icp.signals,
        exclusions: icp.exclusions,
      };
    },

    async listKnownBuyers(limit) {
      const rows = await db.account.findMany({
        where: { orgId },
        select: { id: true, name: true, domain: true, discoveryStatus: true },
        orderBy: { updatedAt: "desc" },
        take: limit,
      });
      return rows.map((r) => ({ id: r.id, name: r.name, domain: r.domain, status: r.discoveryStatus }));
    },

    async findBuyer(name, domain) {
      return db.account.findFirst({
        where: {
          orgId,
          OR: [
            { name: { equals: name, mode: "insensitive" } },
            ...(domain ? [{ domain: { equals: domain, mode: "insensitive" as const } }] : []),
          ],
        },
        select: { id: true, name: true },
      });
    },

    async hasBuyer(id) {
      return (await db.account.count({ where: { id, orgId } })) > 0;
    },

    async createCandidate(input) {
      try {
        return await db.account.create({
          data: {
            orgId,
            name: input.name,
            domain: input.domain,
            industry: input.industry,
            companySize: input.companySize,
            region: input.region,
            source: "agent_discovered",
            verified: false,
            discoveryStatus: "candidate",
            discoveredAt: new Date(),
            discoveredByRunId: runId,
            fitAssessment: input.fitAssessment,
            sources: "Found by the buyer intelligence agent via web search",
          },
          select: { id: true },
        });
      } catch (err) {
        // Same name created concurrently (unique on orgId+name): reuse it.
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
          return db.account.findFirstOrThrow({ where: { orgId, name: input.name }, select: { id: true } });
        }
        throw err;
      }
    },

    async saveFitAssessment(accountId, json) {
      await db.account.updateMany({ where: { id: accountId, orgId }, data: { fitAssessment: json } });
    },

    async saveSignal(accountId, s: StoredSignalInput) {
      // Belt and braces: the tool layer already checked, the store re-checks.
      const owned = await db.account.count({ where: { id: accountId, orgId } });
      if (!owned) throw new Error("Buyer not found in this workspace.");

      const source = await ensureSignalSource(AGENT_SOURCE_KEY, "Agent web research", "api");
      const key = dedupeKey(s.signalType, s.title, s.occurredAt);
      const ttl = SIGNAL_TTL_DAYS[s.signalType as SignalType] ?? 60;
      const expiresAt = new Date(s.occurredAt.getTime() + ttl * 86_400_000);
      const provenance = {
        evidenceKind: s.evidenceKind,
        sourceUrl: s.sourceUrl,
        citedText: s.citedText,
        retrievedAt: new Date(),
        agentRunId: runId,
        confidence: s.confidence,
        confidenceScore: CONFIDENCE_SCORE[s.confidence] ?? 60,
        relevance: s.relevance,
        relevanceReason: s.relevanceReason,
        rawData: JSON.stringify({ verification: s.verification }),
      };

      const existing = await db.buyingSignal.findUnique({
        where: { accountId_dedupeKey: { accountId, dedupeKey: key } },
        select: { id: true, evidenceKind: true },
      });
      if (existing) {
        // Better evidence for a known event upgrades it; equal or worse is a repeat.
        if ((EVIDENCE_RANK[s.evidenceKind] ?? 0) > (EVIDENCE_RANK[existing.evidenceKind] ?? 0)) {
          await db.buyingSignal.update({ where: { id: existing.id, orgId }, data: provenance });
          return "upgraded";
        }
        return "duplicate";
      }

      await db.buyingSignal.create({
        data: {
          orgId,
          accountId,
          signalType: s.signalType,
          title: s.title,
          description: s.description,
          evidence: s.citedText,
          sourceId: source.id,
          occurredAt: s.occurredAt,
          importanceScore: signalImportance(s.signalType),
          dedupeKey: key,
          expiresAt,
          expired: expiresAt.getTime() < Date.now(),
          ...provenance,
        },
      });
      return "created";
    },
  };
}
