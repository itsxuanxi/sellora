import { AlertCircle, Check } from "lucide-react";
import type { BuyerView } from "@/lib/intent/buyers";
import { STAGE_LABEL } from "@/lib/intent/brief";
import { ContactFix } from "@/components/intent/contact-fix";

/** What Selryn checked before asking for a decision, and what is still open. */
export function BriefChecks({ buyer }: { buyer: BuyerView }) {
  const open = buyer.checks.filter((c) => !c.passed);
  const blocked = buyer.band !== "low" && open.some((c) => c.blocking);
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        <span className="font-medium text-foreground">{STAGE_LABEL[buyer.stage]}</span>
        {" · "}
        {buyer.checks.length - open.length} of {buyer.checks.length} checks passed
      </p>
      <ul className="grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
        {buyer.checks.map((c) => (
          <li key={c.key} className="flex items-start gap-2 text-xs">
            {c.passed ? (
              <Check className="mt-0.5 size-3.5 shrink-0 text-emerald-600" aria-label="Passed" />
            ) : (
              <AlertCircle className="mt-0.5 size-3.5 shrink-0 text-amber-600" aria-label="Open" />
            )}
            <span>
              <span className="font-medium">{c.label}.</span>{" "}
              <span className="text-muted-foreground">{c.detail}</span>
            </span>
          </li>
        ))}
      </ul>
      {blocked && <ContactFix accountId={buyer.id} contact={buyer.next.contact} />}
    </div>
  );
}
