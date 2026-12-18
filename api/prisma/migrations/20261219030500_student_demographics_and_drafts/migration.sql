-- AlterTable
ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "address" TEXT,
ADD COLUMN IF NOT EXISTS "emergencyContactName" TEXT,
ADD COLUMN IF NOT EXISTS "emergencyContactPhone" TEXT,
ADD COLUMN IF NOT EXISTS "nationality" TEXT,
ADD COLUMN IF NOT EXISTS "placeOfBirth" TEXT;

-- CreateTable
CREATE TABLE IF NOT EXISTS "StudentRegistrationDraft" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "createdByUserId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudentRegistrationDraft_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "StudentRegistrationDraft_schoolId_createdByUserId_updatedAt_idx" ON "StudentRegistrationDraft"("schoolId", "createdByUserId", "updatedAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "StudentRegistrationDraft_organizationId_schoolId_idx" ON "StudentRegistrationDraft"("organizationId", "schoolId");

-- AddForeignKey
DO $$ BEGIN
    ALTER TABLE "StudentRegistrationDraft" ADD CONSTRAINT "StudentRegistrationDraft_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- AddForeignKey
DO $$ BEGIN
    ALTER TABLE "StudentRegistrationDraft" ADD CONSTRAINT "StudentRegistrationDraft_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- AddForeignKey
DO $$ BEGIN
    ALTER TABLE "StudentRegistrationDraft" ADD CONSTRAINT "StudentRegistrationDraft_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;
