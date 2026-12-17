-- Additive migration for ClassFeeStructure extensions, SectionFeeOverride, and StudentFeeArrangement
ALTER TABLE "ClassFeeStructure"
  ADD COLUMN IF NOT EXISTS "admissionFee" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "examFee" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "otherFees" JSONB,
  ADD COLUMN IF NOT EXISTS "effectiveFrom" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "SectionFeeOverride" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "academicYearId" TEXT NOT NULL,
  "classGroupId" TEXT NOT NULL,
  "sectionId" TEXT NOT NULL,
  "monthlyFee" INTEGER,
  "admissionFee" INTEGER,
  "examFee" INTEGER,
  "otherFees" JSONB,
  "chargeableMonths" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "useCustomMonths" BOOLEAN NOT NULL DEFAULT false,
  "chargeAdmissionMonth" BOOLEAN,
  "effectiveFrom" TIMESTAMP(3),
  "reason" TEXT,
  "updatedByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SectionFeeOverride_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "SectionFeeOverride_sectionId_academicYearId_key"
  ON "SectionFeeOverride"("sectionId", "academicYearId");
CREATE INDEX IF NOT EXISTS "SectionFeeOverride_schoolId_academicYearId_idx"
  ON "SectionFeeOverride"("schoolId", "academicYearId");

DO $$ BEGIN
  ALTER TABLE "SectionFeeOverride"
    ADD CONSTRAINT "SectionFeeOverride_sectionId_fkey"
    FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "SectionFeeOverride"
    ADD CONSTRAINT "SectionFeeOverride_classGroupId_fkey"
    FOREIGN KEY ("classGroupId") REFERENCES "ClassGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "StudentFeeArrangementType" AS ENUM ('FREE_EDUCATION', 'PARTIAL_DISCOUNT', 'SPECIAL_FEE', 'TEMP_FREE', 'WAIVER');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "StudentFeeArrangement" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "enrollmentId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "arrangementType" "StudentFeeArrangementType" NOT NULL,
  "discountPercent" INTEGER,
  "discountAmount" INTEGER,
  "specialMonthlyFee" INTEGER,
  "respectNonChargeableMonths" BOOLEAN NOT NULL DEFAULT true,
  "effectiveFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "effectiveTo" TIMESTAMP(3),
  "reason" TEXT NOT NULL,
  "approvedByUserId" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "StudentFeeArrangement_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "StudentFeeArrangement_enrollmentId_isActive_idx"
  ON "StudentFeeArrangement"("enrollmentId", "isActive");
CREATE INDEX IF NOT EXISTS "StudentFeeArrangement_schoolId_studentId_idx"
  ON "StudentFeeArrangement"("schoolId", "studentId");

DO $$ BEGIN
  ALTER TABLE "StudentFeeArrangement"
    ADD CONSTRAINT "StudentFeeArrangement_enrollmentId_fkey"
    FOREIGN KEY ("enrollmentId") REFERENCES "Enrollment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
