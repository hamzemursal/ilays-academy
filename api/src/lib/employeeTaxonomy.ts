import { ResponsibilityEnum } from "@prisma/client";
import { prisma } from "./prisma.js";

export interface ApprovedPositionDef {
  name: string;
  description: string;
  responsibility: ResponsibilityEnum;
  permissionScope: string;
}

export interface ApprovedDepartmentDef {
  name: string;
  description: string;
  positions: ApprovedPositionDef[];
}

export const APPROVED_EMPLOYEE_DEPARTMENTS: ApprovedDepartmentDef[] = [
  {
    name: "Attendance & Administration",
    description: "Student attendance verification, front-desk reception, records, and office administration",
    positions: [
      {
        name: "Attendance Officer",
        description: "Authorized student attendance recording and verification",
        responsibility: "ATTENDANCE",
        permissionScope: "ATTENDANCE_MANAGEMENT",
      },
      {
        name: "Receptionist",
        description: "Front-desk visitor check-in, parent reception, and call routing",
        responsibility: "RECEPTIONIST",
        permissionScope: "RECEPTION_FRONT_DESK",
      },
      {
        name: "Office Assistant",
        description: "General office support and administrative coordination",
        responsibility: "ADMINISTRATION",
        permissionScope: "OFFICE_ASSISTANCE",
      },
      {
        name: "Records Clerk",
        description: "Filing, archiving, and administrative document indexing",
        responsibility: "ADMINISTRATION",
        permissionScope: "RECORDS_CLERICAL",
      },
      {
        name: "Secretary",
        description: "Executive correspondence, scheduling, and campus office coordination",
        responsibility: "ADMINISTRATION",
        permissionScope: "SECRETARIAL_ADMIN",
      },
    ],
  },
  {
    name: "Accounting & Finance",
    description: "Tuition billing, fee collection, cashiering, and campus accounting operations",
    positions: [
      {
        name: "Accountant",
        description: "General ledger, financial reporting, and campus accounting",
        responsibility: "ACCOUNTING",
        permissionScope: "ACCOUNTING_FULL",
      },
      {
        name: "Fees Collection Officer",
        description: "Student tuition invoicing, fee collection, and payment receipts",
        responsibility: "FINANCE",
        permissionScope: "FEES_COLLECTION",
      },
      {
        name: "Cashier",
        description: "Counter fee receipts and daily cash reconciliation",
        responsibility: "FINANCE",
        permissionScope: "CASHIER_PAYMENTS",
      },
      {
        name: "Finance Assistant",
        description: "Supporting billing reconciliation and financial documentation",
        responsibility: "ACCOUNTING",
        permissionScope: "FINANCE_ASSISTANCE",
      },
    ],
  },
  {
    name: "Security",
    description: "Campus safety, gate monitoring, and visitor access control",
    positions: [
      {
        name: "Security Guard",
        description: "Campus patrol, safety enforcement, and incident reporting",
        responsibility: "GUARD",
        permissionScope: "CAMPUS_SECURITY",
      },
      {
        name: "Gatekeeper",
        description: "Campus gate entry/exit verification and visitor logging",
        responsibility: "GUARD",
        permissionScope: "GATE_ACCESS_CONTROL",
      },
    ],
  },
  {
    name: "Cleaning & Maintenance",
    description: "Campus hygiene, sanitation, and facility upkeep",
    positions: [
      {
        name: "Cleaner",
        description: "Classroom, office, and campus facility cleaning and sanitation",
        responsibility: "CLEANING",
        permissionScope: "FACILITY_CLEANING",
      },
    ],
  },
];

const POSITION_LOOKUP = new Map<string, { department: string; position: ApprovedPositionDef }>();
for (const dept of APPROVED_EMPLOYEE_DEPARTMENTS) {
  for (const pos of dept.positions) {
    POSITION_LOOKUP.set(pos.name.toLowerCase(), { department: dept.name, position: pos });
  }
}

export function resolveApprovedPosition(name?: string | null): { department: string; position: ApprovedPositionDef } | null {
  if (!name) return null;
  const normalized = name.trim().toLowerCase();
  const exact = POSITION_LOOKUP.get(normalized);
  if (exact) return exact;
  // Compatibility aliases for legacy 3-role names
  if (normalized === "attendance") return POSITION_LOOKUP.get("attendance officer") || null;
  if (normalized === "guard") return POSITION_LOOKUP.get("security guard") || null;
  return null;
}

export async function ensureEmployeeTaxonomy(orgId: string) {
  const approvedDeptNames = APPROVED_EMPLOYEE_DEPARTMENTS.map((d) => d.name);
  const approvedPosNames = APPROVED_EMPLOYEE_DEPARTMENTS.flatMap((d) => d.positions.map((p) => p.name));

  // Deactivate any non-approved legacy departments or positions without deleting historical records
  await prisma.staffCategory.updateMany({
    where: { organizationId: orgId, name: { notIn: approvedDeptNames } },
    data: { isActive: false },
  });

  await prisma.jobPosition.updateMany({
    where: { organizationId: orgId, name: { notIn: approvedPosNames } },
    data: { isActive: false },
  });

  const result = [];
  for (const deptDef of APPROVED_EMPLOYEE_DEPARTMENTS) {
    const dept = await prisma.staffCategory.upsert({
      where: { organizationId_name: { organizationId: orgId, name: deptDef.name } },
      create: {
        organizationId: orgId,
        name: deptDef.name,
        description: deptDef.description,
        isActive: true,
      },
      update: {
        description: deptDef.description,
        isActive: true,
      },
    });

    const positions = [];
    for (const posDef of deptDef.positions) {
      const pos = await prisma.jobPosition.upsert({
        where: { categoryId_name: { categoryId: dept.id, name: posDef.name } },
        create: {
          organizationId: orgId,
          categoryId: dept.id,
          name: posDef.name,
          description: posDef.description,
          permissionScope: posDef.permissionScope,
          isActive: true,
        },
        update: {
          description: posDef.description,
          permissionScope: posDef.permissionScope,
          isActive: true,
        },
      });
      positions.push({
        ...pos,
        responsibility: posDef.responsibility,
      });
    }

    result.push({
      ...dept,
      positions,
    });
  }

  return result;
}
