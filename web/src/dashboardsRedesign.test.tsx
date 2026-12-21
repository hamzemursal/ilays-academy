import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { AcademicExcellencePanel } from "./components/AcademicExcellencePanel";
import { SuperAdminCommandCenter } from "./components/SuperAdminCommandCenter";
import { BranchCommandDashboard } from "./components/BranchCommandDashboard";

vi.mock("./lib/api", () => ({
  api: vi.fn(async (url: string) => {
    if (url.startsWith("/api/v1/dashboard/superadmin/analytics")) {
      return {
        scope: "ORGANIZATION",
        filters: { academicYearName: null, branchId: null, period: "MONTHLY" },
        filterOptions: {
          academicYears: ["2025-2026"],
          branches: [
            { id: "b1", name: "Main Campus", code: "MC", isActive: true },
            { id: "b2", name: "North Campus", code: "NC", isActive: true },
          ],
        },
        summary: {
          students: { total: 120, active: 108, inactive: 12, activePct: 90, inactivePct: 10 },
          branches: { total: 2, active: 2, inactive: 0, activePct: 100 },
          teachersAndStaff: { totalTeachers: 15, activeTeachers: 14, inactiveTeachers: 1, totalEmployees: 22, activeStaff: 7 },
          parents: { total: 80, linked: 72, linkedPct: 90 },
        },
        financial: {
          totals: { expectedUsd: 5000, collectedUsd: 4000, outstandingUsd: 1000, waivedUsd: 200, reversedUsd: 50, cancelledCount: 1, collectionRate: 80 },
          trends: [{ label: "Sep 2025", expectedUsd: 5000, collectedUsd: 4000, outstandingUsd: 1000, collectionRate: 80 }],
          paymentMethods: [
            { method: "CASH", amountUsd: 2500, count: 10, percentage: 62.5 },
            { method: "ZAAD", amountUsd: 1500, count: 6, percentage: 37.5 },
            { method: "EDAHAB", amountUsd: 0, count: 0, percentage: 0 },
            { method: "SAHAL", amountUsd: 0, count: 0, percentage: 0 },
            { method: "BANK_TRANSFER", amountUsd: 0, count: 0, percentage: 0 },
            { method: "OTHER", amountUsd: 0, count: 0, percentage: 0 },
          ],
          discountsAndFreeEducation: { approvedDiscountsCount: 2, approvedDiscountsUsd: 150, approvedFreeEducationCount: 1, pendingRequests: 1 },
          reversals: { totalRequests: 1, approvedCount: 1, pendingCount: 0, approvedUsd: 50 },
        },
        studentAnalytics: {
          enrollmentGrowth: [{ label: "2025-2026", count: 120 }],
          transfersCount: 3,
          alumniCount: 10,
          distributionByBranch: [
            { schoolId: "b1", schoolName: "Main Campus", activeStudents: 70 },
            { schoolId: "b2", schoolName: "North Campus", activeStudents: 38 },
          ],
        },
        branchAnalytics: [
          { schoolId: "b1", schoolName: "Main Campus", schoolCode: "MC", isActive: true, activeStudents: 70, expectedUsd: 3000, collectedUsd: 2500, outstandingUsd: 500, collectionRate: 83.3 },
          { schoolId: "b2", schoolName: "North Campus", schoolCode: "NC", isActive: true, activeStudents: 38, expectedUsd: 2000, collectedUsd: 1500, outstandingUsd: 500, collectionRate: 75 },
        ],
        staffAndPayroll: {
          salariesPaidUsd: 3200,
          salariesPendingUsd: 400,
          trends: [{ period: "2025-09", paidUsd: 3200, pendingUsd: 400 }],
        },
        pendingActions: { discountRequests: [], freeEducationRequests: [], reversalRequests: [] },
        recentActivity: [],
      };
    }

    if (url.startsWith("/api/v1/dashboard/school/analytics")) {
      return {
        scope: "BRANCH",
        schoolId: "b1",
        filters: { academicYearId: null, period: "MONTHLY" },
        filterOptions: { academicYears: [{ id: "ay1", name: "2025-2026", isCurrent: true }] },
        summary: {
          students: { total: 70, active: 65, inactive: 5, activePct: 92.9, inactivePct: 7.1 },
          academic: { classesCount: 4, sectionsCount: 8 },
        },
        financial: {
          totals: { expectedUsd: 3000, collectedUsd: 2500, outstandingUsd: 500, waivedUsd: 100, reversedUsd: 0, cancelledCount: 0, collectionRate: 83.3 },
          trends: [{ label: "Sep 2025", expectedUsd: 3000, collectedUsd: 2500, outstandingUsd: 500, collectionRate: 83.3 }],
          paymentMethods: [
            { method: "CASH", amountUsd: 2500, count: 10, percentage: 100 },
            { method: "ZAAD", amountUsd: 0, count: 0, percentage: 0 },
            { method: "EDAHAB", amountUsd: 0, count: 0, percentage: 0 },
            { method: "SAHAL", amountUsd: 0, count: 0, percentage: 0 },
            { method: "BANK_TRANSFER", amountUsd: 0, count: 0, percentage: 0 },
            { method: "OTHER", amountUsd: 0, count: 0, percentage: 0 },
          ],
          byClass: [{ classId: "c1", className: "Form 1", expectedUsd: 3000, collectedUsd: 2500, outstandingUsd: 500, collectionRate: 83.3 }],
          discountsAndFreeEducation: { approvedDiscountsCount: 1, approvedDiscountsUsd: 100, approvedFreeEducationCount: 0, pendingRequests: 0 },
          reversals: { totalRequests: 0, approvedCount: 0, pendingCount: 0, approvedUsd: 0 },
        },
        studentAnalytics: {
          enrollmentTrends: [{ label: "2025-2026", count: 70 }],
          transfersIn: 1,
          transfersOut: 0,
          byClass: [{ classId: "c1", className: "Form 1", count: 70 }],
          bySection: [{ sectionId: "s1", label: "Form 1 - Sec A", count: 35 }],
        },
        pendingActions: { discountRequests: [], freeEducationRequests: [] },
        recentActivity: [],
      };
    }

    if (url.includes("/academic-excellence") || url.includes("/top-achievers")) {
      return {
        scope: url.includes("superadmin") ? "ORGANIZATION" : url.includes("sections") ? "SECTION" : "BRANCH",
        period: url.includes("FULL_YEAR") ? "FULL_YEAR" : "TERM_1",
        selectedAcademicYear: "2025-2026",
        twoTermPublishingRequired: url.includes("FULL_YEAR"),
        summary: {
          eligibleStudentsCount: 2,
          totalClasses: 1,
          totalSections: 1,
          highestAverage: 96.5,
          overallAverage: 92.25,
          topSection: {
            rank: 1,
            sectionId: "s1",
            sectionName: "A",
            classGroupId: "c1",
            classLabel: "Form 1",
            schoolId: "b1",
            branchName: "Main Campus",
            branchCode: "MC",
            academicYearId: "ay1",
            academicYearName: "2025-2026",
            eligibleStudentsCount: 2,
            sectionAverage: 92.25,
          },
        },
        topAchievers: url.includes("FULL_YEAR")
          ? []
          : [
              {
                rank: 1,
                studentId: "st1",
                enrollmentId: "e1",
                permanentId: "STU-001",
                studentName: "Hodan Ali",
                photoUrl: null,
                schoolId: "b1",
                branchName: "Main Campus",
                branchCode: "MC",
                academicYearId: "ay1",
                academicYearName: "2025-2026",
                classGroupId: "c1",
                classLabel: "Form 1",
                sectionId: "s1",
                sectionName: "A",
                average: 96.5,
                status: "final",
                term1Average: 96.5,
                term2Average: null,
              },
            ],
        allAchievers: [],
        totalAchieversCount: url.includes("FULL_YEAR") ? 0 : 1,
        topSections: [
          {
            rank: 1,
            sectionId: "s1",
            sectionName: "A",
            classGroupId: "c1",
            classLabel: "Form 1",
            schoolId: "b1",
            branchName: "Main Campus",
            branchCode: "MC",
            academicYearId: "ay1",
            academicYearName: "2025-2026",
            eligibleStudentsCount: 2,
            sectionAverage: 92.25,
          },
        ],
        allSections: [],
        totalSectionsCount: 1,
        filterOptions: {
          academicYears: [{ id: "2025-2026", name: "2025-2026" }],
          branches: [{ id: "b1", name: "Main Campus", code: "MC", isActive: true }],
          classes: [{ level: "FORM_1", label: "Form 1" }],
        },
      };
    }

    throw new Error(`Unexpected API call: ${url}`);
  }),
}));

describe("Redesigned Super Admin & Branch Dashboards", () => {
  it("renders Super Admin Command Center without branch management cards", async () => {
    render(
      <MemoryRouter>
        <SuperAdminCommandCenter />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Executive Overview & Network Analytics/i)).toBeTruthy();
    });
    expect(screen.getByText(/Organization Financial Analytics/i)).toBeTruthy();
    expect(screen.getByText(/Branch Financial Comparison/i)).toBeTruthy();
    expect(screen.queryByText(/Add New Campus/i)).toBeNull();
    expect(screen.queryByText(/Ilays Academy Branches/i)).toBeNull();
  });

  it("renders Branch Dashboard strictly scoped to its branch without branch selector", async () => {
    render(
      <MemoryRouter>
        <BranchCommandDashboard
          baseData={{
            school: { id: "b1", name: "Main Campus", code: "MC", type: "PRIMARY_AND_SECONDARY" },
            academicYear: "2025-2026",
            students: 70,
            activeEnrollments: 65,
            newAdmissionsThisYear: 15,
            teachers: 8,
            staff: 3,
            parents: 45,
            exams: 2,
            attendanceRate: 94,
            pendingTransfers: 1,
          }}
        />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Branch Overview & Campus Analytics/i)).toBeTruthy();
    });
    expect(screen.getByText(/Branch Financial Analytics/i)).toBeTruthy();
    expect(screen.getByText(/Student Distribution by Class/i)).toBeTruthy();
    expect(screen.queryByText(/All Branches/i)).toBeNull();
    expect(screen.queryByText(/Organization Command Center/i)).toBeNull();
  });

  it("renders Organization Academic Excellence with Top Achievers and Top Performing Sections", async () => {
    render(
      <MemoryRouter>
        <AcademicExcellencePanel scope="ORGANIZATION" />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Hodan Ali/i)).toBeTruthy();
    });
    expect(screen.getByText(/Top Performing Sections/i)).toBeTruthy();
    expect(screen.getByText(/96.50%/i)).toBeTruthy();
  });
});
