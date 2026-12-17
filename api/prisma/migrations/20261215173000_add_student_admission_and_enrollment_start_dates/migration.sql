-- Additive migration: permanent Student.admissionDate and Enrollment.enrollmentStartDate
ALTER TABLE "Student"
  ADD COLUMN IF NOT EXISTS "admissionDate" TIMESTAMP(3);

ALTER TABLE "Enrollment"
  ADD COLUMN IF NOT EXISTS "enrollmentStartDate" TIMESTAMP(3);

-- Backfill Student.admissionDate from each student's earliest verified enrollment admittedOn
UPDATE "Student" s
SET "admissionDate" = sub."earliestAdmittedOn"
FROM (
  SELECT "studentId", MIN("admittedOn") AS "earliestAdmittedOn"
  FROM "Enrollment"
  GROUP BY "studentId"
) sub
WHERE s."id" = sub."studentId"
  AND s."admissionDate" IS NULL;

-- Backfill Enrollment.enrollmentStartDate from existing Enrollment.admittedOn
UPDATE "Enrollment"
SET "enrollmentStartDate" = "admittedOn"
WHERE "enrollmentStartDate" IS NULL;
