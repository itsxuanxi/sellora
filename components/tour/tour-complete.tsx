"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ArrowRight, RotateCcw, X } from "lucide-react";

/**
 * The closing screen.
 *
 * It recaps what the visitor saw and states what they did not — the sandbox
 * sent nothing and recorded no real intent — rather than reporting a result.
 */
export function TourComplete({
  onRestart,
  onClose,
}: {
  onRestart: () => void;
  onClose: () => void;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-[70] overflow-y-auto bg-foreground/50 p-4 backdrop-blur-sm">
      <div className="mx-auto my-[6vh] w-full max-w-2xl rounded-3xl border border-border/70 bg-card p-8 shadow-2xl sm:p-10">
        <div className="flex items-start justify-between gap-4">
          <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">
            Demo complete
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-full p-1 text-muted-foreground transition-colors hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>

        <h2 className="mt-4 text-balance text-3xl font-semibold leading-[1.1] tracking-tight sm:text-4xl">
          Know who to contact. Understand why. Act at the right time.
        </h2>

        <ul className="mt-6 space-y-3 text-[15px] leading-relaxed text-muted-foreground">
          <li>
            <span className="font-medium text-foreground">Ranked by evidence.</span> Every score
            traced to dated signals, each labelled observed or inferred.
          </li>
          <li>
            <span className="font-medium text-foreground">Nothing invented.</span> No contact,
            budget or timeline appears unless a record supports it.
          </li>
          <li>
            <span className="font-medium text-foreground">You decide.</span> Drafts are written for
            you to approve; nothing is sent on its own.
          </li>
        </ul>

        <p className="mt-6 text-[13px] text-muted-foreground">
          Everything in this sandbox is sample data. None of it is live buyer intent, and no
          email was sent.
        </p>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Link
            href="/sign-up"
            className="inline-flex h-12 items-center gap-2 rounded-full bg-foreground px-6 text-[15px] font-medium text-background transition-opacity hover:opacity-90"
          >
            Create a real workspace
            <ArrowRight className="size-4" />
          </Link>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-12 items-center rounded-full border border-border/70 px-6 text-[15px] font-medium transition-colors hover:border-primary hover:text-primary"
          >
            Explore the sandbox
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="inline-flex h-12 items-center gap-1.5 px-2 text-[15px] font-medium text-muted-foreground underline decoration-border underline-offset-4 transition-colors hover:text-foreground"
          >
            <RotateCcw className="size-3.5" />
            Restart the demo
          </button>
          <Link
            href="/request-demo"
            className="inline-flex h-12 items-center px-2 text-[15px] font-medium text-muted-foreground underline decoration-border underline-offset-4 transition-colors hover:text-foreground"
          >
            Book a demo
          </Link>
        </div>
      </div>
    </div>,
    document.body
  );
}
