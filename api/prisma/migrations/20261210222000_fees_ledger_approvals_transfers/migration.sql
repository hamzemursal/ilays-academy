-- Additive backfill & integrity constraints for EMP Fees Module P0/P1
-- Safe & idempotent: preserves all existing financial records.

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

-- 6. Partial Unique Indexes for duplicate annual EXAM & monthly billing prevention
CREATE UNIQUE INDEX IF NOT EXISTS "student_fee_annual_exam_uniq"
  ON "StudentFee" ("enrollmentId", "academicYearId")
  WHERE "type" = 'EXAM'::"FeeType";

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
