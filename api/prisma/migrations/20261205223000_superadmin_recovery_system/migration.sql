-- CreateEnum
CREATE TYPE "RecoveryMethod" AS ENUM ('EMAIL_OTP', 'ALTERNATIVE_ADMIN');

-- CreateEnum
CREATE TYPE "AlternativeRecoveryStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'COMPLETED', 'EXPIRED');

-- CreateTable
CREATE TABLE "SuperAdminRecoveryChallenge" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "method" "RecoveryMethod" NOT NULL DEFAULT 'EMAIL_OTP',
    "otpHash" TEXT,
    "otpSalt" TEXT,
    "resetTokenHash" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "resetExpiresAt" TIMESTAMP(3),
    "consumedAt" TIMESTAMP(3),
    "invalidatedAt" TIMESTAMP(3),
    "requestIp" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SuperAdminRecoveryChallenge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SuperAdminAlternativeRecoveryRequest" (
    "id" TEXT NOT NULL,
    "targetUserId" TEXT NOT NULL,
    "requestedByUserId" TEXT NOT NULL,
    "approvedByUserId" TEXT,
    "reason" TEXT NOT NULL,
    "verificationSummary" TEXT NOT NULL,
    "verifiedContactChannel" TEXT,
    "status" "AlternativeRecoveryStatus" NOT NULL DEFAULT 'PENDING',
    "challengeId" TEXT,
    "rejectionReason" TEXT,
    "expiresAt" TIMESTAMP(3),
    "decidedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SuperAdminAlternativeRecoveryRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SuperAdminRecoveryChallenge_resetTokenHash_key" ON "SuperAdminRecoveryChallenge"("resetTokenHash");

-- CreateIndex
CREATE INDEX "SuperAdminRecoveryChallenge_userId_createdAt_idx" ON "SuperAdminRecoveryChallenge"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "SuperAdminRecoveryChallenge_expiresAt_idx" ON "SuperAdminRecoveryChallenge"("expiresAt");

-- CreateIndex
CREATE INDEX "SuperAdminAlternativeRecoveryRequest_targetUserId_status_idx" ON "SuperAdminAlternativeRecoveryRequest"("targetUserId", "status");

-- CreateIndex
CREATE INDEX "SuperAdminAlternativeRecoveryRequest_status_createdAt_idx" ON "SuperAdminAlternativeRecoveryRequest"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "SuperAdminRecoveryChallenge" ADD CONSTRAINT "SuperAdminRecoveryChallenge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SuperAdminAlternativeRecoveryRequest" ADD CONSTRAINT "SuperAdminAlternativeRecoveryRequest_targetUserId_fkey" FOREIGN KEY ("targetUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SuperAdminAlternativeRecoveryRequest" ADD CONSTRAINT "SuperAdminAlternativeRecoveryRequest_requestedByUserId_fkey" FOREIGN KEY ("requestedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SuperAdminAlternativeRecoveryRequest" ADD CONSTRAINT "SuperAdminAlternativeRecoveryRequest_approvedByUserId_fkey" FOREIGN KEY ("approvedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Protect Super Admin recovery audit records from modification or deletion
CREATE OR REPLACE FUNCTION prevent_recovery_audit_mutation()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD."action" LIKE 'SUPERADMIN_RECOVERY_%' THEN
    RAISE EXCEPTION 'Super Admin recovery audit records are immutable and cannot be modified or deleted.';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_immutable_recovery_audit ON "AuditEvent";
CREATE TRIGGER trg_immutable_recovery_audit
BEFORE UPDATE OR DELETE ON "AuditEvent"
FOR EACH ROW
EXECUTE FUNCTION prevent_recovery_audit_mutation();
