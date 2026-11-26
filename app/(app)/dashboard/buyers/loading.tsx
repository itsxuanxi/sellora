import { Skeleton } from "@/components/ui/skeleton";

/** Mirrors Buyer Intent: header, filters, ranked list beside a profile. */
export default function BuyerIntentLoading() {
  return (
    <div>
      <div className="mb-8 min-w-0 space-y-2">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-full max-w-xl" />
      </div>
      <Skeleton className="mb-5 h-8 w-72 rounded-full" />
      <div className="grid gap-6 lg:grid-cols-[5fr_7fr]">
        <Skeleton className="h-[30rem] rounded-2xl" />
        <Skeleton className="h-[30rem] rounded-2xl" />
      </div>
    </div>
  );
}
