import { z } from "zod";
import { SIGNAL_LABELS, SIGNAL_TYPES } from "@/lib/intent/config";
import { FIT_ADJUSTMENT_LIMIT } from "@/lib/buyers/config";
import { normalizeUrl, verifyClaim, type RunEvidence } from "@/lib/buyers/evidence";
import type { ToolDefinition } from "@/lib/buyers/agent/claude";
import type { ToolHandler } from "@/lib/buyers/agent/loop";

/**
 * The agent's tools: the only way it can read or change workspace state.
 *
 * Every handler goes through a `BuyerStore` that is already scoped to one
 * workspace — there is no tool argument that names an organization, so a
 * prompt-injected page cannot point the agent at somebody else's data. Inputs
 * are validated with Zod; a bad call returns an error the model can read and
 * correct rather than throwing.
 */

export interface IcpView {
  offering: string | null;
  idealCustomer: string | null;
  industries: string | null;
  regions: string | null;
  companySizes: string | null;
  buyerTitles: string | null;
  signals: string | null;
  exclusions: string | null;
}

export interface StoredSignalInput {
  signalType: string;
  title: string;
  description: string | null;
  sourceUrl: string | null;
  citedText: string | null;
  occurredAt: Date;
  confidence: "high" | "medium" | "low";
  evidenceKind: "verified" | "inferred";
  relevance: number | null;
  relevanceReason: string | null;
  verification: string[];
}

export interface BuyerStore {
  getIcp(): Promise<IcpView | null>;
  listKnownBuyers(limit: number): Promise<{ id: string; name: string; domain: string | null; status: string | null }[]>;
  findBuyer(name: string, domain: string | null): Promise<{ id: string; name: string } | null>;
  hasBuyer(id: string): Promise<boolean>;
  createCandidate(input: {
    name: string;
    domain: string | null;
    industry: string | null;
    companySize: string | null;
    region: string | null;
    fitAssessment: string;
  }): Promise<{ id: string }>;
  saveFitAssessment(accountId: string, json: string): Promise<void>;
  saveSignal(accountId: string, signal: StoredSignalInput): Promise<"created" | "upgraded" | "duplicate">;
}

export interface ToolContext {
  store: BuyerStore;
  evidence: RunEvidence;
  now: Date;
  /** Discovery may create buyers; account runs may only touch their target. */
  mode: "discover" | "account";
  targetAccountId?: string;
  maxBuyers: number;
  counters: { buyersFound: number; signalsFound: number; verified: number; downgraded: number };
  touched: Set<string>;
}

export function normalizeDomain(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const s = raw.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#]/)[0];
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s) ? s : null;
}

const signalTypeEnum = z.enum(SIGNAL_TYPES as [string, ...string[]]);
const shortText = (max: number) => z.string().trim().min(1).max(max);

const recordBuyerSchema = z.object({
  name: shortText(120),
  domain: z.string().trim().max(200).optional().nullable(),
  industry: z.string().trim().max(80).optional().nullable(),
  company_size: z.string().trim().max(40).optional().nullable(),
  region: z.string().trim().max(80).optional().nullable(),
  fit_adjustment: z.number().int().min(-FIT_ADJUSTMENT_LIMIT).max(FIT_ADJUSTMENT_LIMIT),
  fit_reasons: z.array(shortText(240)).max(5),
  fit_gaps: z.array(shortText(240)).max(5).default([]),
  citation_urls: z.array(z.string().max(2000)).max(5).default([]),
});

const assessFitSchema = recordBuyerSchema.pick({
  fit_adjustment: true,
  fit_reasons: true,
  fit_gaps: true,
  citation_urls: true,
});

const recordSignalSchema = z.object({
  buyer_id: shortText(64),
  signal_type: signalTypeEnum,
  title: shortText(160),
  description: z.string().trim().max(600).optional().nullable(),
  source_url: z.string().trim().max(2000).optional().nullable(),
  cited_text: z.string().trim().max(600).optional().nullable(),
  occurred_at: z.string().trim().max(40).optional().nullable(),
  relevance: z.number().int().min(0).max(100),
  relevance_reason: shortText(300),
});

const finishSchema = z.object({ summary: shortText(1500) });

function zodMessage(err: z.ZodError): string {
  return `Invalid input: ${err.issues
    .slice(0, 4)
    .map((i) => `${i.path.join(".") || "input"} ${i.message}`)
    .join("; ")}`;
}

function countSeenCitations(urls: string[], evidence: RunEvidence): number {
  return urls.filter((u) => {
    const k = normalizeUrl(u);
    return k ? evidence.seenSources.has(k) : false;
  }).length;
}

const signalTypeList = SIGNAL_TYPES.map((t) => `${t} (${SIGNAL_LABELS[t]})`).join("; ");

export function toolDefinitions(mode: "discover" | "account"): ToolDefinition[] {
  const defs: ToolDefinition[] = [
    {
      name: "get_icp",
      description:
        "Read the agency's Ideal Customer Profile: what it sells, who it sells to, target industries, sizes, regions, buyer titles, signals it cares about, and exclusions. Call this first.",
      input_schema: { type: "object", properties: {}, additionalProperties: false },
    },
    {
      name: "list_known_buyers",
      description:
        "List companies already in the workspace (including dismissed ones), so you do not propose duplicates or companies the agency has rejected.",
      input_schema: { type: "object", properties: {}, additionalProperties: false },
    },
    {
      name: "record_signal",
      description: `Record one buying signal for a buyer, backed by evidence you found with web_search. Provide the exact source URL from a search result, a verbatim supporting passage from that page, and the date the event happened (YYYY-MM-DD). Claims whose URL was not returned by a search in this session, or that lack a quote or date, are stored as unverified inference — say so honestly rather than guessing. Rate relevance (0-100) to what this agency sells. Signal types: ${signalTypeList}.`,
      input_schema: {
        type: "object",
        properties: {
          buyer_id: { type: "string", description: "Id returned by record_buyer, or the target buyer's id." },
          signal_type: { type: "string", enum: SIGNAL_TYPES },
          title: { type: "string", description: "One factual line, e.g. 'Hiring a Head of Growth'." },
          description: { type: "string" },
          source_url: { type: "string" },
          cited_text: { type: "string", description: "Verbatim passage from the source supporting the claim." },
          occurred_at: { type: "string", description: "YYYY-MM-DD the event happened." },
          relevance: { type: "integer", minimum: 0, maximum: 100 },
          relevance_reason: { type: "string" },
        },
        required: ["buyer_id", "signal_type", "title", "relevance", "relevance_reason"],
        additionalProperties: false,
      },
    },
    {
      name: "finish",
      description: "End the run with a short summary of what you found, what you could not verify, and anything the agency should check.",
      input_schema: {
        type: "object",
        properties: { summary: { type: "string" } },
        required: ["summary"],
        additionalProperties: false,
      },
    },
  ];

  const fitProps = {
    fit_adjustment: {
      type: "integer",
      minimum: -FIT_ADJUSTMENT_LIMIT,
      maximum: FIT_ADJUSTMENT_LIMIT,
      description: "How much better (+) or worse (-) this company fits the ICP than its basic firmographics suggest, in percentage points.",
    },
    fit_reasons: { type: "array", items: { type: "string" }, maxItems: 5 },
    fit_gaps: { type: "array", items: { type: "string" }, maxItems: 5, description: "What does not fit, or is unknown." },
    citation_urls: { type: "array", items: { type: "string" }, maxItems: 5, description: "Search-result URLs supporting the assessment." },
  };

  if (mode === "discover") {
    defs.splice(2, 0, {
      name: "record_buyer",
      description:
        "Propose a company as a candidate buyer for the agency. It is added as a candidate for a person to review, never contacted automatically. Only propose companies you found evidence about in this session. Do not record personal contact details.",
      input_schema: {
        type: "object",
        properties: {
          name: { type: "string" },
          domain: { type: "string", description: "Company website domain, e.g. acme.com" },
          industry: { type: "string" },
          company_size: { type: "string", description: "Employee range, e.g. 11-50" },
          region: { type: "string" },
          ...fitProps,
        },
        required: ["name", "fit_adjustment", "fit_reasons"],
        additionalProperties: false,
      },
    });
  } else {
    defs.splice(2, 0, {
      name: "assess_fit",
      description: "Record your assessment of how well the target buyer fits the agency's ICP, with cited sources.",
      input_schema: {
        type: "object",
        properties: fitProps,
        required: ["fit_adjustment", "fit_reasons"],
        additionalProperties: false,
      },
    });
  }
  return defs;
}

export function toolHandlers(ctx: ToolContext): Record<string, ToolHandler> {
  const handlers: Record<string, ToolHandler> = {
    async get_icp() {
      const icp = await ctx.store.getIcp();
      if (!icp) return { content: "No ICP has been defined yet. Use only broad judgment and say fit is uncertain." };
      return { content: JSON.stringify(icp) };
    },

    async list_known_buyers() {
      const rows = await ctx.store.listKnownBuyers(200);
      return {
        content: rows.length
          ? JSON.stringify(rows.map((r) => ({ name: r.name, domain: r.domain, status: r.status ?? "in workspace" })))
          : "No companies in the workspace yet.",
      };
    },

    async record_signal(input) {
      const parsed = recordSignalSchema.safeParse(input);
      if (!parsed.success) return { content: zodMessage(parsed.error), isError: true };
      const p = parsed.data;

      if (ctx.mode === "account" && p.buyer_id !== ctx.targetAccountId) {
        return { content: "This run may only record signals for its target buyer.", isError: true };
      }
      if (!(await ctx.store.hasBuyer(p.buyer_id))) {
        return { content: `Unknown buyer_id "${p.buyer_id}". Use an id returned by record_buyer.`, isError: true };
      }

      const verdict = verifyClaim(
        {
          signalType: p.signal_type,
          title: p.title,
          sourceUrl: p.source_url,
          citedText: p.cited_text,
          occurredAt: p.occurred_at,
        },
        ctx.evidence,
        ctx.now
      );
      if (!verdict.accepted) return { content: `Not recorded: ${verdict.reason}`, isError: true };

      const outcome = await ctx.store.saveSignal(p.buyer_id, {
        signalType: p.signal_type,
        title: p.title,
        description: p.description ?? null,
        sourceUrl: verdict.sourceUrl,
        citedText: p.cited_text ? p.cited_text.slice(0, 300) : null,
        occurredAt: verdict.occurredAt,
        confidence: verdict.confidence,
        evidenceKind: verdict.kind,
        relevance: p.relevance,
        relevanceReason: p.relevance_reason,
        verification: verdict.reasons,
      });
      ctx.touched.add(p.buyer_id);
      if (outcome !== "duplicate") {
        ctx.counters.signalsFound += 1;
        if (verdict.kind === "verified") ctx.counters.verified += 1;
        else ctx.counters.downgraded += 1;
      }
      const label = verdict.kind === "verified" ? "VERIFIED" : "UNVERIFIED (stored as inference)";
      return {
        content: `${outcome === "duplicate" ? "Already recorded" : "Recorded"} as ${label}. ${verdict.reasons.join(" ")}`,
      };
    },

    async finish(input) {
      const parsed = finishSchema.safeParse(input);
      if (!parsed.success) return { content: zodMessage(parsed.error), isError: true };
      return { content: "Run finished.", finish: { summary: parsed.data.summary } };
    },
  };

  if (ctx.mode === "discover") {
    handlers.record_buyer = async (input) => {
      const parsed = recordBuyerSchema.safeParse(input);
      if (!parsed.success) return { content: zodMessage(parsed.error), isError: true };
      const p = parsed.data;
      const domain = normalizeDomain(p.domain);

      const existing = await ctx.store.findBuyer(p.name, domain);
      if (existing) {
        ctx.touched.add(existing.id);
        return {
          content: `${existing.name} is already in the workspace (buyer_id ${existing.id}). You may record new signals for it; do not propose it again.`,
        };
      }
      if (ctx.counters.buyersFound >= ctx.maxBuyers) {
        return {
          content: `This run's limit of ${ctx.maxBuyers} new buyers is reached. Record remaining signals for buyers already proposed, then finish.`,
          isError: true,
        };
      }
      const citations = countSeenCitations(p.citation_urls, ctx.evidence);
      const created = await ctx.store.createCandidate({
        name: p.name,
        domain,
        industry: p.industry ?? null,
        companySize: p.company_size ?? null,
        region: p.region ?? null,
        fitAssessment: JSON.stringify({
          adjustment: p.fit_adjustment,
          reasons: p.fit_reasons,
          gaps: p.fit_gaps,
          citations,
          citationUrls: p.citation_urls,
        }),
      });
      ctx.counters.buyersFound += 1;
      ctx.touched.add(created.id);
      return {
        content: `Added ${p.name} as a candidate (buyer_id ${created.id}). ${citations} of ${p.citation_urls.length} cited URLs were returned by your searches. Now record its buying signals.`,
      };
    };
  } else {
    handlers.assess_fit = async (input) => {
      const parsed = assessFitSchema.safeParse(input);
      if (!parsed.success) return { content: zodMessage(parsed.error), isError: true };
      const p = parsed.data;
      const citations = countSeenCitations(p.citation_urls, ctx.evidence);
      await ctx.store.saveFitAssessment(
        ctx.targetAccountId!,
        JSON.stringify({
          adjustment: p.fit_adjustment,
          reasons: p.fit_reasons,
          gaps: p.fit_gaps,
          citations,
          citationUrls: p.citation_urls,
        })
      );
      ctx.touched.add(ctx.targetAccountId!);
      return { content: `Fit assessment saved (${citations} verified citation${citations === 1 ? "" : "s"}).` };
    };
  }

  return handlers;
}
