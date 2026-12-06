import Link from "next/link";
import { notFound } from "next/navigation";
import { format, formatDistanceToNow } from "date-fns";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { ConfidenceNote } from "@/components/revenue/score";
import {
  BuyerScoreBadge,
  EvidenceBadge,
  NextActionPill,
  ScoreBreakdown,
  SectionLabel,
  hostOf,
} from "@/components/buyers/primitives";
import {
  BuyerFeedback,
  CandidateReview,
  DraftEditor,
  NewDraftButton,
  ResearchButton,
} from "@/components/buyers/controls";
import { requireSession } from "@/lib/auth";
import { getBuyerDetail } from "@/lib/buyers/queries";
import { anthropicKeyFor, budgetState, parseFitAssessment } from "@/lib/buyers/service";
import { SIGNAL_LABELS, type SignalType } from "@/lib/intent/config";
import { SIMULATION_NOTICE, isSimulated } from "@/lib/sandbox";

export const metadata = { title: "Buyer" };
export const maxDuration = 300;

function parseVerification(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v?.verification) ? v.verification.map(String) : [];
  } catch {
    return [];
  }
}

export default async function BuyerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireSession();
  const detail = await getBuyerDetail(session.orgId, id);
  if (!detail) notFound();
  const { account, signals, snapshots, drafts, runs, feedback } = detail;

  const [key, budget] = await Promise.all([anthropicKeyFor(session.orgId), budgetState(session.orgId)]);
  const disabledReason = session.org.isSample
    ? "The agent does not run in the demo workspace."
    : !key
      ? "Add a Claude API key in Settings first."
      : !budget.decision.ok
        ? budget.decision.message
        : null;

  const latest = snapshots[0] ?? null;
  const fit = parseFitAssessment(account.fitAssessment);
  const active = signals.filter((s) => !s.expired);
  const expired = signals.filter((s) => s.expired);
  const openDrafts = drafts.filter((d) => d.status === "DRAFT");
  const pastDrafts = drafts.filter((d) => d.status !== "DRAFT");
  const hadConversation = account.opportunities.length > 0;
  const simulated = isSimulated({ orgIsSample: session.org.isSample, recordIsSample: account.isSample });
  const evidenceKindFor = (kind: string) => (account.isSample ? "demo" : kind);

  return (
    <>
      <Link href="/buyers" className="mb-4 inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3.5" /> AI Buyer Agent
      </Link>

      <header className="mb-8 flex flex-wrap items-start justify-between gap-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight">{account.name}</h1>
            {account.discoveryStatus === "candidate" && (
              <span className="rounded-full border border-border bg-muted/60 px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                Candidate · found by agent
              </span>
            )}
            {account.discoveryStatus === "dismissed" && (
              <span className="rounded-full border border-border px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.08em] text-muted-foreground">Dismissed</span>
            )}
            {account.isSample && <EvidenceBadge kind="demo" />}
          </div>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {[account.industry, account.companySize && `${account.companySize} employees`, account.region].filter(Boolean).join(" · ") || "No firmographics yet"}
            {account.domain && (
              <>
                {" · "}
                <a href={`https://${account.domain}`} target="_blank" rel="noopener noreferrer nofollow" className="text-primary hover:underline">
                  {account.domain}
                </a>
              </>
            )}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {account.discoveryStatus === "candidate" && <CandidateReview accountId={account.id} />}
            <ResearchButton accountId={account.id} kind={account.researchedAt ? "monitor" : "research"} label={account.researchedAt ? "Check for new signals" : "Research this buyer"} disabledReason={disabledReason} />
            {hadConversation && (
              <ResearchButton accountId={account.id} kind="recover" label="What changed since we spoke?" variant="ghost" disabledReason={disabledReason} />
            )}
          </div>
        </div>
        <div className="text-right">
          <BuyerScoreBadge score={account.buyerScore} size="lg" />
          <div className="mt-1.5">
            <ConfidenceNote confidence={account.buyerScoreConfidence} />
          </div>
        </div>
      </header>

      <div className="grid gap-8 lg:grid-cols-3">
        <div className="space-y-8 lg:col-span-2">
          {/* Next action + why now */}
          <section className="rounded-2xl border border-border/70 bg-card p-5">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-[11px] font-medium uppercase tracking-[0.1em] text-muted-foreground">Next action</span>
              <NextActionPill action={account.nextAction} />
            </div>
            {account.nextActionReason && <p className="mt-2 text-[15px] leading-relaxed">{account.nextActionReason}</p>}
            {account.buyerWhyNow && (
              <>
                <div className="mt-4 text-[11px] font-medium uppercase tracking-[0.1em] text-muted-foreground">Why now</div>
                <ul className="mt-1.5 space-y-1">
                  {account.buyerWhyNow.split("\n").map((line, i) => (
                    <li key={i} className="text-sm text-muted-foreground">• {line}</li>
                  ))}
                </ul>
              </>
            )}
            <div className="mt-5 flex flex-wrap gap-2 border-t border-border/50 pt-4">
              {account.nextAction === "re_engage" || hadConversation ? (
                <NewDraftButton accountId={account.id} purpose="reengagement" label="Draft re-engagement" />
              ) : null}
              <NewDraftButton accountId={account.id} purpose="outreach" label="Draft outreach" />
            </div>
          </section>

          {openDrafts.length > 0 && (
            <section>
              <SectionLabel>Drafts awaiting your approval</SectionLabel>
              <div className="space-y-3">
                {openDrafts.map((d) => (
                  <DraftEditor key={d.id} draft={d} simulatedNotice={simulated ? SIMULATION_NOTICE : null} />
                ))}
              </div>
            </section>
          )}

          {/* Evidence */}
          <section>
            <SectionLabel>Evidence ({active.length} active)</SectionLabel>
            {active.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border/70 bg-muted/20 p-5 text-sm text-muted-foreground">
                No buying signals on record. Research this buyer to look for one.
              </div>
            ) : (
              <div className="space-y-3">
                {active.map((s) => {
                  const verification = parseVerification(s.rawData);
                  return (
                    <article key={s.id} className="rounded-2xl border border-border/70 bg-card p-4">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <EvidenceBadge kind={evidenceKindFor(s.evidenceKind)} />
                        <span className="text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
                          {SIGNAL_LABELS[s.signalType as SignalType] ?? s.signalType}
                        </span>
                        {s.relevance != null && (
                          <span className="ml-auto text-[11px] text-muted-foreground" title={s.relevanceReason ?? undefined}>
                            Relevance to you {s.relevance}/100
                          </span>
                        )}
                      </div>
                      <h3 className="mt-1.5 font-medium">{s.title}</h3>
                      {s.description && <p className="mt-1 text-sm text-muted-foreground">{s.description}</p>}
                      {s.citedText && (
                        <blockquote className="mt-2 border-l-2 border-border pl-3 text-[13px] italic text-muted-foreground">
                          &ldquo;{s.citedText}&rdquo;
                        </blockquote>
                      )}
                      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted-foreground">
                        <span>Happened {format(s.occurredAt, "MMM d, yyyy")}</span>
                        <span>
                          · Recorded {formatDistanceToNow(s.detectedAt, { addSuffix: true })}
                          {s.retrievedAt ? ` · source read ${format(s.retrievedAt, "MMM d, HH:mm")}` : ""}
                        </span>
                        <span>· via {s.source?.name ?? "manual entry"}</span>
                        {s.sourceUrl && (
                          <a href={s.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-primary hover:underline">
                            {hostOf(s.sourceUrl)} <ExternalLink className="size-3" />
                          </a>
                        )}
                      </div>
                      {verification.length > 0 && (
                        <details className="mt-2 text-[12px] text-muted-foreground">
                          <summary className="cursor-pointer select-none">How this was checked</summary>
                          <ul className="mt-1 space-y-0.5 pl-3">
                            {verification.map((v, i) => (
                              <li key={i}>– {v}</li>
                            ))}
                          </ul>
                        </details>
                      )}
                      {s.relevanceReason && <p className="mt-1.5 text-[12px] text-muted-foreground">Why it matters: {s.relevanceReason}</p>}
                    </article>
                  );
                })}
              </div>
            )}
            {expired.length > 0 && (
              <details className="mt-3 text-[13px] text-muted-foreground">
                <summary className="cursor-pointer select-none">{expired.length} older signal{expired.length === 1 ? "" : "s"}, no longer scored</summary>
                <ul className="mt-2 space-y-1 pl-3">
                  {expired.map((s) => (
                    <li key={s.id}>
                      {format(s.occurredAt, "MMM d, yyyy")} — {s.title}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>

          {pastDrafts.length > 0 && (
            <section>
              <SectionLabel>Message history</SectionLabel>
              <ul className="space-y-2">
                {pastDrafts.map((d) => (
                  <li key={d.id} className="rounded-xl border border-border/60 bg-card px-4 py-2.5 text-[13px]">
                    <span className="font-medium">{d.subject}</span>
                    <span className="ml-2 text-muted-foreground">
                      {d.status.toLowerCase()}
                      {d.sentAt && ` ${formatDistanceToNow(d.sentAt, { addSuffix: true })}`}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <aside className="space-y-8">
          <section className="rounded-2xl border border-border/70 bg-card p-5">
            <SectionLabel>Score breakdown</SectionLabel>
            {latest ? (
              <>
                <ScoreBreakdown components={latest.components} />
                <p className="mt-4 text-[11px] text-muted-foreground">
                  Scored {formatDistanceToNow(latest.createdAt, { addSuffix: true })} · model v{latest.version}
                  {latest.profileVersion ? ` · learned weights v${latest.profileVersion}` : " · default weights"}
                </p>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Not scored yet.</p>
            )}
          </section>

          {fit && (
            <section className="rounded-2xl border border-border/70 bg-card p-5">
              <SectionLabel>Agent&rsquo;s fit assessment</SectionLabel>
              <ul className="space-y-1 text-sm">
                {fit.reasons.map((r, i) => (
                  <li key={i} className="text-muted-foreground">+ {r}</li>
                ))}
                {fit.gaps.map((g, i) => (
                  <li key={`g${i}`} className="text-muted-foreground">− {g}</li>
                ))}
              </ul>
              <p className="mt-3 text-[11px] text-muted-foreground">
                {fit.citations > 0
                  ? `${fit.citations} cited source${fit.citations === 1 ? "" : "s"} · adjustment limited to ±15 points`
                  : "No verified citation · adjustment limited to ±7 points"}
              </p>
            </section>
          )}

          <section className="rounded-2xl border border-border/70 bg-card p-5">
            <SectionLabel>Was this a good find?</SectionLabel>
            <BuyerFeedback accountId={account.id} given={feedback.map((f) => f.label)} />
            <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
              Your answers are the only thing Selryn learns from. They feed a scoring proposal you review before it changes anything.
            </p>
          </section>

          {account.prospects.length > 0 && (
            <section>
              <SectionLabel>Contacts</SectionLabel>
              <ul className="space-y-1.5 text-sm">
                {account.prospects.map((p) => (
                  <li key={p.id}>
                    <Link href={`/prospects/${p.id}`} className="font-medium hover:text-primary hover:underline">{p.name}</Link>
                    {p.position && <span className="text-muted-foreground"> · {p.position}</span>}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {snapshots.length > 1 && (
            <section>
              <SectionLabel>Score history</SectionLabel>
              <ul className="space-y-1 text-[13px] text-muted-foreground">
                {snapshots.map((s) => (
                  <li key={s.id} className="flex justify-between gap-3 tabular-nums">
                    <span>{format(s.createdAt, "MMM d, HH:mm")}</span>
                    <span className="font-medium text-foreground">{s.score}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {runs.length > 0 && (
            <section>
              <SectionLabel>Agent runs on this buyer</SectionLabel>
              <ul className="space-y-2 text-[13px]">
                {runs.map((r) => (
                  <li key={r.id} className="text-muted-foreground">
                    <span className="text-foreground">{r.goal}</span> — {r.status.toLowerCase().replace(/_/g, " ")},{" "}
                    {formatDistanceToNow(r.startedAt, { addSuffix: true })}
                    {r.summary && <p className="mt-0.5 text-[12px] leading-relaxed">{r.summary.slice(0, 300)}</p>}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </>
  );
}
