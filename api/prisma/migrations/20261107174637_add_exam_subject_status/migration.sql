-- CreateEnum
CREATE TYPE "ExamSubjectStatus" AS ENUM ('ACTIVE', 'REMOVED');

-- AlterTable
ALTER TABLE "ExamSubject" ADD COLUMN     "correctionNote" TEXT,
ADD COLUMN     "removedAt" TIMESTAMP(3),
ADD COLUMN     "removedByUserId" TEXT,
ADD COLUMN     "status" "ExamSubjectStatus" NOT NULL DEFAULT 'ACTIVE';

-- CreateIndex
CREATE INDEX "ExamSubject_examId_status_idx" ON "ExamSubject"("examId", "status");
