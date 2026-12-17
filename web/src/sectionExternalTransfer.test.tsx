import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { SectionPage } from "./pages/AcademicPages";

const mockApi = vi.fn();

vi.mock("./lib/api", () => ({
  api: (...args: any[]) => mockApi(...args),
}));

vi.mock("./components/ClassSectionFeeWidgets", () => ({
  ClassFeeOverviewCard: () => <div>ClassFeeOverviewCard</div>,
  SectionFeeOverviewPanel: () => <div>SectionFeeOverviewPanel</div>,
}));

vi.mock("./components/Common", () => ({
  Avatar: ({ name }: { name: string }) => <div>{name[0]}</div>,
  LoadingCard: ({ label }: { label: string }) => <div>{label}</div>,
  ErrorBanner: ({ message }: { message: string }) => <div>{message}</div>,
  EmptyState: ({ title }: { title: string }) => <div>{title}</div>,
  ConfirmDialog: () => null,
}));

const sectionPayload = {
  id: "sec-1",
  name: "A",
  label: "Class 3 · Section A",
  classLabel: "Class 3",
  classGroupId: "cg-1",
  academicYear: { id: "ay-1", name: "2026/2027", isCurrent: true },
  isHistorical: false,
  readOnly: false,
  totals: {
    students: 1,
    activeStudents: 1,
    transferredOutStudents: 1,
    totalHistorical: 3,
    teachers: 0,
    subjects: 0,
    attendanceRate: 95,
    annualAverage: 82,
  },
  students: [
    {
      id: "st-active",
      enrollmentId: "enr-1",
      permanentId: "STU-26-P-000101",
      name: "Amina Hassan Ali",
      gender: "FEMALE",
      photoUrl: null,
      rollNumber: 1,
      studentNumber: "SN-1",
      parent: "Hassan Ali",
      enrollmentStatus: "ACTIVE",
      status: "ACTIVE",
      isExternalTransfer: false,
      externalTransfer: null,
      term1Average: 85,
      term2Average: 88,
      annualAverage: 86.5,
    },
    {
      id: "st-ext",
      enrollmentId: "enr-2",
      permanentId: "STU-26-P-000102",
      name: "Khadra Omar Nur",
      gender: "FEMALE",
      photoUrl: null,
      rollNumber: 2,
      studentNumber: "SN-2",
      parent: "Omar Nur",
      enrollmentStatus: "TRANSFERRED",
      status: "TRANSFERRED",
      isExternalTransfer: true,
      externalTransfer: {
        transferDate: "2026-10-15T10:30:00.000Z",
        destinationSchoolName: "Al-Nour Academy",
        certificateNumber: "TC-BAARAAN-00099",
      },
      term1Average: 72,
      term2Average: null,
      annualAverage: 72,
    },
    {
      id: "st-int",
      enrollmentId: "enr-3",
      permanentId: "STU-26-P-000103",
      name: "Yusuf Farah Abdi",
      gender: "MALE",
      photoUrl: null,
      rollNumber: 3,
      studentNumber: "SN-3",
      parent: "Farah Abdi",
      enrollmentStatus: "TRANSFERRED",
      status: "TRANSFERRED",
      isExternalTransfer: false,
      externalTransfer: null,
      term1Average: 70,
      term2Average: null,
      annualAverage: 70,
    },
  ],
  teachers: [],
  subjects: [],
  availableSubjects: [],
  examinations: [],
  documents: [],
};

describe("SectionDetailPage External Transfer History", () => {
  beforeEach(() => {
    mockApi.mockReset();
    mockApi.mockImplementation((url: string) => {
      if (url.startsWith("/api/v1/sections/")) return Promise.resolve(sectionPayload);
      if (url.startsWith("/api/v1/teachers")) return Promise.resolve([]);
      if (url.startsWith("/api/v1/timetables")) return Promise.resolve({ slots: [] });
      return Promise.resolve({});
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("defaults to Active filter, switches to Transferred Out and All Students, and excludes internal transfers from TRANSFERRED OUT", async () => {
    render(
      <MemoryRouter initialEntries={["/school/sections/sec-1"]}>
        <Routes>
          <Route path="/school/sections/:sectionId" element={<SectionPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Amina Hassan Ali")).toBeTruthy();
    });

    // Default Active filter excludes externally & internally transferred students
    expect(screen.queryByText("Khadra Omar Nur")).toBeNull();
    expect(screen.queryByText("Yusuf Farah Abdi")).toBeNull();
    expect(screen.getByText(/1 transferred out/i)).toBeTruthy();

    // Switch to Transferred Out
    fireEvent.click(screen.getByRole("button", { name: /Transferred Out \(1\)/i }));
    expect(screen.getByText("Khadra Omar Nur")).toBeTruthy();
    expect(screen.getByText("TRANSFERRED OUT")).toBeTruthy();
    expect(screen.getByText(/To: Al-Nour Academy/i)).toBeTruthy();
    expect(screen.queryByText("Amina Hassan Ali")).toBeNull();
    expect(screen.queryByText("Yusuf Farah Abdi")).toBeNull();

    // Switch to All Students
    fireEvent.click(screen.getByRole("button", { name: /All Students \(3\)/i }));
    expect(screen.getByText("Amina Hassan Ali")).toBeTruthy();
    expect(screen.getByText("Khadra Omar Nur")).toBeTruthy();
    expect(screen.getByText("Yusuf Farah Abdi")).toBeTruthy();
    // Only 1 TRANSFERRED OUT badge (Khadra), Yusuf keeps TRANSFERRED
    expect(screen.getAllByText("TRANSFERRED OUT")).toHaveLength(1);
    expect(screen.getByText("TRANSFERRED")).toBeTruthy();
  });

  it("defaults to All Students on historical/previous year sections so PROMOTED and TRANSFERRED OUT students appear immediately", async () => {
    mockApi.mockImplementation((url: string) => {
      if (url.startsWith("/api/v1/sections/")) {
        return Promise.resolve({
          ...sectionPayload,
          isHistorical: true,
          totals: {
            students: 0,
            activeStudents: 0,
            transferredOutStudents: 1,
            totalHistorical: 2,
            teachers: 0,
            subjects: 0,
            attendanceRate: 95,
            annualAverage: 82,
          },
          students: [
            {
              ...sectionPayload.students[0],
              enrollmentStatus: "PROMOTED",
              status: "PROMOTED",
            },
            sectionPayload.students[1],
          ],
        });
      }
      if (url.startsWith("/api/v1/teachers")) return Promise.resolve([]);
      if (url.startsWith("/api/v1/timetables")) return Promise.resolve({ slots: [] });
      return Promise.resolve({});
    });

    render(
      <MemoryRouter initialEntries={["/school/sections/sec-hist"]}>
        <Routes>
          <Route path="/school/sections/:sectionId" element={<SectionPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Amina Hassan Ali")).toBeTruthy();
      expect(screen.getByText("Khadra Omar Nur")).toBeTruthy();
    });
    expect(screen.getByText("PROMOTED")).toBeTruthy();
    expect(screen.getByText("TRANSFERRED OUT")).toBeTruthy();
  });
});
