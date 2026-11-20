import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { IntentPreview } from "@/components/marketing/home/intent-preview";

/**
 * Screen 1 — the claim, and the evidence for it.
 *
 * Left: one sentence of positioning and the two ways in. Right: the actual
 * Buyer Intent screen, running on labelled sample data. The product surface
 * takes the larger column and, from `lg` up, runs past the right edge of the
 * viewport: a surface wider than the window reads as a screenshot of
 * something larger, and the same panel boxed inside a container reads as an
 * illustration. The copy column still lines up with the nav and the footer.
 *
 * min-w-0 on both grid columns is load-bearing: grid items default to
 * min-width:auto, so wide content would otherwise stretch the grid past the
 * viewport on small screens.
 */
export function Hero({ startHref }: { startHref: string }) {
  return (
    <section
      id="product"
      className="relative isolate overflow-hidden border-b border-[var(--mkt-line)] pb-20 pt-28 md:pb-24 md:pt-32 lg:flex lg:min-h-[calc(100svh-6.5rem)] lg:items-center lg:py-24"
    >
      <div
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[620px] bg-[radial-gradient(ellipse_60%_100%_at_78%_0%,rgba(103,87,229,0.07),transparent_70%)]"
        aria-hidden
      />

      <div className="relative mx-auto grid w-full max-w-[1320px] items-center gap-14 px-5 md:px-8 lg:mx-0 lg:max-w-none lg:grid-cols-[minmax(0,40fr)_minmax(0,60fr)] lg:gap-14 lg:pl-[max(2rem,calc((100vw-1320px)/2))] lg:pr-0 xl:gap-16">
        <div className="min-w-0 max-w-[540px]">
          <p className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-[var(--mkt-brand-deep)]">
            AI sales prioritization · for agencies and consultancies
          </p>

          <h1 className="mt-4 text-balance text-[2.6rem] font-medium leading-[1.03] tracking-[-0.03em] text-[var(--mkt-ink)] sm:text-[3.4rem] lg:text-[3.7rem] xl:text-[4.1rem]">
            Know who to contact first.
          </h1>

          <p className="mt-7 max-w-[30rem] text-pretty text-[17px] leading-[1.6] text-[var(--mkt-muted)]">
            For founders and small teams who sell proposals. Selryn ranks the
            clients and prospects you already have, shows the dated, sourced
            reason each one is worth your time now, and drafts the first line
            to say.
          </p>

          <p className="mt-4 text-[15px] font-medium text-[var(--mkt-ink)]">
            Who to contact. Why now. What to say first.
          </p>

          <div className="mt-9 flex flex-wrap items-center gap-3">
            <Link
              href={startHref}
              className="group inline-flex h-[52px] items-center gap-2 rounded-full bg-[var(--mkt-ink)] px-7 text-[15px] font-medium text-[var(--mkt-page)] transition-colors hover:bg-[var(--mkt-brand-deep)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mkt-brand)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--mkt-page)] active:bg-black"
            >
              Explore Selryn
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
            <Link
              href="/demo"
              className="inline-flex h-[52px] items-center rounded-full border border-[var(--mkt-line)] bg-[var(--mkt-surface)] px-7 text-[15px] font-medium text-[var(--mkt-ink)] transition-colors hover:border-[var(--mkt-brand)] hover:text-[var(--mkt-brand-deep)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mkt-brand)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--mkt-page)] active:bg-[var(--mkt-surface-2)]"
            >
              View Demo
            </Link>
          </div>
          <p className="mt-3 text-[13px] text-[var(--mkt-muted)]">
            The demo runs on sample data. No sign-up, and nothing is sent to anyone.
          </p>

          <ul className="mt-10 flex flex-col items-start gap-y-2 border-t border-[var(--mkt-line)] pt-6 font-mono text-[10px] uppercase tracking-[0.13em] text-[var(--mkt-muted)] sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3">
            {[
              "Every score shows its proof",
              "Facts and estimates, kept apart",
              "You approve everything",
            ].map((claim, i) => (
              <li key={claim} className="flex items-center gap-3">
                {i > 0 && (
                  <span className="hidden text-[var(--mkt-line)] sm:inline" aria-hidden>
                    ·
                  </span>
                )}
                {claim}
              </li>
            ))}
          </ul>
        </div>

        <div className="relative min-w-0">
          <IntentPreview />
        </div>
      </div>
    </section>
  );
}
