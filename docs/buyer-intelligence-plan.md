# Selryn → AI Buyer Intelligence Agent: review and implementation plan

_Branch: `feat/buyer-intelligence-agent` · written 2026-12-06_

Positioning: **Selryn — AI Buyer Intelligence Agent. Identify, prioritize, and
re-engage high-intent buyers.** Built for small B2B growth and marketing
agencies.

Workflow: **Discover → Research → Identify → Prioritize → Re-engage → Learn.**

## 1. What already exists (and is reused)

| Area | Existing asset | Verdict |
| --- | --- | --- |
| Multi-tenancy | Every row hangs off `Organization`; `requireSession()` derives `orgId` from the session | Reuse as-is |
| Auth | Clerk or built-in OTP/password sessions, RBAC (`lib/security/rbac.ts`), audit log | Reuse |
| ICP | `IcpProfile` (industries, sizes, regions, titles, signals, exclusions, autonomy) + AI ICP builder | Reuse; it is the agent's brief |
| Evidence store | `BuyingSignal` with `sourceUrl`, `occurredAt`, `detectedAt`, `confidence`, dedupe key, TTL/expiry | Reuse; extend with provenance |
| Intent scoring | `computeIntentScore` — pure, versioned, snapshot + components | Reuse as the *intent* dimension |
| Fit scoring | `scoreAccount` ICP list matching | Reuse as the deterministic fit baseline |
| Agent queue | `AgentAction` approval queue with autonomy modes, undo, audit | Reuse for human-in-the-loop |
| Recovery | Pure `evaluateRecovery` with absolute exclusions, never totals "recoverable revenue" | Reuse; add a new-signal rule |
| Sending | `sendEmail` with sandbox simulation; `send-guard` pure confirmation rules | Reuse; nothing sends without a click |
| Cron | `/api/cron/*` with `CRON_SECRET` bearer auth, fails closed | Reuse the pattern |
| Design | Geist, oklch indigo primary, `PageHeader`, `EmptyState`, rounded-2xl cards, 11px uppercase section labels | Reuse everywhere |

## 2. Architectural gaps against the brief

1. **No real discovery.** Signal providers are CSV, manual, and a mock. Nothing finds *new* buyers.
2. **Research is not research.** `researchAccount` asks a model to recall a company with "NO live web access". Its output cannot be verified and is stored next to real evidence.
3. **No evidence/inference distinction.** A signal has a confidence label but no record of *how we know*: cited source, user-supplied, or model inference.
4. **The "agent" is a queue, not an agent.** No tool calling, no multi-step reasoning, no run log, no budget.
5. **No unified buyer priority.** Fit (`fitScore`) and intent (`buyingIntentScore`) live in separate columns with no urgency, freshness, or reliability dimension and no recommended next action at the account level.
6. **Nothing learns.** `UserFeedback` is collected and never read.
7. **Recovery ignores the outside world.** Dormant deals only resurface on CRM rules (postponement, unanswered proposal, expired loss reason), never because the buyer's company changed.
8. **No AI cost control.** No per-workspace budget, no usage accounting.
9. **Only OpenAI.** The brief asks for Claude for reasoning.

## 3. Design

### 3.1 Agent runtime (`lib/buyers/agent/`)

- Claude Messages API over `fetch` (injectable for tests), default model `claude-sonnet-5-5`, overridable with `ANTHROPIC_MODEL`.
- **Server tool:** `web_search` (`web_search_20250305`), capped by `max_uses`. Results come back with URLs and `page_age`; citations carry `cited_text`.
- **Client tools** the agent calls to change state, each validated with Zod and scoped to the run's `orgId`:
  `get_icp`, `list_known_buyers`, `record_buyer`, `record_signal`, `assess_fit`, `finish`.
- **Evidence verification guard (deterministic, not trusted to the model):** a signal is stored as `verified` only if its `sourceUrl` was actually returned by a web search *in this run*, it has an `occurredAt` that is not in the future, and it quotes supporting text. Otherwise it is downgraded to `inferred` and labeled as such everywhere. The model cannot promote its own claims.
- **Run log:** `AgentRun` + `AgentStep` rows — every search query, every tool call, every verification decision, token and search counts, cost.
- **Cost controls:** per-workspace monthly budget (`Settings.aiMonthlyBudgetCents`), checked before a run and between turns; per-run caps on turns, searches, and output tokens. A run that would exceed the budget stops with status `STOPPED_BUDGET` and keeps what it found.
- **No key, no fabrication:** without `ANTHROPIC_API_KEY` discovery is disabled and says so. It does not fall back to invented buyers.

### 3.2 Buyer score (`lib/buyers/score.ts`, pure)

0–100 across five dimensions, each with a cap and a human-readable reason per point:

| Dimension | Max | Source |
| --- | --- | --- |
| ICP fit | 30 | Deterministic ICP match, adjusted by the agent's cited fit assessment (bounded ±10) |
| Buying intent | 30 | Existing `computeIntentScore`, rescaled |
| Urgency | 15 | Time-bound signal types (funding, leadership change, new region, marketing hire) still inside their window |
| Freshness | 15 | Age of the newest *verified or reported* signal |
| Evidence reliability | 10 | Share of verified/reported vs inferred evidence; inferred-only buyers are capped |

The LLM contributes judgment where rules are weak (does this company actually match a free-text ICP? is this hiring post a marketing need?) but never writes the number directly: its assessment enters as a bounded, cited adjustment. Every snapshot is persisted with its components and config version.

**Next action** (one per buyer): `contact_now`, `research_more`, `verify_evidence`, `re_engage`, `monitor`, `disqualify` — chosen from the score, evidence state, and contact history, with the reason.

**Learning:** feedback (`relevant` / `not_relevant` / `meeting_booked` / `won`) proposes bounded per-signal-type multipliers (0.6–1.4). Proposals are stored as a `ScoringProfile` and take effect only when a human applies them. Versioned and reversible.

### 3.3 Recovery

Adds rule `new_signal_since_dormant`: an engaged-but-dormant deal resurfaces when a verified or reported buying signal has occurred *after* the last contact. Exclusions remain absolute. The scheduled monitor researches dormant accounts for fresh signals. Re-engagement drafts cite the signal and wait for approval; sending reuses the confirmation guard and checks suppression again at send time.

### 3.4 Dashboard (`/buyers`)

New home: today's priority buyers, newly discovered buyers awaiting review, recovery opportunities, recent signals with evidence badges, opportunity performance (from recorded outcomes only, honest zeros), and agent activity. Buyer detail page shows the score breakdown, evidence with source links and timestamps, next action, and feedback buttons.

## 4. Increments

1. Schema + plan (this document)
2. Pure buyer scorer, next action, evidence verifier, budget math, learning proposals — with tests
3. Claude agent runtime + discovery/research run, run log, cost controls
4. `/buyers` dashboard, buyer detail, agent activity, navigation
5. Recovery: new-signal rule, monitoring, re-engagement drafts with approval
6. Scheduled monitoring cron, docs, full test/typecheck/lint

## 5. Explicitly out of scope

Mass cold email, autonomous sending or calling, scraping sites that forbid it, contact-level personal data enrichment, debt collection, generic CRM features.
