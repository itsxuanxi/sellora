import { test } from "node:test";
import assert from "node:assert/strict";
import { runAgentLoop, newRunEvidence, type StepRecord } from "@/lib/buyers/agent/loop";
import { toolDefinitions, toolHandlers, normalizeDomain, type BuyerStore, type StoredSignalInput, type ToolContext } from "@/lib/buyers/agent/tools";
import { createClaudeClient, type ClaudeClient, type MessageRequest, type MessageResponse } from "@/lib/buyers/agent/claude";

const NOW = new Date("2026-12-06T12:00:00Z");
const REAL_URL = "https://news.example.com/acme-names-new-cmo";
const QUOTE = "Acme Analytics has appointed Dana Ortiz as its first Chief Marketing Officer";

function memoryStore() {
  const buyers = new Map<string, { id: string; name: string; domain: string | null }>();
  const signals: (StoredSignalInput & { accountId: string })[] = [];
  buyers.set("existing1", { id: "existing1", name: "Known Co", domain: "known.co" });
  const store: BuyerStore = {
    async getIcp() {
      return { offering: "B2B demand gen", idealCustomer: "SaaS 20-200", industries: "SaaS", regions: "US", companySizes: "11-50,51-200", buyerTitles: "CMO", signals: null, exclusions: null };
    },
    async listKnownBuyers() {
      return [...buyers.values()].map((b) => ({ ...b, status: null }));
    },
    async findBuyer(name, domain) {
      return [...buyers.values()].find((b) => b.name.toLowerCase() === name.toLowerCase() || (domain && b.domain === domain)) ?? null;
    },
    async hasBuyer(id) {
      return buyers.has(id);
    },
    async createCandidate(input) {
      const id = `b${buyers.size + 1}`;
      buyers.set(id, { id, name: input.name, domain: input.domain });
      return { id };
    },
    async saveFitAssessment() {},
    async saveSignal(accountId, s) {
      signals.push({ ...s, accountId });
      return "created";
    },
  };
  return { store, buyers, signals };
}

/** A fake Claude that plays a script, one response per call, and records requests. */
function scripted(responses: ((req: MessageRequest) => MessageResponse)[]): ClaudeClient & { requests: MessageRequest[] } {
  const requests: MessageRequest[] = [];
  let i = 0;
  return {
    requests,
    async createMessage(req) {
      requests.push(JSON.parse(JSON.stringify(req)));
      const next = responses[i++];
      if (!next) throw new Error("script exhausted");
      return next(req);
    },
  };
}

const usage = (searches = 0) => ({ input_tokens: 1000, output_tokens: 200, server_tool_use: { web_search_requests: searches } });

function ctxFor(store: BuyerStore, mode: "discover" | "account" = "discover", targetAccountId?: string): ToolContext {
  return {
    store,
    evidence: newRunEvidence(),
    now: NOW,
    mode,
    targetAccountId,
    maxBuyers: 3,
    counters: { buyersFound: 0, signalsFound: 0, verified: 0, downgraded: 0 },
    touched: new Set(),
  };
}

test("discovery: search → record buyer → verified and downgraded signals → finish", async () => {
  const { store, buyers, signals } = memoryStore();
  const ctx = ctxFor(store);
  const steps: StepRecord[] = [];

  const client = scripted([
    () => ({
      id: "m1", model: "claude-sonnet-5-5", stop_reason: "pause_turn", usage: usage(1),
      content: [
        { type: "server_tool_use", id: "srv1", name: "web_search", input: { query: "SaaS company new CMO appointed" } },
        { type: "web_search_tool_result", tool_use_id: "srv1", content: [
          { type: "web_search_result", url: REAL_URL, title: "Acme names new CMO", page_age: "Dec 2, 2026", encrypted_content: "enc" },
        ] },
        { type: "text", text: "Acme appointed a CMO.", citations: [{ type: "web_search_result_location", url: REAL_URL, cited_text: QUOTE }] },
      ],
    }),
    () => ({
      id: "m2", model: "claude-sonnet-5-5", stop_reason: "tool_use", usage: usage(),
      content: [{ type: "tool_use", id: "t1", name: "record_buyer", input: {
        name: "Acme Analytics", domain: "https://www.acme-analytics.com/about", industry: "SaaS",
        fit_adjustment: 8, fit_reasons: ["SaaS, 50 staff"], citation_urls: [REAL_URL],
      } }],
    }),
    (req) => {
      const last = req.messages[req.messages.length - 1];
      assert.equal(last.role, "user");
      return {
        id: "m3", model: "claude-sonnet-5-5", stop_reason: "tool_use", usage: usage(),
        content: [
          { type: "tool_use", id: "t2", name: "record_signal", input: {
            buyer_id: "b2", signal_type: "marketing_leader_change", title: "Appointed first CMO",
            source_url: REAL_URL, cited_text: QUOTE, occurred_at: "2026-12-02", relevance: 90, relevance_reason: "New CMO builds an agency roster",
          } },
          { type: "tool_use", id: "t3", name: "record_signal", input: {
            buyer_id: "b2", signal_type: "funding_round", title: "Raised Series B",
            source_url: "https://invented.example.org/acme-series-b", cited_text: "Acme raised a forty million dollar Series B round",
            occurred_at: "2026-11-15", relevance: 70, relevance_reason: "Budget",
          } },
        ],
      };
    },
    () => ({
      id: "m4", model: "claude-sonnet-5-5", stop_reason: "tool_use", usage: usage(),
      content: [{ type: "tool_use", id: "t4", name: "finish", input: { summary: "One buyer; funding claim unverified." } }],
    }),
  ]);

  const result = await runAgentLoop({
    client, model: "claude-sonnet-5-5", system: "sys", prompt: "go",
    tools: toolDefinitions("discover"), handlers: toolHandlers(ctx),
    webSearch: { maxUses: 5 }, limits: { maxTurns: 10, maxOutputTokens: 1000, maxSearches: 5 },
    canContinue: () => true, onStep: (s) => { steps.push(s); }, evidence: ctx.evidence,
  });

  assert.equal(result.status, "DONE");
  assert.equal(result.summary, "One buyer; funding claim unverified.");
  assert.equal(result.turns, 4);
  assert.equal(result.searches, 1);
  assert.ok(buyers.has("b2"));
  assert.equal(buyers.get("b2")!.domain, "acme-analytics.com");
  assert.equal(signals.length, 2);
  const cmo = signals.find((s) => s.signalType === "marketing_leader_change")!;
  const funding = signals.find((s) => s.signalType === "funding_round")!;
  assert.equal(cmo.evidenceKind, "verified");
  assert.equal(cmo.confidence, "high");
  assert.equal(funding.evidenceKind, "inferred");
  assert.deepEqual(ctx.counters, { buyersFound: 1, signalsFound: 2, verified: 1, downgraded: 1 });

  // The web search tool is sent with its cap, and assistant content (with the
  // encrypted search result) round-trips unmodified.
  const ws = client.requests[0].tools[0] as { type: string; max_uses?: number };
  assert.equal(ws.type, "web_search_20250305");
  assert.equal(ws.max_uses, 5);
  const echoed = client.requests[1].messages[1];
  assert.equal(echoed.role, "assistant");
  assert.ok(JSON.stringify(echoed.content).includes('"encrypted_content":"enc"'));
  // No sampling parameters are sent.
  assert.ok(!("temperature" in client.requests[0]));
  assert.ok(steps.some((s) => s.kind === "search" && s.name === "web_search"));
});

test("account runs cannot write to any buyer but their target", async () => {
  const { store } = memoryStore();
  const ctx = ctxFor(store, "account", "existing1");
  const handlers = toolHandlers(ctx);
  assert.equal(handlers.record_buyer, undefined);
  const out = await handlers.record_signal({
    buyer_id: "someone-else", signal_type: "funding_round", title: "x", relevance: 50, relevance_reason: "y",
  });
  assert.equal(out.isError, true);
  assert.match(out.content, /only record signals for its target/);
});

test("proposing a known company returns the existing id instead of a duplicate", async () => {
  const { store, buyers } = memoryStore();
  const ctx = ctxFor(store);
  const out = await toolHandlers(ctx).record_buyer({ name: "known co", fit_adjustment: 0, fit_reasons: ["x"] });
  assert.match(out.content, /already in the workspace \(buyer_id existing1\)/);
  assert.equal(buyers.size, 1);
  assert.equal(ctx.counters.buyersFound, 0);
});

test("the per-run buyer cap is enforced in code", async () => {
  const { store } = memoryStore();
  const ctx = ctxFor(store);
  ctx.maxBuyers = 1;
  const h = toolHandlers(ctx);
  await h.record_buyer({ name: "One", fit_adjustment: 0, fit_reasons: ["x"] });
  const second = await h.record_buyer({ name: "Two", fit_adjustment: 0, fit_reasons: ["x"] });
  assert.equal(second.isError, true);
});

test("invalid tool input comes back as a readable error, not a crash", async () => {
  const { store } = memoryStore();
  const out = await toolHandlers(ctxFor(store)).record_signal({ buyer_id: "existing1", signal_type: "made_up" });
  assert.equal(out.isError, true);
  assert.match(out.content, /Invalid input/);
});

test("the budget check stops the loop before the next API call", async () => {
  const { store } = memoryStore();
  const ctx = ctxFor(store);
  const client = scripted([
    () => ({ id: "m1", model: "claude-sonnet-5-5", stop_reason: "tool_use", usage: usage(),
      content: [{ type: "tool_use", id: "t1", name: "get_icp", input: {} }] }),
  ]);
  let calls = 0;
  const result = await runAgentLoop({
    client, model: "claude-sonnet-5-5", system: "s", prompt: "p",
    tools: toolDefinitions("discover"), handlers: toolHandlers(ctx), webSearch: null,
    limits: { maxTurns: 10, maxOutputTokens: 100, maxSearches: 5 },
    canContinue: () => calls++ === 0, onStep: () => {}, evidence: ctx.evidence,
  });
  assert.equal(result.status, "STOPPED_BUDGET");
  assert.equal(client.requests.length, 1);
  assert.ok(result.costMicros > 0);
});

test("the turn limit ends a run that never finishes", async () => {
  const { store } = memoryStore();
  const ctx = ctxFor(store);
  const loopForever = () => ({ id: "m", model: "claude-sonnet-5-5", stop_reason: "tool_use", usage: usage(),
    content: [{ type: "tool_use", id: "t", name: "get_icp", input: {} }] });
  const client = scripted([loopForever, loopForever, loopForever]);
  const result = await runAgentLoop({
    client, model: "claude-sonnet-5-5", system: "s", prompt: "p",
    tools: toolDefinitions("discover"), handlers: toolHandlers(ctx), webSearch: null,
    limits: { maxTurns: 3, maxOutputTokens: 100, maxSearches: 5 },
    canContinue: () => true, onStep: () => {}, evidence: ctx.evidence,
  });
  assert.equal(result.status, "STOPPED_LIMIT");
});

test("API failures end the run as FAILED with the message", async () => {
  const { store } = memoryStore();
  const ctx = ctxFor(store);
  const client: ClaudeClient = { async createMessage() { throw new Error("Claude API error 400: bad"); } };
  const result = await runAgentLoop({
    client, model: "m", system: "s", prompt: "p", tools: [], handlers: toolHandlers(ctx), webSearch: null,
    limits: { maxTurns: 3, maxOutputTokens: 100, maxSearches: 5 },
    canContinue: () => true, onStep: () => {}, evidence: ctx.evidence,
  });
  assert.equal(result.status, "FAILED");
  assert.match(result.error!, /400/);
});

test("client retries 529 then succeeds, and does not retry 400", async () => {
  let n = 0;
  const ok = { id: "x", content: [], stop_reason: "end_turn", usage: {}, model: "m" };
  const client = createClaudeClient({
    apiKey: "k",
    sleep: async () => {},
    fetch: async () => {
      n += 1;
      return n === 1
        ? new Response("{}", { status: 529 })
        : new Response(JSON.stringify(ok), { status: 200 });
    },
  });
  await client.createMessage({ model: "m", max_tokens: 1, system: "", messages: [], tools: [] });
  assert.equal(n, 2);

  let m = 0;
  const bad = createClaudeClient({
    apiKey: "k", sleep: async () => {},
    fetch: async () => { m += 1; return new Response(JSON.stringify({ error: { message: "nope" } }), { status: 400 }); },
  });
  await assert.rejects(bad.createMessage({ model: "m", max_tokens: 1, system: "", messages: [], tools: [] }), /400: nope/);
  assert.equal(m, 1);
});

test("normalizeDomain accepts URLs and rejects junk", () => {
  assert.equal(normalizeDomain("https://www.Acme.io/pricing"), "acme.io");
  assert.equal(normalizeDomain("not a domain"), null);
});
