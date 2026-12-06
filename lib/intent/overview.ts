import type { BuyerView } from "@/lib/intent/buyers";

export interface ReplayStep {
  label: string;
  result: string;
}

/**
 * The eight workflow steps, each with what this workspace's own ranking holds.
 * Every number is counted from the buyers on screen.
 */
export function overviewSteps(buyers: BuyerView[]): ReplayStep[] {
  const evidence = buyers.flatMap((b) => b.evidence);
  const facts = evidence.filter((e) => e.basis === "observed").length;
  const first = buyers[0];
  const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const drafted = buyers.filter((b) => b.stage === "ready").length;

  return [
    { label: "Connecting prospect data...", result: `${count(buyers.length, "company", "companies")} in this workspace.` },
    {
      label: "Analyzing buyer profiles...",
      result: `Readiness evidence for ${buyers.filter((b) => b.readiness.supported).length} of ${buyers.length}.`,
    },
    { label: "Detecting buyer intent signals...", result: `${count(evidence.length, "dated signal")} on record.` },
    {
      label: "Verifying supporting evidence...",
      result: `${count(facts, "fact")} and ${count(evidence.length - facts, "estimate")}, kept apart.`,
    },
    {
      label: "Calculating intent and confidence scores...",
      result: `${count(buyers.filter((b) => b.band === "high").length, "high-intent buyer")}, ${buyers.filter((b) => b.band === "medium").length} medium.`,
    },
    {
      label: "Ranking high-priority buyers...",
      result: buyers.slice(0, 3).map((b) => `#${b.rank} ${b.name}`).join("  "),
    },
    { label: "Explaining why now...", result: first?.whyNow[0] ? `${first.name}: ${first.whyNow[0]}` : "No qualifying signals yet." },
    {
      label: "Generating personalized recommendations...",
      result: `${count(drafted, "draft")} waiting for your approval.`,
    },
  ];
}
