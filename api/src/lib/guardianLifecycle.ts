import { Prisma } from "@prisma/client";
import { prisma } from "./prisma.js";
import { writeAudit } from "./audit.js";

export interface GuardianSyncResult {
  guardianId: string;
  previousStatus: "ACTIVE" | "ARCHIVED";
  newStatus: "ACTIVE" | "ARCHIVED";
  activeChildrenCount: number;
  alumniChildrenCount: number;
  transferredChildrenCount: number;
}

/**
 * Evaluates all children linked to a parent across the entire organization,
 * updates each StudentGuardian relationship status, and sets the Guardian
 * account status to ACTIVE or ARCHIVED.
 *
 * Rule 1: If at least 1 linked child has an ACTIVE enrollment, Guardian is ACTIVE.
 * Rule 2: If 0 linked children have an ACTIVE enrollment, Guardian is ARCHIVED.
 * Rule 3: Preserves login access and keeps historical records strictly read-only.
 */
export async function syncGuardianLifecycle(
  db: Prisma.TransactionClient | typeof prisma,
  guardianId: string,
  options?: { reason?: string; actorUserId?: string }
): Promise<GuardianSyncResult | null> {
  const guardian = await db.guardian.findUnique({
    where: { id: guardianId },
    include: {
      students: {
        include: {
          student: {
            include: {
              enrollments: {
                select: { id: true, status: true, schoolId: true, academicYear: { select: { isCurrent: true, name: true } } },
              },
            },
          },
        },
      },
    },
  });

  if (!guardian) return null;

  let activeChildrenCount = 0;
  let alumniChildrenCount = 0;
  let transferredChildrenCount = 0;

  for (const link of guardian.students) {
    const student = link.student;
    const hasActiveEnrollment = student.enrollments.some((e) => e.status === "ACTIVE");
    let relationshipStatus: "ACTIVE" | "ARCHIVED" | "INACTIVE" = "INACTIVE";

    if (hasActiveEnrollment && student.status === "ACTIVE") {
      relationshipStatus = "ACTIVE";
      activeChildrenCount++;
    } else if (student.status === "ALUMNI" || student.enrollments.some((e) => e.status === "ALUMNI")) {
      relationshipStatus = "ARCHIVED";
      alumniChildrenCount++;
    } else {
      relationshipStatus = "INACTIVE";
      transferredChildrenCount++;
    }

    if (link.status !== relationshipStatus) {
      await db.studentGuardian.update({
        where: { studentId_guardianId: { studentId: link.studentId, guardianId: guardian.id } },
        data: { status: relationshipStatus },
      });
    }
  }

  const previousStatus = guardian.status;
  let newStatus: "ACTIVE" | "ARCHIVED" = "ARCHIVED";
  let archiveReason = guardian.archiveReason;
  let archivedAt = guardian.archivedAt;

  if (activeChildrenCount > 0) {
    newStatus = "ACTIVE";
    archiveReason = null;
    archivedAt = null;
  } else if (guardian.students.length === 0) {
    // Parent registered without children linked yet: remain ACTIVE unless explicitly manually archived
    newStatus = previousStatus === "ARCHIVED" && options?.reason ? "ARCHIVED" : "ACTIVE";
    if (newStatus === "ACTIVE") {
      archiveReason = null;
      archivedAt = null;
    }
  } else {
    newStatus = "ARCHIVED";
    if (previousStatus !== "ARCHIVED" || !archiveReason) {
      archivedAt = archivedAt ?? new Date();
      archiveReason =
        options?.reason ||
        (alumniChildrenCount > 0
          ? "All linked children have graduated as Alumni"
          : transferredChildrenCount > 0
          ? "All linked children have transferred or withdrawn"
          : "No active student enrollments linked to this account");
    }
  }

  if (previousStatus !== newStatus || (options?.reason && newStatus === "ARCHIVED")) {
    await db.guardian.update({
      where: { id: guardian.id },
      data: {
        status: newStatus,
        archivedAt,
        archiveReason,
      },
    });

    if (options?.actorUserId) {
      await writeAudit({
        schoolId: guardian.registeredSchoolId ?? undefined,
        actorUserId: options.actorUserId,
        action: newStatus === "ARCHIVED" ? "GUARDIAN_AUTO_ARCHIVED" : "GUARDIAN_AUTO_REACTIVATED",
        entityType: "Guardian",
        entityId: guardian.id,
        summary:
          newStatus === "ARCHIVED"
            ? `Guardian ${guardian.firstName} ${guardian.lastName} (${guardian.publicId}) automatically archived. Reason: ${archiveReason}`
            : `Guardian ${guardian.firstName} ${guardian.lastName} (${guardian.publicId}) automatically reactivated. ${activeChildrenCount} active child enrollment(s) found.`,
      });
    }
  }

  return {
    guardianId: guardian.id,
    previousStatus,
    newStatus,
    activeChildrenCount,
    alumniChildrenCount,
    transferredChildrenCount,
  };
}

/**
 * Finds all guardians linked to a given student and synchronizes their lifecycles.
 * Called whenever a student graduates to Alumni, transfers, withdraws, or is enrolled.
 */
export async function syncGuardiansOfStudent(
  db: Prisma.TransactionClient | typeof prisma,
  studentId: string,
  options?: { reason?: string; actorUserId?: string }
): Promise<GuardianSyncResult[]> {
  const links = await db.studentGuardian.findMany({
    where: { studentId },
    select: { guardianId: true },
  });

  const results: GuardianSyncResult[] = [];
  for (const link of links) {
    const res = await syncGuardianLifecycle(db, link.guardianId, options);
    if (res) results.push(res);
  }
  return results;
}

/**
 * Organization-wide reconciliation job.
 * Scans all guardians in an organization and aligns their status with child enrollments.
 */
export async function reconcileAllGuardians(
  organizationId: string,
  actorUserId?: string
): Promise<{ checked: number; updated: number; archived: number; reactivated: number }> {
  const guardians = await prisma.guardian.findMany({
    where: { organizationId },
    select: { id: true },
  });

  let updated = 0;
  let archived = 0;
  let reactivated = 0;

  for (const g of guardians) {
    const res = await syncGuardianLifecycle(prisma, g.id, { actorUserId });
    if (res && res.previousStatus !== res.newStatus) {
      updated++;
      if (res.newStatus === "ARCHIVED") archived++;
      if (res.newStatus === "ACTIVE") reactivated++;
    }
  }

  return { checked: guardians.length, updated, archived, reactivated };
}

