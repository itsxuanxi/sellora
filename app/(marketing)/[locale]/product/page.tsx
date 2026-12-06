import type { Metadata } from "next";
import { Capabilities } from "@/components/marketing/home/capabilities";

export const metadata: Metadata = {
  title: "Product",
  description:
    "AI buyer prioritization, buyer intent intelligence and sales recommendations: who to contact, why now, and what to do next.",
};

export const revalidate = 86400;

export default function ProductPage() {
  return <Capabilities />;
}
