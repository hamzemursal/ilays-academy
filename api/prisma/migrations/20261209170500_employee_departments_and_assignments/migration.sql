-- Additive migration for unified Employee Departments, Job Positions, and Assignment lifecycle fields
ALTER TYPE "ResponsibilityEnum" ADD VALUE IF NOT EXISTS 'ADMINISTRATION';
ALTER TYPE "ResponsibilityEnum" ADD VALUE IF NOT EXISTS 'CLEANING';

ALTER TABLE "JobPosition"
  ADD COLUMN IF NOT EXISTS "permissionScope" TEXT;

ALTER TABLE "Employee"
  ADD COLUMN IF NOT EXISTS "deactivatedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "deactivatedByUserId" TEXT,
  ADD COLUMN IF NOT EXISTS "deactivationReason" TEXT;

ALTER TABLE "EmployeeAssignment"
  ADD COLUMN IF NOT EXISTS "departmentId" TEXT,
  ADD COLUMN IF NOT EXISTS "jobPositionId" TEXT,
  ADD COLUMN IF NOT EXISTS "assignedByUserId" TEXT,
  ADD COLUMN IF NOT EXISTS "endedByUserId" TEXT,
  ADD COLUMN IF NOT EXISTS "endReason" TEXT,
  ADD COLUMN IF NOT EXISTS "replacedByAssignmentId" TEXT;

CREATE INDEX IF NOT EXISTS "EmployeeAssignment_departmentId_idx" ON "EmployeeAssignment"("departmentId");
CREATE INDEX IF NOT EXISTS "EmployeeAssignment_jobPositionId_idx" ON "EmployeeAssignment"("jobPositionId");

DROP INDEX IF EXISTS "employee_assignment_active_uniq";
CREATE UNIQUE INDEX IF NOT EXISTS "employee_assignment_active_position_uniq"
  ON "EmployeeAssignment" ("employeeId", "schoolId", "jobPositionId")
  WHERE (status = 'ACTIVE'::"AssignmentStatus" AND "jobPositionId" IS NOT NULL);

DO $$ BEGIN
  ALTER TABLE "EmployeeAssignment"
    ADD CONSTRAINT "EmployeeAssignment_departmentId_fkey"
    FOREIGN KEY ("departmentId") REFERENCES "StaffCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "EmployeeAssignment"
    ADD CONSTRAINT "EmployeeAssignment_jobPositionId_fkey"
    FOREIGN KEY ("jobPositionId") REFERENCES "JobPosition"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
