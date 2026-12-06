import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildTrackRecord,
  trackRecordSentence,
  currentJudgment,
  MIN_JUDGMENTS,
  type Judgment,
  type SnapshotPoint,
} from "@/lib/intent/track-record";

const d = (day: number) => new Date(Date.UTC(2026, 10, day));
const snap = (accountId: string, score: number, day: number): SnapshotPoint => ({
  accountId,
  score,
  createdAt: d(day),
});
const judge = (accountId: string, label: string, day: number): Judgment => ({
  accountId,
  label,
  createdAt: d(day),
});

test("a judgment is compared with the score the buyer had at that moment", () => {
  // Scored 80 on the 1st, dropped to 20 on the 10th. Judged on the 5th: that is a High buyer.
  const r = buildTrackRecord(
    [judge("a", "relevant", 5)],
    [snap("a", 80, 1), snap("a", 20, 10)]
  );
  assert.equal(r.byBand.high.judged, 1);
  assert.equal(r.byBand.low.judged, 0);
});

test("a judgment with no earlier score is set aside, not guessed", () => {
  const r = buildTrackRecord([judge("a", "relevant", 1)], [snap("a", 90, 5)]);
  assert.equal(r.total, 0);
  assert.equal(r.unscored, 1);
});

test("a buyer counts once, by their latest call", () => {
  const r = buildTrackRecord(
    [judge("a", "relevant", 2), judge("a", "meeting_booked", 3), judge("a", "won", 4)],
    [snap("a", 85, 1)]
  );
  assert.equal(r.total, 1);
  assert.equal(r.high.positive, 1);

  const changed = buildTrackRecord(
    [judge("a", "relevant", 2), judge("a", "not_relevant", 6)],
    [snap("a", 85, 1)]
  );
  assert.equal(changed.high.judged, 1);
  assert.equal(changed.high.positive, 0, "changing your mind replaces the earlier call");
});

test("labels that are not a relevance call are ignored", () => {
  const r = buildTrackRecord([judge("a", "something_else", 2)], [snap("a", 85, 1)]);
  assert.equal(r.total, 0);
});

test("a buyer's current call follows their latest label", () => {
  assert.equal(currentJudgment(null), null);
  assert.equal(currentJudgment("relevant"), "relevant");
  assert.equal(currentJudgment("not_relevant"), "not_relevant");
  assert.equal(currentJudgment("won"), "relevant", "a stage implies relevant");
  assert.equal(currentJudgment("something_else"), null);
});

test("below High pools medium and low", () => {
  const r = buildTrackRecord(
    [judge("m", "relevant", 3), judge("l", "not_relevant", 3)],
    [snap("m", 50, 1), snap("l", 10, 1)]
  );
  assert.equal(r.below.judged, 2);
  assert.equal(r.below.positive, 1);
  assert.equal(r.high.judged, 0);
});

test("it says nothing until there are enough judgments", () => {
  const ids = Array.from({ length: MIN_JUDGMENTS - 1 }, (_, i) => `b${i}`);
  const r = buildTrackRecord(
    ids.map((id) => judge(id, "relevant", 3)),
    ids.map((id) => snap(id, 80, 1))
  );
  assert.equal(r.enough, false);
  assert.equal(r.needed, 1);
  assert.equal(trackRecordSentence(r), null);
});

test("it only compares groups when each has enough judgments", () => {
  // Six judged, all High: enough to report, not enough to compare against nothing.
  const ids = Array.from({ length: MIN_JUDGMENTS }, (_, i) => `b${i}`);
  const r = buildTrackRecord(
    ids.map((id) => judge(id, "relevant", 3)),
    ids.map((id) => snap(id, 80, 1))
  );
  assert.equal(r.enough, true);
  assert.equal(r.comparable, false);
  const s = trackRecordSentence(r)!;
  assert.match(s, /6 buyers/);
  assert.doesNotMatch(s, /against/);
});

test("the comparison sentence reports counts, never an accuracy or a prediction", () => {
  const highs = ["h1", "h2", "h3", "h4"];
  const lows = ["l1", "l2", "l3"];
  const r = buildTrackRecord(
    [
      ...highs.map((id, i) => judge(id, i < 3 ? "relevant" : "not_relevant", 3)),
      ...lows.map((id) => judge(id, "not_relevant", 3)),
    ],
    [...highs.map((id) => snap(id, 80, 1)), ...lows.map((id) => snap(id, 15, 1))]
  );
  assert.equal(r.comparable, true);
  const s = trackRecordSentence(r)!;
  assert.match(s, /3 of 4 High-intent/);
  assert.match(s, /0 of 3 ranked below High/);
  for (const banned of ["accuracy", "accurate", "predict", "probability", "%"]) {
    assert.ok(!s.toLowerCase().includes(banned), `sentence says "${banned}"`);
  }
});
