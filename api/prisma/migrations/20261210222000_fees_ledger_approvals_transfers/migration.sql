-- Additive DDL, backfill & integrity constraints for EMP Fees Module P0/P1
-- Safe & idempotent: preserves all existing financial records.

-- 0. Create Enums if not present
DO $$ BEGIN CREATE TYPE "FeeTransferStatus" AS ENUM ('TRANSFER_REQUESTED', 'PENDING_ACCEPTANCE', 'ACCEPTED', 'REJECTED', 'CANCELLED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "FeeApprovalType" AS ENUM ('SPECIAL_DISCOUNT', 'SIBLING_DISCOUNT', 'FREE_EDUCATION', 'REMAINING_BALANCE_DISCOUNT', 'INDIVIDUAL_DISCOUNT', 'MID_MONTH_WAIVER'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "FeeApprovalStatus" AS ENUM ('PENDING_SCHOOL_ADMIN', 'PENDING_CENTRAL_ACCOUNTANT', 'PENDING_SUPER_ADMIN', 'APPROVED', 'REJECTED', 'CANCELLED', 'EXPIRED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "MidMonthDecisionType" AS ENUM ('CHARGE_FULL', 'WAIVE_FIRST_MONTH', 'SPECIAL_DISCOUNT'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "ReconciliationStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'VERIFIED', 'DISCREPANCY'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "LedgerAccountType" AS ENUM ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "JournalEntryStatus" AS ENUM ('POSTED', 'REVERSED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 0b. Add missing columns on StudentFee & Payment
ALTER TABLE "StudentFee"
  ADD COLUMN IF NOT EXISTS "organizationId" TEXT,
  ADD COLUMN IF NOT EXISTS "originSchoolId" TEXT,
  ADD COLUMN IF NOT EXISTS "collectionOwnerSchoolId" TEXT,
  ADD COLUMN IF NOT EXISTS "amountCents" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "discountCents" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "paidCents" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "Payment"
  ADD COLUMN IF NOT EXISTS "organizationId" TEXT,
  ADD COLUMN IF NOT EXISTS "amountCents" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "idempotencyKey" TEXT,
  ADD COLUMN IF NOT EXISTS "note" TEXT;

-- 0c. Create new Fees, Approvals, Transfers & Ledger tables if not present
CREATE TABLE IF NOT EXISTS "PaymentAllocation" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "paymentMethod" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "reversedCents" INTEGER NOT NULL DEFAULT 0,
    "transactionRef" TEXT,
    "isVoided" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PaymentAllocation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "PaymentReversal" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "studentFeeId" TEXT NOT NULL,
    "reversedCents" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "reversedByUserId" TEXT NOT NULL,
    "journalEntryId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PaymentReversal_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "FeeTransferRecord" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "transferRequestId" TEXT,
    "studentId" TEXT NOT NULL,
    "studentFeeId" TEXT NOT NULL,
    "fromSchoolId" TEXT NOT NULL,
    "toSchoolId" TEXT NOT NULL,
    "originalAmountCents" INTEGER NOT NULL,
    "paidAtSourceCents" INTEGER NOT NULL,
    "transferredDebtCents" INTEGER NOT NULL,
    "status" "FeeTransferStatus" NOT NULL DEFAULT 'PENDING_ACCEPTANCE',
    "initiatedByUserId" TEXT NOT NULL,
    "acceptedByUserId" TEXT,
    "acceptedAt" TIMESTAMP(3),
    "rejectedByUserId" TEXT,
    "rejectedAt" TIMESTAMP(3),
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FeeTransferRecord_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "FeeApprovalRequest" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "enrollmentId" TEXT NOT NULL,
    "studentFeeId" TEXT,
    "requestType" "FeeApprovalType" NOT NULL,
    "status" "FeeApprovalStatus" NOT NULL,
    "requestedAmountCents" INTEGER,
    "requestedPercent" INTEGER,
    "reason" TEXT NOT NULL,
    "effectiveFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3),
    "expiryNotifiedAt" TIMESTAMP(3),
    "requestedByUserId" TEXT NOT NULL,
    "requestedByRole" TEXT NOT NULL,
    "schoolAdminUserId" TEXT,
    "schoolAdminAt" TIMESTAMP(3),
    "centralAccountantId" TEXT,
    "centralAccountantAt" TIMESTAMP(3),
    "superAdminUserId" TEXT,
    "superAdminAt" TIMESTAMP(3),
    "rejectedByUserId" TEXT,
    "rejectedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "auditTrail" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FeeApprovalRequest_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "SiblingDiscountPolicy" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "minSiblings" INTEGER NOT NULL DEFAULT 2,
    "discountPercent" INTEGER NOT NULL DEFAULT 10,
    "maxDiscountCents" INTEGER,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "updatedByUserId" TEXT NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SiblingDiscountPolicy_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "EmergencyFeeOverride" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "studentFeeId" TEXT,
    "overrideType" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "effectiveFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3),
    "overriddenByUserId" TEXT NOT NULL,
    "journalEntryId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EmergencyFeeOverride_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "MidMonthAdmissionDecision" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "enrollmentId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "academicYearId" TEXT NOT NULL,
    "billingMonth" TEXT NOT NULL,
    "decision" "MidMonthDecisionType" NOT NULL,
    "originalAmountCents" INTEGER NOT NULL,
    "chargedAmountCents" INTEGER NOT NULL,
    "waivedAmountCents" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "decidedByUserId" TEXT NOT NULL,
    "approvalRequestId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MidMonthAdmissionDecision_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "FeeBillingRun" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "academicYearId" TEXT,
    "billingMonth" TEXT NOT NULL,
    "runType" TEXT NOT NULL DEFAULT 'MONTHLY_TUITION',
    "status" TEXT NOT NULL DEFAULT 'COMPLETED',
    "invoicesCreated" INTEGER NOT NULL DEFAULT 0,
    "invoicesSkipped" INTEGER NOT NULL DEFAULT 0,
    "catchUpRun" BOOLEAN NOT NULL DEFAULT false,
    "errorMessage" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    CONSTRAINT "FeeBillingRun_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ReconciliationBatch" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "paymentMethod" TEXT,
    "systemTotalCents" INTEGER NOT NULL DEFAULT 0,
    "claimedTotalCents" INTEGER NOT NULL DEFAULT 0,
    "varianceCents" INTEGER NOT NULL DEFAULT 0,
    "status" "ReconciliationStatus" NOT NULL DEFAULT 'DRAFT',
    "submittedByUserId" TEXT,
    "verifiedByUserId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ReconciliationBatch_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ReconciliationItem" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "paymentId" TEXT,
    "externalRef" TEXT,
    "systemCents" INTEGER NOT NULL DEFAULT 0,
    "externalCents" INTEGER NOT NULL DEFAULT 0,
    "varianceCents" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'MATCHED',
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ReconciliationItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "LedgerAccount" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "schoolId" TEXT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "LedgerAccountType" NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LedgerAccount_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "JournalEntry" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "entryNumber" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" "JournalEntryStatus" NOT NULL DEFAULT 'POSTED',
    "reversedEntryId" TEXT,
    "postedByUserId" TEXT NOT NULL,
    "postedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "JournalEntry_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "JournalEntryLine" (
    "id" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "debitCents" INTEGER NOT NULL DEFAULT 0,
    "creditCents" INTEGER NOT NULL DEFAULT 0,
    "memo" TEXT,
    CONSTRAINT "JournalEntryLine_pkey" PRIMARY KEY ("id")
);

-- 0d. Standard Indexes & Foreign Keys (idempotent)
CREATE INDEX IF NOT EXISTS "StudentFee_collectionOwnerSchoolId_academicYearId_idx" ON "StudentFee"("collectionOwnerSchoolId", "academicYearId");
CREATE INDEX IF NOT EXISTS "StudentFee_originSchoolId_academicYearId_idx" ON "StudentFee"("originSchoolId", "academicYearId");
CREATE INDEX IF NOT EXISTS "StudentFee_enrollmentId_academicYearId_idx" ON "StudentFee"("enrollmentId", "academicYearId");
CREATE INDEX IF NOT EXISTS "Payment_studentFeeId_voidedAt_idx" ON "Payment"("studentFeeId", "voidedAt");
CREATE UNIQUE INDEX IF NOT EXISTS "Payment_receiptNumber_key" ON "Payment"("receiptNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "Payment_organizationId_idempotencyKey_key" ON "Payment"("organizationId", "idempotencyKey");
CREATE INDEX IF NOT EXISTS "PaymentAllocation_paymentId_idx" ON "PaymentAllocation"("paymentId");
CREATE INDEX IF NOT EXISTS "PaymentAllocation_schoolId_paymentMethod_idx" ON "PaymentAllocation"("schoolId", "paymentMethod");
CREATE UNIQUE INDEX IF NOT EXISTS "PaymentReversal_paymentId_key" ON "PaymentReversal"("paymentId");
CREATE INDEX IF NOT EXISTS "PaymentReversal_studentFeeId_createdAt_idx" ON "PaymentReversal"("studentFeeId", "createdAt");
CREATE INDEX IF NOT EXISTS "FeeTransferRecord_transferRequestId_idx" ON "FeeTransferRecord"("transferRequestId");
CREATE INDEX IF NOT EXISTS "FeeTransferRecord_studentId_status_idx" ON "FeeTransferRecord"("studentId", "status");
CREATE INDEX IF NOT EXISTS "FeeTransferRecord_fromSchoolId_toSchoolId_status_idx" ON "FeeTransferRecord"("fromSchoolId", "toSchoolId", "status");
CREATE INDEX IF NOT EXISTS "FeeTransferRecord_studentFeeId_status_idx" ON "FeeTransferRecord"("studentFeeId", "status");
CREATE INDEX IF NOT EXISTS "FeeApprovalRequest_organizationId_status_idx" ON "FeeApprovalRequest"("organizationId", "status");
CREATE INDEX IF NOT EXISTS "FeeApprovalRequest_schoolId_status_idx" ON "FeeApprovalRequest"("schoolId", "status");
CREATE INDEX IF NOT EXISTS "FeeApprovalRequest_studentId_status_idx" ON "FeeApprovalRequest"("studentId", "status");
CREATE INDEX IF NOT EXISTS "FeeApprovalRequest_expiresAt_status_idx" ON "FeeApprovalRequest"("expiresAt", "status");
CREATE INDEX IF NOT EXISTS "SiblingDiscountPolicy_organizationId_isActive_idx" ON "SiblingDiscountPolicy"("organizationId", "isActive");
CREATE UNIQUE INDEX IF NOT EXISTS "SiblingDiscountPolicy_organizationId_minSiblings_key" ON "SiblingDiscountPolicy"("organizationId", "minSiblings");
CREATE INDEX IF NOT EXISTS "EmergencyFeeOverride_organizationId_createdAt_idx" ON "EmergencyFeeOverride"("organizationId", "createdAt");
CREATE INDEX IF NOT EXISTS "EmergencyFeeOverride_schoolId_studentId_idx" ON "EmergencyFeeOverride"("schoolId", "studentId");
CREATE UNIQUE INDEX IF NOT EXISTS "MidMonthAdmissionDecision_enrollmentId_key" ON "MidMonthAdmissionDecision"("enrollmentId");
CREATE INDEX IF NOT EXISTS "MidMonthAdmissionDecision_schoolId_academicYearId_idx" ON "MidMonthAdmissionDecision"("schoolId", "academicYearId");
CREATE INDEX IF NOT EXISTS "FeeBillingRun_schoolId_billingMonth_runType_idx" ON "FeeBillingRun"("schoolId", "billingMonth", "runType");
CREATE INDEX IF NOT EXISTS "ReconciliationBatch_organizationId_status_idx" ON "ReconciliationBatch"("organizationId", "status");
CREATE INDEX IF NOT EXISTS "ReconciliationBatch_schoolId_periodStart_idx" ON "ReconciliationBatch"("schoolId", "periodStart");
CREATE INDEX IF NOT EXISTS "ReconciliationItem_batchId_idx" ON "ReconciliationItem"("batchId");
CREATE INDEX IF NOT EXISTS "LedgerAccount_organizationId_code_idx" ON "LedgerAccount"("organizationId", "code");
CREATE INDEX IF NOT EXISTS "LedgerAccount_schoolId_code_idx" ON "LedgerAccount"("schoolId", "code");
CREATE INDEX IF NOT EXISTS "JournalEntry_schoolId_postedAt_idx" ON "JournalEntry"("schoolId", "postedAt");
CREATE UNIQUE INDEX IF NOT EXISTS "JournalEntry_organizationId_entryNumber_key" ON "JournalEntry"("organizationId", "entryNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "JournalEntry_sourceType_sourceId_schoolId_key" ON "JournalEntry"("sourceType", "sourceId", "schoolId");
CREATE INDEX IF NOT EXISTS "JournalEntryLine_entryId_idx" ON "JournalEntryLine"("entryId");
CREATE INDEX IF NOT EXISTS "JournalEntryLine_accountId_idx" ON "JournalEntryLine"("accountId");

DO $$ BEGIN ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "PaymentReversal" ADD CONSTRAINT "PaymentReversal_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "FeeTransferRecord" ADD CONSTRAINT "FeeTransferRecord_studentFeeId_fkey" FOREIGN KEY ("studentFeeId") REFERENCES "StudentFee"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "FeeApprovalRequest" ADD CONSTRAINT "FeeApprovalRequest_studentFeeId_fkey" FOREIGN KEY ("studentFeeId") REFERENCES "StudentFee"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "EmergencyFeeOverride" ADD CONSTRAINT "EmergencyFeeOverride_studentFeeId_fkey" FOREIGN KEY ("studentFeeId") REFERENCES "StudentFee"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ReconciliationItem" ADD CONSTRAINT "ReconciliationItem_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ReconciliationBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "JournalEntryLine" ADD CONSTRAINT "JournalEntryLine_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "JournalEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "JournalEntryLine" ADD CONSTRAINT "JournalEntryLine_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "LedgerAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 1. Backfill StudentFee ownership & integer USD cents
UPDATE "StudentFee" sf
SET
  "organizationId" = COALESCE(sf."organizationId", s."organizationId"),
  "originSchoolId" = COALESCE(sf."originSchoolId", sf."schoolId"),
  "collectionOwnerSchoolId" = COALESCE(sf."collectionOwnerSchoolId", sf."schoolId"),
  "amountCents" = CASE WHEN sf."amountCents" = 0 AND sf."amount" <> 0 THEN sf."amount" * 100 ELSE sf."amountCents" END,
  "discountCents" = CASE WHEN sf."discountCents" = 0 AND sf."discountAmount" <> 0 THEN sf."discountAmount" * 100 ELSE sf."discountCents" END,
  "paidCents" = CASE WHEN sf."paidCents" = 0 AND sf."paidAmount" <> 0 THEN sf."paidAmount" * 100 ELSE sf."paidCents" END
FROM "School" s
WHERE s."id" = sf."schoolId";

-- 2. Backfill Payment organizationId & integer USD cents
UPDATE "Payment" p
SET
  "organizationId" = COALESCE(p."organizationId", sf."organizationId", s."organizationId"),
  "amountCents" = CASE WHEN p."amountCents" = 0 AND p."amount" <> 0 THEN p."amount" * 100 ELSE p."amountCents" END
FROM "StudentFee" sf
JOIN "School" s ON s."id" = sf."schoolId"
WHERE sf."id" = p."studentFeeId";

-- 3. Backfill PaymentAllocation for existing Payments that have no allocations yet
INSERT INTO "PaymentAllocation" (
  "id", "organizationId", "schoolId", "paymentId", "paymentMethod", "amountCents", "transactionRef", "isVoided", "createdAt"
)
SELECT
  'alloc_' || p."id",
  COALESCE(p."organizationId", sf."organizationId", s."organizationId"),
  sf."schoolId",
  p."id",
  p."paymentMethod",
  CASE WHEN p."amountCents" > 0 THEN p."amountCents" ELSE p."amount" * 100 END,
  p."transactionRef",
  (p."voidedAt" IS NOT NULL),
  p."createdAt"
FROM "Payment" p
JOIN "StudentFee" sf ON sf."id" = p."studentFeeId"
JOIN "School" s ON s."id" = sf."schoolId"
WHERE NOT EXISTS (
  SELECT 1 FROM "PaymentAllocation" pa WHERE pa."paymentId" = p."id"
);

-- 4. Partial Unique Indexes for LedgerAccount (nullable schoolId safety)
CREATE UNIQUE INDEX IF NOT EXISTS "ledger_org_acct_uniq"
  ON "LedgerAccount" ("organizationId", "code")
  WHERE "schoolId" IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "ledger_branch_acct_uniq"
  ON "LedgerAccount" ("organizationId", "schoolId", "code")
  WHERE "schoolId" IS NOT NULL;

-- 5. Partial Unique Index for live provider transaction references
CREATE UNIQUE INDEX IF NOT EXISTS "payment_alloc_live_ref_uniq"
  ON "PaymentAllocation" ("organizationId", "paymentMethod", LOWER(BTRIM("transactionRef")))
  WHERE "transactionRef" IS NOT NULL AND BTRIM("transactionRef") <> '' AND "isVoided" = false;

-- 6. Partial Unique Index for monthly billing prevention
CREATE UNIQUE INDEX IF NOT EXISTS "student_fee_billing_month_uniq"
  ON "StudentFee" ("enrollmentId", "billingMonth")
  WHERE "billingMonth" IS NOT NULL;

-- 7. PostgreSQL Immutability Trigger for JournalEntry & JournalEntryLine
CREATE OR REPLACE FUNCTION emp_prevent_journal_mutation()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_TABLE_NAME = 'JournalEntry' THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'JournalEntry records are immutable and cannot be deleted';
    END IF;
    IF TG_OP = 'UPDATE' THEN
      -- Allow only status transition from POSTED -> REVERSED
      IF OLD."status" = 'POSTED'::"JournalEntryStatus"
         AND NEW."status" = 'REVERSED'::"JournalEntryStatus"
         AND NEW."organizationId" = OLD."organizationId"
         AND NEW."schoolId" = OLD."schoolId"
         AND NEW."entryNumber" = OLD."entryNumber"
         AND NEW."sourceType" = OLD."sourceType"
         AND NEW."sourceId" = OLD."sourceId" THEN
        RETURN NEW;
      END IF;
      RAISE EXCEPTION 'Posted JournalEntry records are immutable; create a reversal entry instead';
    END IF;
  ELSIF TG_TABLE_NAME = 'JournalEntryLine' THEN
    RAISE EXCEPTION 'JournalEntryLine records are immutable and cannot be modified or deleted';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_journal_entry_immutable ON "JournalEntry";
CREATE TRIGGER trg_journal_entry_immutable
  BEFORE UPDATE OR DELETE ON "JournalEntry"
  FOR EACH ROW
  EXECUTE FUNCTION emp_prevent_journal_mutation();

DROP TRIGGER IF EXISTS trg_journal_line_immutable ON "JournalEntryLine";
CREATE TRIGGER trg_journal_line_immutable
  BEFORE UPDATE OR DELETE ON "JournalEntryLine"
  FOR EACH ROW
  EXECUTE FUNCTION emp_prevent_journal_mutation();
