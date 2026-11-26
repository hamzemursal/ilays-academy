import { prisma } from "./prisma.js";
import { HttpError } from "../middleware/error.js";
import type { School } from "@prisma/client";

/**
 * Validates that an authenticated user has authorized access to a school / branch.
 * For SCHOOL_ADMIN: strictly validates against active AdminSchool relationships.
 * For SUPER_ADMIN: grants access to any active organization branch.
 *
 * @param userId - The user's ID from req.authUser.id
 * @param targetSchoolId - Optional explicit school ID from params/body; defaults to user.schoolId
 * @returns The authorized School record
 * @throws HttpError 401/403/404 if unauthorized or inactive
 */
export async function assertAdminBranchAccess(
  userId: string,
  targetSchoolId?: string | null
): Promise<School> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { school: true },
  });

  if (!user || user.status !== "ACTIVE") {
    throw new HttpError(401, "Authentication is required.");
  }

  // SUPER_ADMIN has organization-wide administrative authority
  if (user.role === "SUPER_ADMIN") {
    const schoolId = targetSchoolId || user.schoolId;
    if (!schoolId) {
      throw new HttpError(400, "School context is required.");
    }
    const school = await prisma.school.findUnique({ where: { id: schoolId } });
    if (!school || !school.isActive) {
      throw new HttpError(404, "Branch not found or inactive.");
    }
    return school;
  }

  // SCHOOL_ADMIN must have an active AdminSchool assignment
  if (user.role === "SCHOOL_ADMIN") {
    const schoolId = targetSchoolId || user.schoolId;
    if (!schoolId) {
      throw new HttpError(403, "No branch assigned to this admin account.");
    }

    const school = await prisma.school.findUnique({ where: { id: schoolId } });
    if (!school || !school.isActive) {
      throw new HttpError(404, "Branch not found or inactive.");
    }

    // Verify through the official AdminSchool relation (source of truth)
    const adminRecord = await prisma.schoolAdmin.findFirst({
      where: { userId: user.id, status: "ACTIVE" },
      include: {
        branches: {
          where: { schoolId: school.id, status: "ACTIVE" },
        },
      },
    });

    if (!adminRecord || adminRecord.branches.length === 0) {
      throw new HttpError(403, "You are not authorized to access this branch.");
    }

    return school;
  }

  throw new HttpError(403, "Access restricted to authorized school administrators.");
}

/**
 * Returns all active branches assigned to a School Admin.
 */
export async function getActiveAdminBranches(userId: string): Promise<School[]> {
  const adminRecord = await prisma.schoolAdmin.findFirst({
    where: { userId, status: "ACTIVE" },
    include: {
      branches: {
        where: { status: "ACTIVE", school: { isActive: true } },
        include: { school: true },
      },
    },
  });

  return adminRecord ? adminRecord.branches.map((b) => b.school) : [];
}

