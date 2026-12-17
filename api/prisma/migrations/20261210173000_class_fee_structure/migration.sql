-- Additive migration for ClassFeeStructure (Student Fees Setup)
CREATE TABLE IF NOT EXISTS "ClassFeeStructure" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "academicYearId" TEXT NOT NULL,
  "classGroupId" TEXT NOT NULL,
  "monthlyFee" INTEGER NOT NULL,
  "chargeableMonths" TEXT[] DEFAULT ARRAY['JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER', 'JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE']::TEXT[],
  "chargeAdmissionMonth" BOOLEAN NOT NULL DEFAULT true,
  "dueDayOfMonth" INTEGER NOT NULL DEFAULT 5,
  "updatedByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ClassFeeStructure_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ClassFeeStructure_schoolId_academicYearId_classGroupId_key"
  ON "ClassFeeStructure"("schoolId", "academicYearId", "classGroupId");

CREATE INDEX IF NOT EXISTS "ClassFeeStructure_schoolId_academicYearId_idx"
  ON "ClassFeeStructure"("schoolId", "academicYearId");

DO $$ BEGIN
  ALTER TABLE "ClassFeeStructure"
    ADD CONSTRAINT "ClassFeeStructure_academicYearId_fkey"
    FOREIGN KEY ("academicYearId") REFERENCES "AcademicYear"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ClassFeeStructure"
    ADD CONSTRAINT "ClassFeeStructure_classGroupId_fkey"
    FOREIGN KEY ("classGroupId") REFERENCES "ClassGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
