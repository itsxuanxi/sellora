/**
 * The single source of truth for every number and phrase in the marketing
 * product demos.
 *
 * One deal — Cloudmint — is followed through all four stages of the hero
 * carousel and reused by the capability panels and the query demo further
 * down the page. That continuity is the point: a visitor should feel they are
 * watching Selryn do one piece of work, not flipping through four unrelated
 * screenshots.
 *
 * Because every surface reads from here, a claim can only be wrong in one
 * place — and the claim that matters is the ordering one. The priority
 * capsule ranks by what is overdue, in the rule order the product itself
 * uses (RULE_ORDER in lib/followup/rules.ts): an unanswered proposal, then a
 * missing next step, then plain silence.
 *
 * It used to rank by deal value × win probability, print that formula on
 * screen and conclude "Cloudmint is the better hour". That is the mechanism
 * the product was deliberately moved off, because it chose whom to call from
 * a number nothing had calibrated. A homepage still demonstrating it was
 * advertising a behaviour the application no longer has, which is the worst
 * kind of stale copy: it reads as a specification.
 *
 * For the same reason, no percentage here is presented as a probability of
 * closing.
 *
 * All figures are illustrative sample data for a fictional pipeline.
 */

import { rankFollowUps } from "@/lib/followup/rules";
import {
  DEMO_EVIDENCE,
  DEMO_PIPELINE,
  demoDeal,
} from "@/components/marketing/home/product-demo-data";

/**
 * The one deal the hero follows, read off the pipeline rather than retyped.
 *
 * All three panels are Northwind Studio: who needs you first, why it is that
 * deal, and what to send them. Before this they were a pipeline, then
 * Cloudmint, then Cloudmint again — three panels a visitor had to stitch
 * together themselves, which is work, and the first thing a visitor stops
 * doing.
 *
 * Northwind rather than the biggest deal on purpose. Brightcart is larger
 * and sits third once the rules have run, so a hero built on Northwind is
 * making the argument the product exists to make: the deal that needs you
 * today is not the one your CRM puts at the top. The figure itself comes
 * from DEMO_PIPELINE, so moving it there moves it here.
 */
const NORTHWIND = demoDeal("d_northwind");
const NORTHWIND_VALUE = NORTHWIND.amount ?? 0;

/**
 * The records behind it — the same array the interactive demo prints in its
 * evidence panel.
 *
 * The WHY panel's rows and the WHAT TO SEND draft's citations are both built
 * from this, so "every reason points at a record you can see" is structural
 * rather than a thing somebody remembered to keep true. A record removed
 * here disappears from both.
 */
const NORTHWIND_RECORDS = DEMO_EVIDENCE.d_northwind;

/** The seller whose pipeline this is. Sample data, named for continuity. */
const DEMO_OWNER = "Alex Rivera";

export const DEMO_DATA_NOTE = "Sample data shown for illustration";

// ── Screen 2: workflow scenarios ───────────────────────────────────────────

export interface ScenarioStep {
  label: string;
  /** Optional detail shown under the step once it lands. */
  note?: string;
  /**
   * ms to wait before this step lands. Optional so a step list reads as
   * content first; STEP_DEFAULT_DELAY_MS fills the gaps. Longer beats go on
   * the steps that carry a turn in the story — the risk landing, the human
   * approving — because those are the ones a visitor needs a moment to read.
   */
  delay?: number;
}

export interface Scenario {
  id: string;
  tabLabel: string;
  title: string;
  account: string;
  steps: ScenarioStep[];
  outcome: { label: string; value: string; tone: "good" | "accent" }[];
  /** The headline result line under the outcome grid. */
  result: string;
}

/** Fallback beat between scenario steps. */
export const STEP_DEFAULT_DELAY_MS = 850;

/** Per-scenario step delays, index-aligned, for the sequence clock. */
export function stepDelays(scenario: Scenario): number[] {
  return scenario.steps.map((s) => s.delay ?? STEP_DEFAULT_DELAY_MS);
}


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
  { key: "csv", name: "CSV import (deals and signals)", built: true },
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
  { text: "Clear reasoning behind every recommendation", status: "available" },
  { text: "Role-based access across five roles", status: "available" },
  { text: "Auditable action history", status: "available" },
  { text: "Customer data is not used to train shared models", status: "available" },
  { text: "Works alongside your existing CRM", status: "available" },
];

/**
 * What Selryn records on every follow-up — shown where customer outcome
 * metrics would normally go.
 *
 * That slot held three cards reading "—" above the labels "Follow-up speed
 * improvement", "Rep hours saved each week" and "Pipeline coverage", under
 * the heading "Customer outcomes", with a line promising to publish them once
 * measured. The intent was honest and the effect was not: three empty boxes
 * on a pricing-adjacent screen read as a product with no customers, which is
 * the one thing a visitor cannot un-see. And they were the only part of the
 * page a reader could not check.
 *
 * These five are checkable. Each is a column that exists and a step a visitor
 * walks through in the demo, so the section now says what the product does
 * instead of apologising for what has not been measured.
 */
export const RECORDED_STEPS: { step: string; detail: string }[] = [
  {
    step: "The risk, and where it came from",
    detail: "Which rule fired, on which email or deal field, and its date.",
  },
  {
    step: "The recommendation, when it was made",
    detail: "Kept even after it is withdrawn, so advice cannot be rewritten later.",
  },
  {
    step: "Selryn's draft, and the version you sent",
    detail: "Both stored, with a flag for whether a human changed it.",
  },
  {
    step: "Who approved it, and when",
    detail: "Nothing customer-facing has a path that skips this.",
  },
  {
    step: "What the buyer did next",
    detail: "A reply, a meeting, a stage move — or nothing, which also counts.",
  },
];

// ═══════════════════════════════════════════════════════════════════════════
// Hero: four auto-executing scenarios
//
// Each tab is a script, not a screenshot. A step's `action` says what kind of
// work Selryn is doing at that moment and its `payload` carries the data the
// stage renders — so adding a step is a data edit, not another branch of
// animation code.
//
// Timing follows one rule: a step's `delay` is the beat BEFORE it lands, so
// delays[0] is the pause between the tab opening and its first line. Values
// sit in the 500–1200ms band that reads as work happening rather than a
// slideshow, and each scenario's dwell time is summed from its own steps by
// sequenceDuration() rather than being a single number applied to all four —
// a nine-step scenario given seven seconds gets cut off mid-sentence.
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Tab labels name the answer the panel contains, not the operation Selryn
 * performs on it.
 *
 * They read "Detect signals", "Name the blocker", "Recommend action",
 * "Measure outcome" — four verbs describing what the software does, which
 * is the vendor's point of view. A visitor is asking what they get. The four
 * questions below are parallel, so the strip reads as one chain rather than
 * four features, and none of them needs translating.
 */
/** The kinds of work a step can represent, in loop order. */
export type DemoActionKind =
  | "signal"
  | "analyze"
  | "score"
  | "rank"
  | "recommend"
  | "approve"
  | "execute"
  | "response"
  | "outcome";

export interface DemoStepBase {
  id: string;
  /** ms to wait before this step lands. */
  delay: number;
  action: DemoActionKind;
  /** The processing line shown in the stage footer once this step lands. */
  status?: string;
}

/** A buying signal arriving in the feed. */
export interface SignalStep extends DemoStepBase {
  action: "signal";
  payload: {
    label: string;
    detail?: string;
    at: string;
    tone?: "good" | "risk";
  };
}

/** Selryn thinking. Renders as a working line, never a spinner for its own sake. */
export interface AnalyzeStep extends DemoStepBase {
  action: "analyze";
  payload: { label: string };
}

/** A tracked number moving. `from`/`to` drive the count-up. */
export interface ScoreStep extends DemoStepBase {
  action: "score";
  payload: {
    metric: string;
    from: number;
    to: number;
    suffix?: string;
    /** Short verdict shown beside the number once it settles. */
    verdict?: string;
    tone?: "good" | "risk";
  };
}

/**
 * The ranked pipeline. Renders as a real table rather than a sentence about
 * ranking, because the claim being made - that expected revenue reorders the
 * list away from deal size - is only checkable if the numbers are on screen.
 */
export interface RankStep extends DemoStepBase {
  action: "rank";
  payload: {
    /** Company ids from DEMO_DEALS, in the order to display. */
    order: string[];
    /** Highlighted row, for the "moved to first" beat. */
    highlight?: string;
    caption?: string;
  };
}

/** The human-approval control. Present in the demo because it is the product's
 *  central promise: nothing customer-facing leaves without a person. */
export interface ApproveStep extends DemoStepBase {
  action: "approve";
  payload: { label: string; state: "awaiting" | "approved"; note?: string };
}

/** The single recommended action, with the evidence behind it. */
export interface RecommendStep extends DemoStepBase {
  action: "recommend";
  payload: {
    headline: string;
    why: string;
    evidence: string[];
    /** The CRM's own amount on this deal. Not an estimate derived from it. */
    atStake?: number;
    /** The drafted message, shown as editable text before approval. */
    draft?: { subject: string; body: string };
  };
}

/** A human approving, and the action going out. */
export interface ExecuteStep extends DemoStepBase {
  action: "execute";
  payload: { label: string; state: "awaiting" | "approved" | "sent" };
}

/** What the customer did back. */
export interface ResponseStep extends DemoStepBase {
  action: "response";
  payload: { quote?: string; label: string; who?: string };
}

/** A commercial result: a stage move, a probability change, or both. */
export interface OutcomeStep extends DemoStepBase {
  action: "outcome";
  payload: {
    label: string;
    stageFrom?: string;
    stageTo?: string;
    metric?: string;
    from?: number;
    to?: number;
    prefix?: string;
  };
}

export type DemoStep =
  | SignalStep
  | AnalyzeStep
  | ScoreStep
  | RankStep
  | RecommendStep
  | ApproveStep
  | ExecuteStep
  | ResponseStep
  | OutcomeStep;

/**
 * The record rail — the structured half of a panel.
 *
 * The step list on the left is Selryn *working*; the rail is the record that
 * work is being written into. Without it a panel is a feed of sentences, which
 * is what a process diagram looks like, not what software looks like. Software
 * has a right-hand side where fields resolve one by one and a completeness
 * figure at the bottom.
 *
 * Every row names a real field with a machine key, because that is how the
 * product actually stores it, and a reader can tell the difference between a
 * field and a bullet point at a glance.
 */
export interface RailField {
  /** Machine key, rendered in the product's own monospace field style. */
  key: string;
  value: string;
  /**
   * Steps that must have landed before this row resolves. 0 means the row is
   * part of the record from the first frame — the account, the owner, the
   * amount — so the rail is never an empty box waiting to be filled.
   */
  after: number;
  tone?: "good" | "risk" | "pending";
}

/** The completeness figure under the fields. Fills once `after` steps land. */
export interface RailMeter {
  label: string;
  /** 0–100. */
  value: number;
  note: string;
  after: number;
  tone?: "good" | "risk";
}

export interface ScenarioRail {
  label: string;
  /** Right-hand count in the rail header, e.g. "7 of 8". Derived below. */
  fields: RailField[];
  meter: RailMeter;
}

export interface HeroScenario {
  id: string;
  tabLabel: string;
  panelLabel: string;
  /** The deal this scenario is about, shown in the stage header. */
  subject: {
    company: string;
    dealValue: number;
    stage: string;
    /** Named owner, so the header reads as somebody's record rather than a demo. */
    owner?: string;
    /** Right-hand figure when there is no single deal value to show. */
    amountLabel?: string;
    /**
     * What the figure above it is, when "deal value" is not specific enough.
     *
     * Unset on every panel today: Northwind's CA$9,500 is the CRM's amount
     * on the deal and nothing else, so "deal value" is exactly what it is.
     * Kept because the moment a figure is a term, a run-rate or a first
     * year, saying so is the difference between a number and a claim.
     */
    valueLabel?: string;
  };
  steps: DemoStep[];
  /** The structured record the steps are writing into. */
  rail: ScenarioRail;
  /** The closing line, shown once every step has landed. */
  closing: string;
}

/** "5 of 8 fields" for the rail header — counted, never typed. */
export function railProgress(
  rail: ScenarioRail,
  revealed: number
): { resolved: number; total: number; label: string } {
  const total = rail.fields.length;
  const resolved = rail.fields.filter((f) => revealed >= f.after).length;
  return { resolved, total, label: `${resolved} of ${total}` };
}

/**
 * Every scenario holds the panel for the same fixed period.
 *
 * A shared dwell is what makes the tab progress line honest - four bars that
 * each mean six seconds. Scenario steps are tuned to finish inside it with
 * room to read the result, and a test fails the build if any scenario's steps
 * would overrun, which is the failure a fixed dwell would otherwise hide.
 */
export const HERO_STAGE_DURATION_MS = 7200;

/** Minimum quiet time after the last step lands, before the tab advances. */
export const HERO_STAGE_TAIL_MS = 900;

/**
 * WHO — which deal needs you first.
 *
 * The rows are the top of `rankFollowUps(DEMO_PIPELINE)`: the same five
 * deals the interactive demo further down works with, in the order the
 * product itself would put them. Derived rather than typed, so the hero
 * preview and the hands-on version cannot drift apart, and so the ordering
 * on this page is the real one rather than a designer's guess at it.
 */
const WHO_ROWS = rankFollowUps(DEMO_PIPELINE).slice(0, 3);

export const HERO_SCENARIOS: HeroScenario[] = [
  {
    id: "who",
    tabLabel: "Who needs me",
    panelLabel: "Today · deals waiting on you",
    subject: {
      company: "All open deals",
      dealValue: 0,
      stage: "Triage",
      owner: "Your pipeline",
      amountLabel: `${DEMO_PIPELINE.length} open`,
    },
    steps: [
      {
        id: "w1",
        delay: 600,
        action: "analyze",
        status: `Reading ${DEMO_PIPELINE.length} open deals`,
        payload: { label: "Agreed dates, unanswered proposals, silence after a call" },
      },
      ...WHO_ROWS.map((deal, i) => ({
        id: `w${i + 2}`,
        delay: 700,
        action: "signal" as const,
        status: i === 0 ? "Most overdue" : "Also waiting",
        payload: {
          label: `${deal.accountName} — ${deal.headline.toLowerCase()}`,
          detail:
            i === 0
              ? `${deal.contactName} · ${deal.contactRole} — ${deal.because}`
              : `${deal.contactName} · ${deal.contactRole}`,
          // "5 days overdue" where a date was agreed and missed, "11 days
          // waiting" where nothing was promised. Both are counted off the
          // deal; the difference is whether somebody made a commitment, and
          // that is the difference the top row exists to show.
          at:
            deal.rule === "followup_due"
              ? `${deal.daysOverdue} days overdue`
              : `${deal.daysOverdue} days waiting`,
          tone: (i === 0 ? "risk" : "good") as "risk" | "good",
        },
      })),
      {
        id: "w5",
        delay: 700,
        action: "score",
        status: "Ordered by what is overdue",
        payload: {
          metric: "Need you today",
          from: 0,
          to: WHO_ROWS.length,
          verdict: "Biggest deal is not first",
          tone: "good",
        },
      },
    ],
    rail: {
      label: "Ranking run",
      fields: [
        { key: "open_deals", value: `${DEMO_PIPELINE.length}`, after: 0 },
        { key: "method", value: "overdue first", after: 1 },
        ...WHO_ROWS.map((deal, i) => ({
          key: `rank_${i + 1}`,
          value: deal.accountName,
          after: i + 2,
          tone: (i === 0 ? "good" : undefined) as "good" | undefined,
        })),
        { key: "overdue_by", value: `${WHO_ROWS[0].daysOverdue} days`, after: 2, tone: "risk" as const },
        { key: "tiebreak", value: "deal size, last", after: 5 },
      ],
      meter: {
        label: "Needing a follow-up",
        value: Math.round((WHO_ROWS.length / DEMO_PIPELINE.length) * 100),
        note: `${WHO_ROWS.length} of ${DEMO_PIPELINE.length} open deals`,
        after: 5,
        tone: "good",
      },
    },
    closing: "Ordered by what you owe them — not by which deal is biggest",
  },
  {
    id: "why",
    tabLabel: "Why now",
    panelLabel: "The records behind Northwind Studio",
    subject: {
      company: NORTHWIND.accountName,
      dealValue: NORTHWIND_VALUE,
      stage: NORTHWIND.stage,
      owner: DEMO_OWNER,
    },
    // Every row is a record from NORTHWIND_RECORDS, mapped rather than
    // written, so the panel cannot state a reason the evidence list does not
    // hold. What went before this was six signals — proposal opens timed to
    // the minute, a pricing-page revisit, a 45-minute call read off a
    // calendar — and Selryn can produce none of them. `DealFacts` is the
    // whole of what a rule may look at: subjects, directions, timestamps and
    // CRM fields. There is no open tracking, no site analytics, and the
    // calendar connector is `built: false` in the catalog further down this
    // same file.
    steps: [
      ...NORTHWIND_RECORDS.map((record, i) => ({
        id: `s${i + 1}`,
        delay: i === 0 ? 560 : 680,
        action: "signal" as const,
        status:
          record.basis === "observed"
            ? "Reading the records on this deal"
            : "Reasoning from them",
        payload: {
          label: record.label,
          // The basis, in the product's own two words. The distinction
          // between a field that was read and a conclusion drawn from
          // several is the most differentiated thing here and the easiest to
          // lose by writing both the same way.
          detail: `${record.basis === "observed" ? "Observed" : "Inferred"} · ${record.source}`,
          at: `${record.daysAgo}d ago`,
          tone: (record.basis === "observed" ? "good" : "risk") as "good" | "risk",
        },
      })),
      {
        id: "s5",
        delay: 640,
        action: "analyze",
        status: "Matching against the follow-up rules",
        payload: { label: `An agreed date went past with nothing sent — ${NORTHWIND.rule}` },
      },
      {
        id: "s6",
        delay: 660,
        action: "score",
        status: "Read together, not one at a time",
        payload: {
          metric: "Records on this deal",
          from: 0,
          to: NORTHWIND_RECORDS.length,
          verdict: `${NORTHWIND_RECORDS.filter((r) => r.basis === "observed").length} read off records, 1 reasoned`,
          tone: "good",
        },
      },
    ],
    rail: {
      label: "Deal record",
      // No row repeats the header — account, owner, stage and amount are
      // already a centimetre above. The first two are CRM fields, true
      // before Selryn has done anything, so the rail opens as a record with
      // things in it rather than a loading skeleton.
      fields: [
        { key: "next_step", value: "Send revised timings", after: 0 },
        {
          key: "agreed_date",
          value: `${NORTHWIND.daysOverdue} days ago`,
          after: 0,
          tone: "risk" as const,
        },
        { key: "last_outbound", value: "Scope v2 — for review", after: 1 },
        { key: "their_last_reply", value: "11 days ago", after: 2, tone: "good" as const },
        { key: "sent_since", value: "nothing", after: 4, tone: "risk" as const },
        { key: "rule_fired", value: NORTHWIND.rule, after: 5, tone: "risk" as const },
      ],
      meter: {
        // A share of the records this deal has, not a score out of a
        // hundred. A reader can check it against the rail directly above,
        // which lists them.
        label: "Records read",
        value: 100,
        note: `All ${NORTHWIND_RECORDS.length}, from your email and the CRM`,
        after: 6,
        tone: "good",
      },
    },
    closing:
      "Four records, read together. Three were read off a field or a subject line; the fourth says it was reasoned from them",
  },
  {
    id: "next",
    tabLabel: "What to send",
    panelLabel: "Draft for Northwind Studio · yours to send",
    subject: {
      company: NORTHWIND.accountName,
      dealValue: NORTHWIND_VALUE,
      stage: NORTHWIND.stage,
      owner: DEMO_OWNER,
    },
    steps: [
      {
        id: "a1",
        delay: 550,
        action: "signal",
        status: "Carried over from the records",
        payload: {
          label: `Next step ${NORTHWIND.daysOverdue} days overdue`,
          detail: "Observed · CRM field",
          at: `${NORTHWIND.daysOverdue}d ago`,
          tone: "risk",
        },
      },
      {
        id: "a2",
        delay: 700,
        action: "analyze",
        status: "Drafting from those records",
        payload: { label: "Picking up the thing that was promised, and the date it was promised for" },
      },
      {
        id: "a3",
        delay: 900,
        action: "recommend",
        status: "Draft ready for you to edit",
        payload: {
          headline: NORTHWIND.action,
          why: NORTHWIND.because,
          // The same records the WHY panel showed, in the same words. A
          // citation list written separately is a list that drifts.
          evidence: NORTHWIND_RECORDS.map((r) => r.label),
          // The CRM's own amount on the deal, not an estimate derived from it.
          atStake: NORTHWIND_VALUE,
          // Selryn's draft, exactly as the interactive demo further down
          // sends it to the compose box. One draft, two surfaces.
          draft: NORTHWIND.draft,
        },
      },
      {
        id: "a4",
        delay: 900,
        action: "approve",
        status: "Waiting for you",
        payload: {
          label: "Yours to edit, then approve",
          state: "awaiting",
          note: "Nothing is addressed, scheduled or sent until you say so",
        },
      },
      {
        id: "a5",
        delay: 800,
        action: "approve",
        status: "Approved — ready for you to send",
        payload: { label: "Approved, and waiting in your outbox", state: "approved" },
      },
    ],
    rail: {
      label: "Why this draft",
      fields: [
        { key: "picks_up", value: "the timings you promised", after: 0 },
        { key: "overdue_by", value: `${NORTHWIND.daysOverdue} days`, after: 0, tone: "risk" as const },
        { key: "addressed_to", value: NORTHWIND.contactName, after: 1 },
        {
          key: "cites",
          value: `${NORTHWIND_RECORDS.length} records`,
          after: 3,
          tone: "good" as const,
        },
        { key: "approval", value: "required · you", after: 4, tone: "pending" as const },
        { key: "sent_by_selryn", value: "nothing", after: 5, tone: "good" as const },
      ],
      meter: {
        label: "Ready for review",
        value: 100,
        note: "Drafted and waiting on you — this demo sends no email",
        after: 5,
        tone: "good",
      },
    },
    closing:
      "One draft, citing the records behind it. You edit and send it — the deal is still open, and nothing here is counted as revenue",
  },
];

/**
 * The status line above each panel.
 *
 * Counted from the scenario's own steps rather than typed, so a panel cannot
 * claim to be reading six signals while showing four. The label names the
 * mechanism; the count on the right is the check on it.
 */
export function scenarioStatus(scenario: HeroScenario): {
  label: string;
  count: string;
} {
  const signals = scenario.steps.filter((s) => s.action === "signal").length;

  switch (scenario.id) {
    case "who":
      return {
        // No "Today". The strip used to read LIVE TODAY beside a pulsing
        // green dot, over five invented deals — the two words a visitor is
        // most likely to read as "this is somebody's real pipeline".
        label: "Ordered by what is overdue",
        count: `${scenario.steps.filter((x) => x.action === "signal").length} of ${DEMO_PIPELINE.length} deals`,
      };
    case "why":
      return {
        label: "Opening Northwind Studio · the records behind it",
        count: `${signals} of ${signals} records`,
      };
    default:
      return {
        label: "Draft for your review · evidence attached",
        count: "1 of 1 draft",
      };
  }
}

/** Per-scenario step delays, for the sequence clock. */
export function scenarioDelays(scenario: HeroScenario): number[] {
  return scenario.steps.map((s) => s.delay);
}
