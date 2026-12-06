-- Buyer Intelligence Agent
-- Apply with `npx prisma db push` (the project's normal path), or run this
-- file against Postgres directly. Additive only: no column is dropped or
-- narrowed, and every new NOT NULL column has a default.

-- AlterTable: Settings
ALTER TABLE "Settings" ADD COLUMN "anthropicApiKey" TEXT,
ADD COLUMN "aiMonthlyBudgetCents" INTEGER NOT NULL DEFAULT 2000,
ADD COLUMN "agentMonitoring" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable: Account
ALTER TABLE "Account" ADD COLUMN "discoveryStatus" TEXT,
ADD COLUMN "discoveredAt" TIMESTAMP(3),
ADD COLUMN "discoveredByRunId" TEXT,
ADD COLUMN "fitAssessment" TEXT,
ADD COLUMN "buyerScore" INTEGER,
ADD COLUMN "buyerScoreConfidence" TEXT,
ADD COLUMN "buyerWhyNow" TEXT,
ADD COLUMN "nextAction" TEXT,
ADD COLUMN "nextActionReason" TEXT,
ADD COLUMN "buyerScoredAt" TIMESTAMP(3),
ADD COLUMN "lastMonitoredAt" TIMESTAMP(3);
CREATE INDEX "Account_orgId_buyerScore_idx" ON "Account"("orgId", "buyerScore");
CREATE INDEX "Account_orgId_discoveryStatus_idx" ON "Account"("orgId", "discoveryStatus");

-- AlterTable: BuyingSignal provenance
ALTER TABLE "BuyingSignal" ADD COLUMN "evidenceKind" TEXT NOT NULL DEFAULT 'reported',
ADD COLUMN "citedText" TEXT,
ADD COLUMN "retrievedAt" TIMESTAMP(3),
ADD COLUMN "agentRunId" TEXT,
ADD COLUMN "relevance" INTEGER,
ADD COLUMN "relevanceReason" TEXT;

-- Backfill: existing demo/sample signals are labelled as such.
UPDATE "BuyingSignal" SET "evidenceKind" = 'demo'
WHERE "sourceId" IN (SELECT "id" FROM "SignalSource" WHERE "kind" = 'mock')
   OR "accountId" IN (SELECT "id" FROM "Account" WHERE "isSample" = true);

-- CreateTable
CREATE TABLE "AgentRun" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "goal" TEXT NOT NULL,
    "accountId" TEXT,
    "model" TEXT,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "searches" INTEGER NOT NULL DEFAULT 0,
    "costMicros" INTEGER NOT NULL DEFAULT 0,
    "turns" INTEGER NOT NULL DEFAULT 0,
    "buyersFound" INTEGER NOT NULL DEFAULT 0,
    "signalsFound" INTEGER NOT NULL DEFAULT 0,
    "verified" INTEGER NOT NULL DEFAULT 0,
    "downgraded" INTEGER NOT NULL DEFAULT 0,
    "summary" TEXT,
    "error" TEXT,
    "requestedBy" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    CONSTRAINT "AgentRun_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AgentRun_orgId_startedAt_idx" ON "AgentRun"("orgId", "startedAt");
CREATE INDEX "AgentRun_orgId_status_idx" ON "AgentRun"("orgId", "status");
ALTER TABLE "AgentRun" ADD CONSTRAINT "AgentRun_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "AgentStep" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "index" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "input" TEXT,
    "output" TEXT,
    "ok" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AgentStep_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AgentStep_runId_index_idx" ON "AgentStep"("runId", "index");
ALTER TABLE "AgentStep" ADD CONSTRAINT "AgentStep_runId_fkey" FOREIGN KEY ("runId") REFERENCES "AgentRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "BuyerScoreSnapshot" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "confidence" TEXT NOT NULL,
    "whyNow" TEXT NOT NULL,
    "nextAction" TEXT NOT NULL,
    "nextActionReason" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "profileVersion" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BuyerScoreSnapshot_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "BuyerScoreSnapshot_orgId_accountId_createdAt_idx" ON "BuyerScoreSnapshot"("orgId", "accountId", "createdAt");
ALTER TABLE "BuyerScoreSnapshot" ADD CONSTRAINT "BuyerScoreSnapshot_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BuyerScoreSnapshot" ADD CONSTRAINT "BuyerScoreSnapshot_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "BuyerScoreComponent" (
    "id" TEXT NOT NULL,
    "snapshotId" TEXT NOT NULL,
    "dimension" TEXT NOT NULL,
    "points" INTEGER NOT NULL,
    "maxPoints" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "signalId" TEXT,
    CONSTRAINT "BuyerScoreComponent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "BuyerScoreComponent_snapshotId_idx" ON "BuyerScoreComponent"("snapshotId");
ALTER TABLE "BuyerScoreComponent" ADD CONSTRAINT "BuyerScoreComponent_snapshotId_fkey" FOREIGN KEY ("snapshotId") REFERENCES "BuyerScoreSnapshot"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ScoringProfile" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "multipliers" TEXT NOT NULL,
    "rationale" TEXT NOT NULL,
    "basedOnFeedback" INTEGER NOT NULL,
    "decidedBy" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ScoringProfile_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ScoringProfile_orgId_version_key" ON "ScoringProfile"("orgId", "version");
CREATE INDEX "ScoringProfile_orgId_status_idx" ON "ScoringProfile"("orgId", "status");
ALTER TABLE "ScoringProfile" ADD CONSTRAINT "ScoringProfile_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "BuyerDraft" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "prospectId" TEXT,
    "opportunityId" TEXT,
    "purpose" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "toAddress" TEXT,
    "evidenceIds" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "aiSource" TEXT,
    "agentRunId" TEXT,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "sendClaimedAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "BuyerDraft_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "BuyerDraft_orgId_status_idx" ON "BuyerDraft"("orgId", "status");
CREATE INDEX "BuyerDraft_accountId_idx" ON "BuyerDraft"("accountId");
ALTER TABLE "BuyerDraft" ADD CONSTRAINT "BuyerDraft_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BuyerDraft" ADD CONSTRAINT "BuyerDraft_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
