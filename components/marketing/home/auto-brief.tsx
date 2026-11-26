import { sampleBrief } from "@/components/marketing/home/brief-sample";
import { BriefPlayer } from "@/components/marketing/home/brief-player";

export function AutoBrief() {
  return <BriefPlayer brief={sampleBrief()} />;
}
