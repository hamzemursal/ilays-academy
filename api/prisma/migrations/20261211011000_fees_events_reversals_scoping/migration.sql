-- Additive migration for Event-Based Exam Fees, Disciplinary Fines,
-- Branch Accountant Section Scoping & Full/Partial Reversal Approval Workflow.

ALTER TYPE "FeeType" ADD VALUE IF NOT EXISTS 'DISCIPLINARY_FINE';

DO $$ BEGIN CREATE TYPE "PaymentReversalStatus" AS ENUM ('REQUESTED', 'PENDING_SCHOOL_ADMIN', 'PENDING_CENTRAL_ACCOUNTANT', 'APPROVED', 'POSTED', 'REJECTED', 'CANCELLED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "ExamFeeEvent" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "academicYearId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "term" TEXT NOT NULL DEFAULT 'TERM_1',
    "examType" TEXT NOT NULL DEFAULT 'TERM_EXAM',
    "description" TEXT,
    "amountCents" INTEGER,
    "useSectionPricing" BOOLEAN NOT NULL DEFAULT true,
    "examDate" TIMESTAMP(3),
    "dueDate" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3),
    "publishedByUserId" TEXT,
    "targetClassIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "targetSectionIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "targetStudentIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ExamFeeEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ExamFeeExemption" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "exemptedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ExamFeeExemption_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "PaymentReversalRequest" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "studentFeeId" TEXT NOT NULL,
    "allocationId" TEXT,
    "originalPaymentCents" INTEGER NOT NULL,
    "previouslyReversedCents" INTEGER NOT NULL DEFAULT 0,
    "requestedAmountCents" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "PaymentReversalStatus" NOT NULL DEFAULT 'PENDING_SCHOOL_ADMIN',
    "requestedByUserId" TEXT NOT NULL,
    "requestedByRole" TEXT NOT NULL,
    "schoolAdminUserId" TEXT,
    "schoolAdminAt" TIMESTAMP(3),
    "centralAccountantId" TEXT,
    "centralAccountantAt" TIMESTAMP(3),
    "postedByUserId" TEXT,
    "postedAt" TIMESTAMP(3),
    "rejectedByUserId" TEXT,
    "rejectedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "journalEntryId" TEXT,
    "auditTrail" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PaymentReversalRequest_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "StudentFee" ADD COLUMN IF NOT EXISTS "examFeeEventId" TEXT;
ALTER TABLE "PaymentAllocation" ADD COLUMN IF NOT EXISTS "reversedCents" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "EmployeeAssignment" ADD COLUMN IF NOT EXISTS "assignedSectionIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE INDEX IF NOT EXISTS "ExamFeeEvent_schoolId_academicYearId_term_idx" ON "ExamFeeEvent"("schoolId", "academicYearId", "term");
CREATE UNIQUE INDEX IF NOT EXISTS "ExamFeeExemption_eventId_studentId_key" ON "ExamFeeExemption"("eventId", "studentId");
CREATE INDEX IF NOT EXISTS "PaymentReversalRequest_organizationId_status_idx" ON "PaymentReversalRequest"("organizationId", "status");
CREATE INDEX IF NOT EXISTS "PaymentReversalRequest_schoolId_status_idx" ON "PaymentReversalRequest"("schoolId", "status");
CREATE INDEX IF NOT EXISTS "PaymentReversalRequest_paymentId_status_idx" ON "PaymentReversalRequest"("paymentId", "status");

DO $$ BEGIN ALTER TABLE "StudentFee" ADD CONSTRAINT "StudentFee_examFeeEventId_fkey" FOREIGN KEY ("examFeeEventId") REFERENCES "ExamFeeEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ExamFeeExemption" ADD CONSTRAINT "ExamFeeExemption_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "ExamFeeEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS "StudentFee_collectionOwnerSchoolId_academicYearId_status_dueDate_idx"
  ON "StudentFee" ("collectionOwnerSchoolId", "academicYearId", "status", "dueDate");

CREATE UNIQUE INDEX IF NOT EXISTS "StudentFee_examFeeEventId_enrollmentId_key"
  ON "StudentFee" ("examFeeEventId", "enrollmentId")
  WHERE "examFeeEventId" IS NOT NULL;
