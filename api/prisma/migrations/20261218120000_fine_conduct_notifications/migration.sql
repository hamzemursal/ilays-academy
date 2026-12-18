-- Additive migration for Disciplinary Fine Categories, Cancellation/Refunds,
-- Conduct Report Admin Decisions, and Reusable EMP Notification System.

ALTER TYPE "FeeStatus" ADD VALUE IF NOT EXISTS 'CANCELLED';

DO $$ BEGIN CREATE TYPE "DisciplinaryFineCategory" AS ENUM ('REPEATED_UNIFORM_VIOLATION', 'REPEATED_LATENESS', 'UNEXCUSED_ABSENCE', 'REPEATED_ABSENCE', 'OTHER'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "FineRefundStatus" AS ENUM ('REQUESTED', 'APPROVED', 'COMPLETED', 'REJECTED', 'CANCELLED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "ConductDecisionType" AS ENUM ('ISSUE_FINE', 'WARNING_ONLY', 'DISMISS_REPORT'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "NotificationEventType" AS ENUM ('FINE_ISSUED', 'FINE_CANCELLED', 'FINE_REFUNDED', 'CONDUCT_REPORT_SHARED', 'GENERAL'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "StudentFee"
  ADD COLUMN IF NOT EXISTS "fineCategory" "DisciplinaryFineCategory",
  ADD COLUMN IF NOT EXISTS "fineReason" TEXT,
  ADD COLUMN IF NOT EXISTS "fineIncidentDate" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "conductReportId" TEXT,
  ADD COLUMN IF NOT EXISTS "cancelledAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "cancelledByUserId" TEXT,
  ADD COLUMN IF NOT EXISTS "cancelReason" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "StudentFee_conductReportId_key" ON "StudentFee"("conductReportId");
CREATE INDEX IF NOT EXISTS "StudentFee_schoolId_type_status_idx" ON "StudentFee"("schoolId", "type", "status");

DO $$ BEGIN
  ALTER TABLE "StudentFee" ADD CONSTRAINT "StudentFee_conductReportId_fkey" FOREIGN KEY ("conductReportId") REFERENCES "ConductReport"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "ConductReport"
  ADD COLUMN IF NOT EXISTS "adminDecision" "ConductDecisionType",
  ADD COLUMN IF NOT EXISTS "decisionReason" TEXT,
  ADD COLUMN IF NOT EXISTS "decidedByUserId" TEXT,
  ADD COLUMN IF NOT EXISTS "decidedAt" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "FineRefundRequest" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "studentFeeId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "requestedAmountCents" INTEGER NOT NULL,
  "reason" TEXT NOT NULL,
  "status" "FineRefundStatus" NOT NULL DEFAULT 'REQUESTED',
  "requestedByUserId" TEXT NOT NULL,
  "requestedByRole" TEXT NOT NULL,
  "approvedByUserId" TEXT,
  "approvedByRole" TEXT,
  "approvedAt" TIMESTAMP(3),
  "completedByUserId" TEXT,
  "completedAt" TIMESTAMP(3),
  "rejectedByUserId" TEXT,
  "rejectedAt" TIMESTAMP(3),
  "rejectionReason" TEXT,
  "journalEntryId" TEXT,
  "auditTrail" JSONB NOT NULL DEFAULT '[]',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FineRefundRequest_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "FineRefundRequest_organizationId_status_idx" ON "FineRefundRequest"("organizationId", "status");
CREATE INDEX IF NOT EXISTS "FineRefundRequest_schoolId_status_idx" ON "FineRefundRequest"("schoolId", "status");
CREATE INDEX IF NOT EXISTS "FineRefundRequest_studentFeeId_status_idx" ON "FineRefundRequest"("studentFeeId", "status");

DO $$ BEGIN
  ALTER TABLE "FineRefundRequest" ADD CONSTRAINT "FineRefundRequest_studentFeeId_fkey" FOREIGN KEY ("studentFeeId") REFERENCES "StudentFee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "Notification" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT,
  "schoolId" TEXT,
  "recipientUserId" TEXT NOT NULL,
  "eventType" "NotificationEventType" NOT NULL DEFAULT 'GENERAL',
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "actionUrl" TEXT,
  "entityType" TEXT,
  "entityId" TEXT,
  "idempotencyKey" TEXT,
  "metadata" JSONB,
  "readAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "Notification_idempotencyKey_key" ON "Notification"("idempotencyKey");
CREATE INDEX IF NOT EXISTS "Notification_recipientUserId_readAt_createdAt_idx" ON "Notification"("recipientUserId", "readAt", "createdAt");
CREATE INDEX IF NOT EXISTS "Notification_recipientUserId_createdAt_idx" ON "Notification"("recipientUserId", "createdAt");

DO $$ BEGIN
  ALTER TABLE "Notification" ADD CONSTRAINT "Notification_recipientUserId_fkey" FOREIGN KEY ("recipientUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "NotificationPreference" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "inAppEnabled" BOOLEAN NOT NULL DEFAULT true,
  "browserPushEnabled" BOOLEAN NOT NULL DEFAULT false,
  "soundEnabled" BOOLEAN NOT NULL DEFAULT false,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "NotificationPreference_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "NotificationPreference_userId_key" ON "NotificationPreference"("userId");

DO $$ BEGIN
  ALTER TABLE "NotificationPreference" ADD CONSTRAINT "NotificationPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "PushSubscription" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "endpoint" TEXT NOT NULL,
  "p256dh" TEXT NOT NULL,
  "auth" TEXT NOT NULL,
  "userAgent" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PushSubscription_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint");
CREATE INDEX IF NOT EXISTS "PushSubscription_userId_idx" ON "PushSubscription"("userId");

DO $$ BEGIN
  ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
