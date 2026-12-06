import type { Metadata } from "next";
import { HowItWorks } from "@/components/marketing/home/how-it-works";

export const metadata: Metadata = {
  title: "How It Works",
  description:
    "Eight steps from your prospect data to a recommendation that waits for your approval.",
};

export const revalidate = 86400;

export default function HowItWorksPage() {
  return <HowItWorks />;
}
