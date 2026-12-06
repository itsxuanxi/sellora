import { usageCostMicros } from "@/lib/buyers/budget";
import { normalizeUrl, type RunEvidence } from "@/lib/buyers/evidence";
import type {
  ClaudeClient,
  ContentBlock,
  MessageParam,
  ToolDefinition,
  ToolResultBlock,
  WebSearchToolDefinition,
} from "@/lib/buyers/agent/claude";

/**
 * The agent loop: plan → search → call tools → observe → repeat.
 *
 * Claude decides what to search and which tool to call next; this loop owns
 * everything that must not be left to the model — the turn and search caps,
 * the budget check before every turn, the collection of what the search API
 * actually returned (the ground truth the evidence guard checks against), and
 * a step log of everything that happened.
 *
 * No database access here. Tool handlers and the step sink are injected, so
 * the loop runs in tests against scripted API responses.
 */

export interface ToolHandlerResult {
  content: string;
  isError?: boolean;
  /** Ends the run after this tool result (the `finish` tool). */
  finish?: { summary: string };
}

export type ToolHandler = (input: Record<string, unknown>) => Promise<ToolHandlerResult>;

export interface StepRecord {
  kind: "search" | "tool" | "verify" | "note" | "error";
  name: string;
  input?: unknown;
  output?: unknown;
  ok: boolean;
}

export interface LoopOptions {
  client: ClaudeClient;
  model: string;
  system: string;
  prompt: string;
  tools: ToolDefinition[];
  handlers: Record<string, ToolHandler>;
  webSearch: { maxUses: number; blockedDomains?: string[] } | null;
  limits: { maxTurns: number; maxOutputTokens: number; maxSearches: number };
  /** Return false to stop before the next API call (monthly budget). */
  canContinue: (runCostMicros: number) => boolean;
  onStep: (step: StepRecord) => Promise<void> | void;
  /** Mutated as searches return; handlers read it to verify evidence. */
  evidence: RunEvidence;
}

export type LoopStatus = "DONE" | "STOPPED_BUDGET" | "STOPPED_LIMIT" | "FAILED";

export interface LoopResult {
  status: LoopStatus;
  summary: string | null;
  turns: number;
  inputTokens: number;
  outputTokens: number;
  searches: number;
  costMicros: number;
  error: string | null;
}

export function newRunEvidence(): RunEvidence {
  return { seenSources: new Map(), citations: new Map() };
}

/** Records what the API returned: search results and its own citations. */
export function absorbEvidence(blocks: ContentBlock[], evidence: RunEvidence): {
  queries: string[];
  results: { url: string; title: string }[];
  errors: string[];
} {
  const queries: string[] = [];
  const results: { url: string; title: string }[] = [];
  const errors: string[] = [];
  for (const b of blocks) {
    if (b.type === "server_tool_use" && (b as { name?: string }).name === "web_search") {
      const q = (b as { input?: { query?: unknown } }).input?.query;
      if (typeof q === "string") queries.push(q);
    } else if (b.type === "web_search_tool_result") {
      const content = (b as { content: unknown }).content;
      if (Array.isArray(content)) {
        for (const r of content as { type?: string; url?: string; title?: string; page_age?: string | null }[]) {
          if (r.type !== "web_search_result" || !r.url) continue;
          const key = normalizeUrl(r.url);
          if (!key) continue;
          evidence.seenSources.set(key, { title: r.title ?? "", pageAge: r.page_age ?? null });
          results.push({ url: r.url, title: r.title ?? "" });
        }
      } else if (content && typeof content === "object") {
        errors.push(String((content as { error_code?: unknown }).error_code ?? "unknown"));
      }
    } else if (b.type === "text") {
      for (const c of (b as { citations?: { url?: string; cited_text?: string }[] | null }).citations ?? []) {
        const key = normalizeUrl(c.url);
        if (!key || !c.cited_text) continue;
        const list = evidence.citations.get(key) ?? [];
        list.push(c.cited_text);
        evidence.citations.set(key, list);
      }
    }
  }
  return { queries, results, errors };
}

export async function runAgentLoop(o: LoopOptions): Promise<LoopResult> {
  const messages: MessageParam[] = [{ role: "user", content: o.prompt }];
  const toolset: (ToolDefinition | WebSearchToolDefinition)[] = [...o.tools];
  if (o.webSearch) {
    toolset.unshift({
      type: "web_search_20250305",
      name: "web_search",
      max_uses: o.webSearch.maxUses,
      ...(o.webSearch.blockedDomains?.length ? { blocked_domains: o.webSearch.blockedDomains } : {}),
    });
  }

  const totals = { turns: 0, inputTokens: 0, outputTokens: 0, searches: 0, costMicros: 0 };
  const result = (status: LoopStatus, summary: string | null, error: string | null = null): LoopResult => ({
    status,
    summary,
    error,
    ...totals,
  });

  while (totals.turns < o.limits.maxTurns) {
    if (!o.canContinue(totals.costMicros)) {
      await o.onStep({ kind: "note", name: "budget_stop", output: { costMicros: totals.costMicros }, ok: false });
      return result("STOPPED_BUDGET", null);
    }
    if (totals.searches > o.limits.maxSearches) {
      await o.onStep({ kind: "note", name: "search_limit", output: { searches: totals.searches }, ok: false });
      return result("STOPPED_LIMIT", null);
    }

    let response;
    try {
      response = await o.client.createMessage({
        model: o.model,
        max_tokens: o.limits.maxOutputTokens,
        system: o.system,
        messages,
        tools: toolset,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown error";
      await o.onStep({ kind: "error", name: "claude_api", output: { message }, ok: false });
      return result("FAILED", null, message);
    }

    totals.turns += 1;
    totals.inputTokens +=
      (response.usage.input_tokens ?? 0) +
      (response.usage.cache_read_input_tokens ?? 0) +
      (response.usage.cache_creation_input_tokens ?? 0);
    totals.outputTokens += response.usage.output_tokens ?? 0;
    totals.searches += response.usage.server_tool_use?.web_search_requests ?? 0;
    totals.costMicros += usageCostMicros(o.model, response.usage);

    const seen = absorbEvidence(response.content, o.evidence);
    for (const q of seen.queries) await o.onStep({ kind: "search", name: "web_search", input: { query: q }, ok: true });
    if (seen.results.length) {
      await o.onStep({ kind: "search", name: "results", output: seen.results.slice(0, 10), ok: true });
    }
    for (const e of seen.errors) await o.onStep({ kind: "search", name: "search_error", output: { error: e }, ok: false });

    // Assistant content goes back exactly as received (encrypted search
    // content must round-trip unmodified).
    messages.push({ role: "assistant", content: response.content });

    if (response.stop_reason === "pause_turn") continue;

    if (response.stop_reason !== "tool_use") {
      const text = response.content
        .filter((b): b is { type: "text"; text: string } => b.type === "text")
        .map((b) => b.text)
        .join("")
        .trim();
      if (response.stop_reason === "refusal") {
        await o.onStep({ kind: "note", name: "refusal", output: { text: text.slice(0, 500) }, ok: false });
        return result("FAILED", null, "The model declined this request.");
      }
      return result("DONE", text ? text.slice(0, 2000) : null);
    }

    const toolResults: ToolResultBlock[] = [];
    let finish: { summary: string } | undefined;
    for (const block of response.content) {
      if (block.type !== "tool_use") continue;
      const use = block as { id: string; name: string; input: Record<string, unknown> };
      const handler = o.handlers[use.name];
      let out: ToolHandlerResult;
      if (!handler) {
        out = { content: `Unknown tool "${use.name}".`, isError: true };
      } else {
        try {
          out = await handler(use.input ?? {});
        } catch (err) {
          out = { content: err instanceof Error ? err.message : "Tool failed.", isError: true };
        }
      }
      await o.onStep({ kind: "tool", name: use.name, input: use.input, output: out.content, ok: !out.isError });
      toolResults.push({ type: "tool_result", tool_use_id: use.id, content: out.content, ...(out.isError ? { is_error: true } : {}) });
      if (out.finish) finish = out.finish;
    }

    if (finish) return result("DONE", finish.summary);
    messages.push({ role: "user", content: toolResults });
  }

  await o.onStep({ kind: "note", name: "turn_limit", output: { turns: totals.turns }, ok: false });
  return result("STOPPED_LIMIT", null);
}
