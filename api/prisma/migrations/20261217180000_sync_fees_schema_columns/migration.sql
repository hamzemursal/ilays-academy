-- Additive idempotent sync for ClassFeeStructure.setupStatus and FeeSetupStatus enum
DO $$ BEGIN
  CREATE TYPE "FeeSetupStatus" AS ENUM ('DRAFT', 'ACTIVE', 'ARCHIVED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "ClassFeeStructure"
  ADD COLUMN IF NOT EXISTS "setupStatus" "FeeSetupStatus" NOT NULL DEFAULT 'ACTIVE';
