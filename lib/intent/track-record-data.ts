import "server-only";
import { db } from "@/lib/db";
import { buildTrackRecord, type TrackRecord } from "@/lib/intent/track-record";

/**
 * Reads one organization's relevance judgments and the scores those buyers
 * had, then lets the pure module do the counting.
 *
 * Sample (demo) companies are left out on purpose: a track record built on
 * invented buyers would show a number nobody earned.
 */
export async function getTrackRecord(orgId: string): Promise<TrackRecord> {
  const feedback = await db.userFeedback.findMany({
    where: { orgId, account: { isSample: false } },
    select: { accountId: true, label: true, createdAt: true },
  });
  if (feedback.length === 0) return buildTrackRecord([], []);

  const accountIds = [...new Set(feedback.map((f) => f.accountId))];
  const snapshots = await db.intentScoreSnapshot.findMany({
    where: { orgId, accountId: { in: accountIds } },
    select: { accountId: true, score: true, createdAt: true },
  });

  return buildTrackRecord(feedback, snapshots);
}
