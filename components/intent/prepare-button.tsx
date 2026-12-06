"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { prepareNow } from "@/app/(app)/intent/actions";

/** Runs the same preparation the import and the daily run do, on request. */
export function PrepareButton({ count }: { count: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await prepareNow();
          if (!result.ok) {
            toast.error(result.error);
            return;
          }
          toast.success(
            result.data.drafted > 0
              ? `${result.data.drafted} draft(s) ready for your decision.`
              : "Nothing new to draft. Check that suggest-only mode is off."
          );
          router.refresh();
        })
      }
    >
      {pending ? "Preparing…" : `Prepare ${count} now`}
    </Button>
  );
}
