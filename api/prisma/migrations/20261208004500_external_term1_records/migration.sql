-- AlterTable
ALTER TABLE "Student" ADD COLUMN "previousSchoolName" TEXT;

-- AlterTable
ALTER TABLE "ExternalExamRecord"
ADD COLUMN "schoolId" TEXT,
ADD COLUMN "academicYearId" TEXT,
ADD COLUMN "term" TEXT NOT NULL DEFAULT 'TERM_1',
ADD COLUMN "originalMarks" DOUBLE PRECISION,
ADD COLUMN "source" TEXT NOT NULL DEFAULT 'MANUAL',
ADD COLUMN "createdByUserId" TEXT,
ADD COLUMN "updatedByUserId" TEXT;

-- Backfill originalMarks for any pre-existing external exam rows
UPDATE "ExternalExamRecord" SET "originalMarks" = "marksObtained" WHERE "originalMarks" IS NULL;

-- CreateTable
CREATE TABLE "ExternalExamRevision" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "previousMarks" DOUBLE PRECISION NOT NULL,
    "newMarks" DOUBLE PRECISION NOT NULL,
    "reason" TEXT NOT NULL,
    "editedByUserId" TEXT NOT NULL,
    "editedByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExternalExamRevision_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ExternalExamRecord_schoolId_idx" ON "ExternalExamRecord"("schoolId");

-- CreateIndex
CREATE INDEX "ExternalExamRevision_recordId_createdAt_idx" ON "ExternalExamRevision"("recordId", "createdAt");

-- AddForeignKey
ALTER TABLE "ExternalExamRevision" ADD CONSTRAINT "ExternalExamRevision_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "ExternalExamRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;
