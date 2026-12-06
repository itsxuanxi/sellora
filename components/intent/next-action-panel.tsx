import type { BuyerView } from "@/lib/intent/buyers";
import { DraftActions } from "@/components/intent/draft-actions";
import { RedraftNotice } from "@/components/intent/redraft-notice";
import { BriefChecks } from "@/components/intent/brief-checks";
import { FeedbackButtons } from "@/components/intent/feedback-buttons";

/**
 * Who, why, when, and the draft — with the decision left to the person.
 * Used on the buyer profile and on the Next Actions page so the two can never
 * disagree about the recommendation.
 */
export function NextActionPanel({ buyer }: { buyer: BuyerView }) {
  const { next } = buyer;
  const contact = next.contact;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <p className="text-xs text-muted-foreground">Contact</p>
          <p className="text-sm font-medium">
            {contact
              ? `${contact.name}${contact.position ? `, ${contact.position}` : ""}`
              : "None linked yet"}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">{next.contactReason}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Timing</p>
          <p className="text-sm font-medium">{next.timing.label}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{next.timing.detail}</p>
        </div>
      </div>

      <p className="text-sm">{next.action}</p>

      <BriefChecks buyer={buyer} />

      {buyer.draftOutdated && buyer.draft && (
        <RedraftNotice accountId={buyer.id} draftId={buyer.draft.id} />
      )}

      {buyer.draft?.status === "DRAFT" && !buyer.draft.insufficientEvidence && (
        <div className="rounded-xl border border-border/70 bg-muted/40 p-4">
          <p className="text-xs text-muted-foreground">Personalized opening message · prepared draft</p>
          <p className="mt-1 text-sm font-medium">{buyer.draft.subject}</p>
          <p className="mt-2 whitespace-pre-line text-sm text-muted-foreground">
            {buyer.draft.body}
          </p>
        </div>
      )}

      <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
        {next.followUps.map((f) => (
          <li key={f}>{f}</li>
        ))}
      </ul>

      <div
        data-tour="action-console"
        className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-4"
      >
        <FeedbackButtons
          accountId={buyer.id}
          draftId={buyer.draft?.id}
          current={buyer.judgment}
          isSample={buyer.isSample}
        />
        <div className="flex flex-col items-end gap-1">
          {buyer.band !== "low" && contact ? (
            <DraftActions accountId={buyer.id} campaignId={buyer.campaignId} draft={buyer.draft} />
          ) : (
            <p className="text-xs text-muted-foreground">
              {contact ? "Drafting is off for low-intent buyers." : "Link a contact to draft outreach."}
            </p>
          )}
          <p className="text-[11px] text-muted-foreground">
            {buyer.isSample
              ? "Sample data — nothing is ever sent."
              : "Nothing is sent until you approve it."}
          </p>
        </div>
      </div>
    </div>
  );
}
