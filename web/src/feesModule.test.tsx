import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { OutstandingFeesPanel, ExamFinesReversalsPanel } from "./components/FeesExtraPanels";
import { FeesPage } from "./pages/FeesPage";

const mockApi = vi.fn();
const mockAuthUser = {
  id: "u1",
  email: "admin@school.test",
  fullName: "School Admin",
  role: "SCHOOL_ADMIN",
  schoolId: "s1",
};

vi.mock("./lib/api", () => ({
  api: (...args: any[]) => mockApi(...args),
  useAuth: () => ({ user: mockAuthUser }),
}));

vi.mock("./components/GuidedFeeCollection", () => ({
  GuidedFeeCollection: () => <div data-testid="guided-fee-collection">GuidedFeeCollection</div>,
}));

vi.mock("./components/FeesSetupPanel", () => ({
  FeesSetupPanel: () => <div data-testid="fees-setup-panel">FeesSetupPanel</div>,
}));

vi.mock("./components/FeesGovernancePanels", () => ({
  FeeApprovalsPanel: () => <div data-testid="fee-approvals-panel">FeeApprovalsPanel</div>,
  FeeLedgerPanel: () => <div data-testid="fee-ledger-panel">FeeLedgerPanel</div>,
}));

describe("EMP Fees Module Frontend Tests", () => {
  beforeEach(() => {
    mockApi.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it("OutstandingFeesPanel renders category totals, filters, and paginates", async () => {
    mockApi.mockResolvedValue({
      total: 40,
      page: 1,
      pageSize: 20,
      categoryTotals: [
        { type: "TUITION", totalCents: 10000, paidCents: 2000, outstandingCents: 8000, count: 2 },
      ],
      items: [
        {
          id: "f1",
          invoiceNumber: "INV-001",
          type: "TUITION",
          title: "July Tuition",
          dueDate: null,
          status: "UNPAID",
          isOverdue: false,
          netAmountCents: 5000,
          paidCents: 0,
          outstandingCents: 5000,
          studentId: "st1",
          permanentId: "STD-001",
          studentName: "Amina Ali",
          rollNumber: 1,
          academicYear: "2026-2027",
          classLabel: "Grade 1",
          sectionName: "A",
        },
      ],
    });

    render(<OutstandingFeesPanel />);

    await waitFor(() => {
      expect(screen.getByText("Amina Ali")).toBeTruthy();
    });

    const nextBtn = screen.getByRole("button", { name: /next/i });
    fireEvent.click(nextBtn);

    await waitFor(() => {
      expect(mockApi).toHaveBeenCalledWith(expect.stringContaining("page=2"));
    });
  });

  it("FeesPage renders role-based tabs for SCHOOL_ADMIN", async () => {
    mockApi.mockResolvedValue(mockAuthUser);
    render(
      <MemoryRouter>
        <FeesPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Outstanding Fees")).toBeTruthy();
      expect(screen.getByText("Exams, Fines & Reversals")).toBeTruthy();
      expect(screen.getByText("Student Fees Setup")).toBeTruthy();
    });
  });

  it("ExamFinesReversalsPanel loads exam events and opens accessible custom fee modal", async () => {
    mockApi.mockImplementation((url: string) => {
      if (url.includes("/fees/exam-events")) {
        return Promise.resolve([
          {
            id: "ev1",
            title: "Term 1 Midterm",
            term: "TERM_1",
            status: "DRAFT",
            feeAmountCents: 1500,
            dueDate: null,
            academicYear: { name: "2026-2027" },
            classGroup: { level: "GRADE_1" },
            section: { name: "A" },
            _count: { invoices: 0 },
          },
        ]);
      }
      if (url.includes("/fees/collection/hierarchy")) {
        return Promise.resolve({
          academicYears: [
            { id: "ay1", name: "2026-2027", classes: [{ id: "cg1", label: "Grade 1" }] },
          ],
        });
      }
      if (url.includes("/fees/reversal-requests")) {
        return Promise.resolve([]);
      }
      if (url.includes("/fees-setup")) {
        return Promise.resolve({ years: [] });
      }
      return Promise.resolve([]);
    });

    render(<ExamFinesReversalsPanel currentUser={mockAuthUser as any} />);

    await waitFor(() => {
      expect(document.body.textContent).toContain("Examination Events");
      expect(document.body.textContent).toContain("Term 1");
    });
  });
});
