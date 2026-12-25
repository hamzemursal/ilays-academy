-- Additive migration: optional motherName on Student for official documents & admission
ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "motherName" TEXT;
