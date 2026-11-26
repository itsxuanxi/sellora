"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { redraft } from "@/app/(app)/intent/actions";

/**
 * Evidence moved on after this draft was written. The person chooses whether
 * to replace it: replacing it unasked could throw away their edits.
 */
export function RedraftNotice({ accountId, draftId }: { accountId: string; draftId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
      <span>New evidence arrived after this draft was written. Redrafting replaces it.</span>
      <Button
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await redraft(accountId, draftId);
            if (!result.ok) {
              toast.error(result.error);
              return;
            }
            toast.success("Redrafted from the latest evidence.");
            router.refresh();
          })
        }
      >
        {pending ? "Redrafting…" : "Redraft"}
      </Button>
    </div>
  );
}
