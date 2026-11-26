import type { StageId } from "@/components/marketing/home/run-timeline";

/** The three capabilities, and nothing else. */
export const CAPABILITIES: {
  id: string;
  stage: StageId;
  name: string;
  question: string;
  points: string[];
}[] = [
  {
    id: "prioritization",
    stage: "who",
    name: "AI Buyer Prioritization",
    question: "Who to contact.",
    points: [
      "Identify high-intent buyers",
      "Analyze the prospects and clients you already have",
      "Rank buyers by sales priority",
    ],
  },
  {
    id: "intelligence",
    stage: "why",
    name: "Buyer Intent Intelligence",
    question: "Why now.",
    points: [
      "Detect the buying signals in your data",
      "See each piece of evidence with its source and date",
      "Read why this buyer is worth contacting now",
      "Facts and estimates are always labelled apart",
    ],
  },
  {
    id: "recommendations",
    stage: "what",
    name: "AI Sales Recommendations",
    question: "What to do next.",
    points: [
      "Get a recommended next action",
      "Start from a personalized opening message",
      "See the reasoning behind each recommendation",
    ],
  },
];
