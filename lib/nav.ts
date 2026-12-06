/**
 * The product's destinations, as data.
 *
 * Kept free of React so it can be asserted directly — the navigation is a
 * claim about what the product is for, and that claim is worth a test rather
 * than only a code review. `components/app/sidebar-nav.tsx` renders it and
 * owns the icons.
 *
 * One workspace, five sections. Four are the dashboard, in the order a seller
 * works: where to start, who, on what evidence, and what to do. Settings holds
 * the configuration. Discovery (adding data) and Integrations (sources) are
 * reached from the section each one feeds.
 */

export interface NavDestination {
  name: string;
  href: string;
  /** One line: the question this destination answers. */
  answers: string;
}

/** The dashboard's sections. */
export const NAV_DESTINATIONS: NavDestination[] = [
  { name: "Overview", href: "/dashboard", answers: "Who should I contact first today?" },
  { name: "Buyers", href: "/dashboard/buyers", answers: "How do my buyers rank, and why?" },
  { name: "Intent Signals", href: "/dashboard/signals", answers: "What happened, when, and who says so?" },
  { name: "Recommendations", href: "/dashboard/recommendations", answers: "What should I do next, and what should I say?" },
];

/** Configuration, below a divider. */
export const NAV_SUPPORTING: NavDestination[] = [
  { name: "AI Agent", href: "/buyers", answers: "Which new buyers did the agent find, with what evidence, at what cost?" },
  { name: "Settings", href: "/settings", answers: "How is this workspace configured?" },
];

/** Everything in the rail, in order. */
export const ALL_NAV_DESTINATIONS: NavDestination[] = [
  ...NAV_DESTINATIONS,
  ...NAV_SUPPORTING,
];

/**
 * Routes that now forward somewhere else.
 *
 * Kept as redirects rather than removed: these were nav destinations for
 * months, so they are in bookmarks and Slack threads. A 404 would be a worse
 * answer than the page that absorbed them.
 */
export const REDIRECTED_NAV_HREFS: Record<string, string> = {
  "/next-actions": "/dashboard/recommendations",
  "/actions": "/outcomes",
  "/impact": "/outcomes",
  "/analytics": "/outcomes",
};

/**
 * Sections with no nav slot of their own, reached from the screen they belong
 * to. The deal follow-up screens live here: they still work, and they are
 * linked from Settings, but they are not what Selryn leads with.
 */
export const RETIRED_NAV_HREFS = [
  "/discovery",
  "/integrations",
  "/today",
  "/opportunities",
  "/outcomes",
  "/recovery",
  "/recover",
  "/campaigns",
  "/insights",
  "/accounts",
  "/prospects",
  "/signals",
  "/intent",
  "/icp",
  "/agent",
];
