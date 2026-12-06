import { sampleRun } from "@/components/marketing/home/agent-run";
import { AgentStage } from "@/components/marketing/home/agent-stage";
import type { StageId } from "@/components/marketing/home/run-timeline";
import { AgentLog } from "@/components/marketing/home/agent-log";

/** Server wrappers: the run is computed here, the browser only plays it. */
export function ProductReplay() {
  return <AgentStage run={sampleRun()} />;
}

export function CapabilityReplay({ stage }: { stage: StageId }) {
  return <AgentStage run={sampleRun()} only={stage} />;
}

export function WorkflowReplay() {
  return <AgentLog run={sampleRun()} />;
}

export function ReplayNote({ className = "" }: { className?: string }) {
  return (
    <p className={`text-[12.5px] leading-relaxed text-[var(--mkt-muted)] ${className}`}>
      A replay on invented companies, paced so you can follow it. Scores, labels and the
      template draft come from Selryn&rsquo;s own rules. In your workspace this runs on the
      data you bring, after each signal import and once a day. It is not a live feed.
    </p>
  );
}
