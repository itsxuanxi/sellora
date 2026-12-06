import type { Usage } from "@/lib/buyers/budget";

/**
 * A minimal Claude Messages API client over fetch.
 *
 * Kept small and dependency-free on purpose: the agent needs exactly one
 * endpoint, the fetch is injectable so the whole loop runs in tests against
 * scripted responses, and the content blocks are passed back to the API
 * exactly as received — which server tools (web search's encrypted content)
 * require.
 *
 * No `temperature` and no forced `tool_choice`: current Sonnet models reject
 * non-default sampling parameters and forced tool use.
 */

export interface TextBlock {
  type: "text";
  text: string;
  citations?: Citation[] | null;
}
export interface Citation {
  type: string; // web_search_result_location | ...
  url?: string;
  title?: string;
  cited_text?: string;
}
export interface ToolUseBlock {
  type: "tool_use";
  id: string;
  name: string;
  input: Record<string, unknown>;
}
export interface ServerToolUseBlock {
  type: "server_tool_use";
  id: string;
  name: string;
  input: Record<string, unknown>;
}
export interface WebSearchResult {
  type: "web_search_result";
  url: string;
  title: string;
  page_age?: string | null;
  encrypted_content?: string;
}
export interface WebSearchToolResultBlock {
  type: "web_search_tool_result";
  tool_use_id: string;
  content: WebSearchResult[] | { type: "web_search_tool_result_error"; error_code: string };
}
/** Anything else (thinking blocks and future types) is carried through untouched. */
export interface OtherBlock {
  type: string;
  [key: string]: unknown;
}

export type ContentBlock =
  | TextBlock
  | ToolUseBlock
  | ServerToolUseBlock
  | WebSearchToolResultBlock
  | OtherBlock;

export interface ToolResultBlock {
  type: "tool_result";
  tool_use_id: string;
  content: string;
  is_error?: boolean;
}

export type MessageParam =
  | { role: "user"; content: string | ToolResultBlock[] }
  | { role: "assistant"; content: ContentBlock[] };

export interface ToolDefinition {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

export interface WebSearchToolDefinition {
  type: "web_search_20250305";
  name: "web_search";
  max_uses?: number;
  blocked_domains?: string[];
  user_location?: { type: "approximate"; country?: string; region?: string; city?: string };
}

export interface MessageRequest {
  model: string;
  max_tokens: number;
  system: string;
  messages: MessageParam[];
  tools: (ToolDefinition | WebSearchToolDefinition)[];
}

export interface MessageResponse {
  id: string;
  content: ContentBlock[];
  stop_reason: "end_turn" | "tool_use" | "pause_turn" | "max_tokens" | "stop_sequence" | "refusal" | string;
  usage: Usage;
  model: string;
}

export class ClaudeApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly retryable: boolean
  ) {
    super(message);
    this.name = "ClaudeApiError";
  }
}

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface ClaudeClientOptions {
  apiKey: string;
  fetch?: FetchLike;
  baseUrl?: string;
  apiVersion?: string;
  timeoutMs?: number;
  maxRetries?: number;
  /** Injectable for tests. */
  sleep?: (ms: number) => Promise<void>;
}

const RETRYABLE = new Set([408, 429, 500, 502, 503, 504, 529]);

export function createClaudeClient(opts: ClaudeClientOptions) {
  const doFetch: FetchLike = opts.fetch ?? ((u, i) => fetch(u, i));
  const baseUrl = opts.baseUrl ?? process.env.ANTHROPIC_BASE_URL ?? "https://api.anthropic.com";
  const version = opts.apiVersion ?? process.env.ANTHROPIC_VERSION ?? "2026-10-21";
  const timeoutMs = opts.timeoutMs ?? 90_000;
  const maxRetries = opts.maxRetries ?? 3;
  const sleep = opts.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));

  async function createMessage(req: MessageRequest): Promise<MessageResponse> {
    let attempt = 0;
    for (;;) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      let res: Response;
      try {
        res = await doFetch(`${baseUrl}/v1/messages`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-api-key": opts.apiKey,
            "anthropic-version": version,
          },
          body: JSON.stringify(req),
          signal: controller.signal,
        });
      } catch (err) {
        clearTimeout(timer);
        if (attempt < maxRetries) {
          attempt += 1;
          await sleep(backoff(attempt));
          continue;
        }
        throw new ClaudeApiError(
          err instanceof Error && err.name === "AbortError" ? "Claude API timed out" : "Could not reach the Claude API",
          0,
          true
        );
      }
      clearTimeout(timer);

      if (res.ok) return (await res.json()) as MessageResponse;

      const retryable = RETRYABLE.has(res.status);
      if (retryable && attempt < maxRetries) {
        attempt += 1;
        const header = Number(res.headers.get("retry-after"));
        await sleep(Number.isFinite(header) && header > 0 ? Math.min(header * 1000, 30_000) : backoff(attempt));
        continue;
      }
      let detail = "";
      try {
        const body = (await res.json()) as { error?: { message?: string } };
        detail = body.error?.message ?? "";
      } catch {
        // non-JSON error body
      }
      throw new ClaudeApiError(
        res.status === 401
          ? "The Claude API key was rejected. Check it in Settings → API Keys."
          : `Claude API error ${res.status}${detail ? `: ${detail.slice(0, 200)}` : ""}`,
        res.status,
        retryable
      );
    }
  }

  return { createMessage };
}

function backoff(attempt: number): number {
  return Math.min(1000 * 2 ** (attempt - 1), 8000) + Math.floor(Math.random() * 250);
}

export type ClaudeClient = ReturnType<typeof createClaudeClient>;
