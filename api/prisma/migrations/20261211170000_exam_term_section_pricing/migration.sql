-- Additive migration for Term 1 & Term 2 Section-Based Examination Fee Pricing

ALTER TABLE "StudentFee" ADD COLUMN IF NOT EXISTS "feeConfigSnapshot" JSONB;

ALTER TABLE "ClassFeeStructure" ADD COLUMN IF NOT EXISTS "term1ExamFeeCents" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ClassFeeStructure" ADD COLUMN IF NOT EXISTS "term2ExamFeeCents" INTEGER NOT NULL DEFAULT 0;

-- Backfill Term 1 default from legacy ClassFeeStructure.examFee where term1ExamFeeCents is still 0
UPDATE "ClassFeeStructure"
SET "term1ExamFeeCents" = "examFee" * 100
WHERE "term1ExamFeeCents" = 0 AND "examFee" > 0;

ALTER TABLE "SectionFeeOverride" ADD COLUMN IF NOT EXISTS "term1ExamFeeCents" INTEGER;
ALTER TABLE "SectionFeeOverride" ADD COLUMN IF NOT EXISTS "term1ExamExcluded" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "SectionFeeOverride" ADD COLUMN IF NOT EXISTS "term2ExamFeeCents" INTEGER;
ALTER TABLE "SectionFeeOverride" ADD COLUMN IF NOT EXISTS "term2ExamExcluded" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "ExamFeeEvent" ADD COLUMN IF NOT EXISTS "term" TEXT NOT NULL DEFAULT 'TERM_1';
ALTER TABLE "ExamFeeEvent" ADD COLUMN IF NOT EXISTS "useSectionPricing" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "ExamFeeEvent" ADD COLUMN IF NOT EXISTS "examDate" TIMESTAMP(3);
ALTER TABLE "ExamFeeEvent" ADD COLUMN IF NOT EXISTS "publishedAt" TIMESTAMP(3);
ALTER TABLE "ExamFeeEvent" ADD COLUMN IF NOT EXISTS "publishedByUserId" TEXT;
ALTER TABLE "ExamFeeEvent" ALTER COLUMN "amountCents" DROP NOT NULL;

CREATE INDEX IF NOT EXISTS "ExamFeeEvent_schoolId_academicYearId_term_idx"
  ON "ExamFeeEvent" ("schoolId", "academicYearId", "term");
