-- Additive migration for Event-Based Exam Fees, Disciplinary Fines,
-- Branch Accountant Section Scoping & Full/Partial Reversal Approval Workflow.

ALTER TYPE "FeeType" ADD VALUE IF NOT EXISTS 'DISCIPLINARY_FINE';

ALTER TABLE "StudentFee" ADD COLUMN IF NOT EXISTS "examFeeEventId" TEXT;
ALTER TABLE "PaymentAllocation" ADD COLUMN IF NOT EXISTS "reversedCents" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "EmployeeAssignment" ADD COLUMN IF NOT EXISTS "assignedSectionIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE INDEX IF NOT EXISTS "StudentFee_collectionOwnerSchoolId_academicYearId_status_dueDate_idx"
  ON "StudentFee" ("collectionOwnerSchoolId", "academicYearId", "status", "dueDate");

CREATE UNIQUE INDEX IF NOT EXISTS "StudentFee_examFeeEventId_enrollmentId_key"
  ON "StudentFee" ("examFeeEventId", "enrollmentId")
  WHERE "examFeeEventId" IS NOT NULL;
