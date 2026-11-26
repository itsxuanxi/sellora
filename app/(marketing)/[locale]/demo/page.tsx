import type { Metadata } from "next";
import { SandboxEntry } from "@/components/marketing/sandbox-entry";
import { getAuthState, getSessionUser } from "@/lib/auth";

export const metadata: Metadata = {
  title: "View Demo",
  description: "Open the Selryn dashboard on sample data. No sign-up, and nothing is sent.",
  // Opening it creates a sample workspace, so it is not a page to index.
  robots: { index: false },
};

export const dynamic = "force-dynamic";

/**
 * The way into the dashboard in sample-data mode.
 *
 * A visitor goes straight through. Someone signed in to their own workspace is
 * asked first, because opening the sample signs them out of it.
 */
export default async function DemoEntryPage() {
  const { signedIn } = await getAuthState();
  const ownWorkspace = signedIn && !(await getSessionUser())?.org.isSample;

  return (
    <section className="flex min-h-[78svh] items-center px-5 pb-20 pt-32 md:px-8">
      <div className="mx-auto max-w-xl text-center">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--mkt-brand-deep)]">
          Sample data · no sign-up · nothing is sent
        </p>
        <h1 className="mt-5 text-balance text-[2.1rem] font-medium leading-[1.1] tracking-tight">
          {ownWorkspace ? "You are signed in to your own workspace." : "Opening the sample dashboard"}
        </h1>
        <p className="mt-5 text-[15.5px] leading-relaxed text-[var(--mkt-muted)]">
          {ownWorkspace
            ? "Opening the sample dashboard signs you out of it. Your data stays as it is."
            : "You get a private workspace of invented companies and signals. It is deleted after seven days."}
        </p>
        <div className="mt-8 flex justify-center">
          <SandboxEntry autoStart={!ownWorkspace} ownWorkspace={ownWorkspace} />
        </div>
      </div>
    </section>
  );
}
