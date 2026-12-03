import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../middleware/error.js";

export const schoolSettingsRouter = Router();

async function adminSchool(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      school: {
        include: {
          organization: true,
        },
      },
    },
  });
  if (!user?.school?.isActive) {
    throw new HttpError(403, "You are not currently assigned to an active school branch.");
  }
  return { user, school: user.school, organization: user.school.organization };
}

function calculateTenure(startDate: Date) {
  const now = new Date();
  const diffTime = Math.abs(now.getTime() - startDate.getTime());
  const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
  
  let years = now.getFullYear() - startDate.getFullYear();
  let months = now.getMonth() - startDate.getMonth();
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  
  let label = "";
  if (years > 0 && months > 0) {
    label = `${years} ${years === 1 ? "Year" : "Years"}, ${months} ${months === 1 ? "Month" : "Months"}`;
  } else if (years > 0) {
    label = `${years} ${years === 1 ? "Year" : "Years"}`;
  } else if (months > 0) {
    label = `${months} ${months === 1 ? "Month" : "Months"}`;
  } else {
    label = `${diffDays} ${diffDays === 1 ? "Day" : "Days"}`;
  }

  return {
    years,
    months,
    totalDays: diffDays,
    label,
  };
}

// GET BRANCH SETTINGS, ILAYS ACADEMY OVERVIEW, AND ADMIN EMPLOYMENT PROFILE
schoolSettingsRouter.get("/school/settings", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const { user, school, organization } = await adminSchool(req.authUser!.id);

    // 1. Fetch School Admin details & active assignment
    const schoolAdmin = await prisma.schoolAdmin.findFirst({
      where: { userId: user.id },
      include: {
        employee: true,
        branches: {
          where: { schoolId: school.id, status: "ACTIVE" },
          take: 1,
        },
        salaryContracts: {
          where: { schoolId: school.id, status: "ACTIVE" },
          orderBy: { startDate: "desc" },
          take: 1,
        },
      },
    });

    const activeAssignment = schoolAdmin?.branches[0] || null;
    const activeSalary = schoolAdmin?.salaryContracts[0] || null;

    // 2. Counts for branch overview
    const [studentsCount, teachersCount, staffCount] = await Promise.all([
      prisma.enrollment.count({ where: { schoolId: school.id, status: "ACTIVE" } }),
      prisma.teacherSchool.count({ where: { schoolId: school.id, status: "ACTIVE" } }),
      prisma.staffEmployment.count({ where: { schoolId: school.id, status: "ACTIVE" } }),
    ]);

    // 3. Operational Tenure Calculation
    const branchTenure = calculateTenure(school.createdAt);
    const orgFoundedYear = (organization as any).foundedYear || 2012;
    const orgYearsExcellence = Math.max(1, new Date().getFullYear() - orgFoundedYear);

    res.json({
      school: {
        id: school.id,
        publicId: school.publicId,
        name: school.name,
        code: school.code,
        type: school.type,
        address: school.address ?? "",
        contactPhone: school.contactPhone ?? "",
        contactEmail: school.contactEmail ?? "",
        createdAt: school.createdAt,
        primaryColor: school.primaryColor,
        accentColor: school.accentColor,
        operatingTenure: {
          ...branchTenure,
          establishedDateFormatted: school.createdAt.toLocaleDateString("en-US", {
            year: "numeric",
            month: "long",
            day: "numeric",
          }),
        },
        counts: {
          students: studentsCount,
          teachers: teachersCount,
          staff: staffCount,
        },
      },
      organization: {
        id: organization.id,
        name: organization.name,
        motto: (organization as any).motto || "Knowledge, Integrity, and Excellence",
        description: (organization as any).description || "Ilays Academy is a leading educational institution committed to academic excellence, leadership development, and character building across all its campuses.",
        foundedYear: orgFoundedYear,
        descriptionFont: (organization as any).descriptionFont || "sans",
        descriptionColor: (organization as any).descriptionColor || "blue",
        yearsOfExcellence: orgYearsExcellence,
      },
      admin: {
        id: schoolAdmin?.id || "",
        publicId: schoolAdmin?.publicId || "ADM-PENDING",
        name: `${user.firstName} ${user.lastName}`,
        firstName: user.firstName,
        middleName: schoolAdmin?.employee?.middleName || null,
        lastName: user.lastName,
        email: user.email,
        phone: user.phone || schoolAdmin?.employee?.phone || "",
        photoUrl: user.photoUrl || schoolAdmin?.employee?.photoUrl || null,
        dateOfBirth: schoolAdmin?.employee?.dateOfBirth ? schoolAdmin.employee.dateOfBirth.toISOString().slice(0, 10) : null,
        nationalId: schoolAdmin?.employee?.nationalId || null,
        address: schoolAdmin?.employee?.address || null,
        joinedAt: schoolAdmin?.joinedAt ? schoolAdmin.joinedAt.toISOString().slice(0, 10) : null,
        appointmentDate: schoolAdmin?.appointmentDate ? schoolAdmin.appointmentDate.toISOString().slice(0, 10) : null,
        assignedAt: activeAssignment?.assignedAt ? activeAssignment.assignedAt.toISOString().slice(0, 10) : null,
        description: (schoolAdmin as any)?.description || null,
        salaryContract: activeSalary ? {
          baseSalary: activeSalary.baseSalary,
          currency: activeSalary.currency,
          payFrequency: activeSalary.payFrequency,
          startDate: activeSalary.startDate ? activeSalary.startDate.toISOString().slice(0, 10) : null,
          jobType: activeSalary.jobType,
        } : null,
      },
    });
  } catch (error) {
    next(error);
  }
});

// INSTITUTIONAL ADDRESS UPDATE (BRANCH LEVEL)
schoolSettingsRouter.patch("/school/settings", requireAuth, requireRole("SCHOOL_ADMIN"), async (req, res, next) => {
  try {
    const { school } = await adminSchool(req.authUser!.id);
    const body = z.object({ address: z.string().trim().min(3).max(300) }).safeParse(req.body);
    if (!body.success) throw new HttpError(400, "Enter the school address.");
    await prisma.school.update({ where: { id: school.id }, data: { address: body.data.address } });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

// SCHOOL ADMIN CANNOT EDIT PROFILE DETAILS (EXCLUSIVELY MANAGED BY SUPER ADMIN)
// Only photo upload is allowed via POST /api/v1/profile/photo
schoolSettingsRouter.patch("/school/settings/profile", requireAuth, requireRole("SCHOOL_ADMIN"), async (_req, _res, next) => {
  next(
    new HttpError(
      403,
      "School Administrator profile details and salary are managed exclusively by Super Admin. You can only update your profile photo."
    )
  );
});
