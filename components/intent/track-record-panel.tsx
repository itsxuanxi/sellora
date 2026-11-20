import { trackRecordSentence, type TrackRecord } from "@/lib/intent/track-record";

/**
 * "Does the ranking agree with you?"
 *
 * A score cannot read a buyer's mind, so the panel does not ask to be
 * believed: it counts how often the buyers Selryn put in High were the ones
 * you then judged relevant. Until there are enough judgments it says only what
 * is needed to start, and it never turns the counts into a percentage.
 */
export function TrackRecordPanel({ record }: { record: TrackRecord }) {
  const sentence = trackRecordSentence(record);

  return (
    <section
      aria-label="Does the ranking agree with you"
      className="mb-5 rounded-2xl border border-border/70 bg-card px-5 py-4"
    >
      <h2 className="text-sm font-medium">Does the ranking agree with you?</h2>

      {sentence ? (
        <>
          <p className="mt-1.5 text-sm">{sentence}</p>
          {record.comparable && (
            <dl className="mt-3 grid max-w-md grid-cols-2 gap-x-6 gap-y-1 text-xs text-muted-foreground">
              <dt>High intent</dt>
              <dd className="tabular-nums text-foreground">
                {record.high.positive} of {record.high.judged} relevant
              </dd>
              <dt>Ranked below High</dt>
              <dd className="tabular-nums text-foreground">
                {record.below.positive} of {record.below.judged} relevant
              </dd>
            </dl>
          )}
          <p className="mt-3 text-xs text-muted-foreground">
            Counted from your own judgments, using each buyer&apos;s band at the time you
            judged it. It is a check on the ranking, not a prediction.
          </p>
        </>
      ) : (
        <p className="mt-1.5 text-sm text-muted-foreground">
          Mark buyers <span className="text-foreground">Relevant</span> or{" "}
          <span className="text-foreground">Not relevant</span> as you work through them.
          {record.total > 0
            ? ` ${record.total} so far; ${record.needed} more and this shows whether the ranking agrees with you.`
            : " After six, this shows whether the ranking agrees with you."}
        </p>
      )}
    </section>
  );
}
