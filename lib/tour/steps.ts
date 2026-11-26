/**
 * The guided story, as data.
 *
 * One buyer — Tessellate Robotics — from "a company nobody has contacted" to
 * an approved draft, told through the real application. Every step points at
 * a real control by its `data-tour` attribute; the components carry the
 * attribute and know nothing else about the tour.
 *
 * Every step stays on /dashboard/buyers: choosing a buyer changes `?buyer=`, not the
 * route, so the whole story is one screen the visitor can look at as a whole.
 *
 * The copy deliberately does not quote scores or percentages. Those are
 * computed by the scoring engine from the seeded evidence, and a tour that
 * hardcoded them would drift the first time a weight changed and then
 * confidently contradict the screen it is pointing at. It names what to look
 * at; the product supplies the numbers.
 */

/** The company the story follows; its row carries the first anchor. */
export const TOUR_ACCOUNT = "Tessellate Robotics";

/** `data-tour` value the row for TOUR_ACCOUNT carries. */
export const TOUR_CARD_ANCHOR = "tour-deal";

export interface TourStep {
  id: string;
  /** Route prefix this step lives on. */
  route: string;
  /** `data-tour` value of the element to highlight. */
  target: string;
  /** DISCOVER | PRIORITISE | ACT | LEARN — the phase this step belongs to. */
  phase: "Discover" | "Prioritise" | "Act" | "Learn";
  title: string;
  body: string;
  /** What the visitor is asked to do. */
  instruction: string;
  /**
   * "click" means the highlighted control must really be used — there is no
   * Continue button. "read" advances on Continue.
   */
  advance: "click" | "read";
  placement?: "top" | "bottom";
}

export const TOUR_STEPS: TourStep[] = [
  {
    id: "find",
    route: "/dashboard/buyers",
    target: TOUR_CARD_ANCHOR,
    phase: "Discover",
    title: "Companies, ranked by evidence",
    body: `Every row shows an intent band, how well the company fits your ideal customer and how sure Selryn is. The order is a sort over what is printed on the rows — no hidden weighting, and deal size plays no part. We will follow ${TOUR_ACCOUNT}: new funding and a hiring push, and nobody has contacted them yet.`,
    instruction: `Open ${TOUR_ACCOUNT}.`,
    advance: "click",
    placement: "bottom",
  },
  {
    id: "evidence",
    route: "/dashboard/buyers",
    target: "signal-timeline",
    phase: "Prioritise",
    title: "Read the proof first",
    body: "Each signal has a date, a source and a label. A fact is a dated record from a named source. An estimate is something Selryn worked out, or that has no named source. Everything here is sample data, and says so.",
    instruction: "Look at the signals, then continue.",
    advance: "read",
    placement: "top",
  },
  {
    id: "score",
    route: "/dashboard/buyers",
    target: "score-summary",
    phase: "Prioritise",
    title: "A score you can take apart",
    body: "The number is the sum of dated signals, each weighted and faded as it ages — the breakdown below the evidence shows every line. It ranks where to look first. It is not a probability of purchase.",
    instruction: "Read how the score is built, then continue.",
    advance: "read",
    placement: "bottom",
  },
  {
    id: "next",
    route: "/dashboard/buyers",
    target: "next-action",
    phase: "Prioritise",
    title: "Who, why, and when",
    body: "The suggested contact comes from the buyer titles you listed, never a guess; if no contact is on record, Selryn says so rather than inventing one. Timing follows how fresh the evidence is, and low-intent companies are told to wait.",
    instruction: "Read the recommendation, then continue.",
    advance: "read",
    placement: "top",
  },
  {
    id: "draft",
    route: "/dashboard/buyers",
    target: "prepared-draft",
    phase: "Act",
    title: "The draft is already written",
    body: "Selryn scored the company, checked what was missing and drafted from the signals above before you opened it. It drafts; it does not send.",
    instruction: "Open the preview if you like, then continue.",
    advance: "read",
    placement: "top",
  },
  {
    id: "approve",
    route: "/dashboard/buyers",
    target: "approve-send",
    phase: "Act",
    title: "Review, edit, then approve",
    body: "Nothing leaves without this click, and in this sandbox nothing leaves at all, whatever you press. In a real workspace the approval, your edits and the destination are all recorded.",
    instruction: "Approve it — or preview and edit first.",
    advance: "click",
    placement: "top",
  },
  {
    id: "learn",
    route: "/dashboard/buyers",
    target: "action-console",
    phase: "Learn",
    title: "Tell Selryn what happened",
    body: "Relevant, meeting booked, qualified, won. Selryn records your feedback against the signals that led here. It does not retrain the score from it yet, and says so rather than implying it does.",
    instruction: "That is the loop. Continue to finish.",
    advance: "read",
    placement: "top",
  },
];

export const TOTAL_TOUR_STEPS = TOUR_STEPS.length;

/** Whether a step belongs on the route currently being viewed. */
export function stepMatchesRoute(step: TourStep, pathname: string): boolean {
  return step.route.endsWith("/")
    ? pathname.startsWith(step.route)
    : pathname === step.route;
}

/** The first step that belongs to a route — where a direct visit should land. */
export function firstStepOnRoute(pathname: string): number {
  const i = TOUR_STEPS.findIndex((s) => stepMatchesRoute(s, pathname));
  return i === -1 ? 0 : i;
}
