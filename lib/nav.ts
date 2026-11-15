/**
 * The product's destinations, as data.
 *
 * Kept free of React so it can be asserted directly — the navigation is a
 * claim about what the product is for, and that claim is worth a test rather
 * than only a code review. `components/app/sidebar-nav.tsx` renders it and
 * owns the icons.
 *
 * Three primary entries, one per question a B2B seller asks:
 *
 *   Buyer Intent  who is showing real buying signals, and why   (the centre)
 *   Discovery     who are the right potential buyers
 *   Next Actions  what should I do about it
 *
 * And two supporting ones, which are infrastructure rather than capabilities:
 *
 *   Integrations  where the data comes from
 *   Settings      how this workspace is configured
 *
 * Buyer Intent is first and is the entry point; the other two exist to feed
 * it and to act on it.
 *
 * Nothing was deleted. The deal-follow-up screens the product used to lead
 * with (Today, Deals, Outcomes) still resolve — see `RETIRED_NAV_HREFS` — so a
 * bookmark or a Slack link from last week still lands somewhere useful.
 */

export interface NavDestination {
  name: string;
  href: string;
  /** One line: the question this destination answers. */
  answers: string;
}

/** The three questions. */
export const NAV_DESTINATIONS: NavDestination[] = [
  { name: "Buyer Intent", href: "/dashboard", answers: "Who is showing real buying signals, and why?" },
  { name: "Discovery", href: "/discovery", answers: "Who are the right potential buyers?" },
  { name: "Next Actions", href: "/next-actions", answers: "Who should I contact next, and what should I say?" },
];

/** Infrastructure. Present in the rail, below a divider, not a capability. */
export const NAV_SUPPORTING: NavDestination[] = [
  { name: "Integrations", href: "/integrations", answers: "Where does this data come from?" },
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
