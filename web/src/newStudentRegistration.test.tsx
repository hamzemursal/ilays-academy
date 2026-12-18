import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { NewStudentRegistrationForm } from "./components/NewStudentRegistrationForm";

const mockApi = vi.fn();

vi.mock("./lib/api", () => ({
  api: (...args: any[]) => mockApi(...args),
}));

describe("NewStudentRegistrationForm (Phase 3)", () => {
  beforeEach(() => {
    mockApi.mockReset();
    mockApi.mockImplementation(async (path: string) => {
      if (path === "/api/v1/previous-schools") return [];
      if (path === "/api/v1/placement") {
        return [
          {
            id: "ay1",
            name: "2026/2027",
            isCurrent: true,
            startDate: "2026-08-01T00:00:00.000Z",
            endDate: "2027-06-30T00:00:00.000Z",
            classes: [
              {
                id: "c1",
                level: "CLASS_5",
                label: "Class 5",
                sections: [{ id: "sec1", name: "A", studentsCount: 12 }],
              },
            ],
          },
        ];
      }
      if (path === "/api/v1/student-drafts") return { drafts: [] };
      if (path.startsWith("/api/v1/placement/fee-preview")) {
        return {
          configured: true,
          source: "CLASS_DEFAULT",
          monthlyFee: 50,
          admissionFee: 25,
          chargeAdmissionMonth: true,
          chargeableMonths: ["SEPTEMBER", "OCTOBER", "NOVEMBER"],
          dueDayOfMonth: 5,
          admissionMonthLabel: "September 2026",
          isAdmissionMonthBilled: true,
          requiresApproval: false,
          initialSchedule: [
            {
              monthKey: "SEPTEMBER",
              billingMonthLabel: "September 2026",
              dueDate: "2026-09-05T00:00:00.000Z",
              baseAmount: 50,
              discountAmount: 0,
              effectiveAmount: 50,
              precedenceSource: "CLASS_DEFAULT",
            },
            {
              monthKey: "OCTOBER",
              billingMonthLabel: "October 2026",
              dueDate: "2026-10-05T00:00:00.000Z",
              baseAmount: 50,
              discountAmount: 0,
              effectiveAmount: 50,
              precedenceSource: "CLASS_DEFAULT",
            },
          ],
          initialTuitionTotal: 100,
          approvedSchedule: [],
          approvedTuitionTotal: 100,
        };
      }
      return {};
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders all 6 sections, loads live fee preview, supports partial first-month payment and View & Review modal", async () => {
    render(
      <MemoryRouter>
        <NewStudentRegistrationForm />
      </MemoryRouter>,
    );

    expect(screen.getByText("Student Information")).toBeTruthy();
    expect(screen.getByText("Academic Placement")).toBeTruthy();
    expect(screen.getByText("Parent & Guardians")).toBeTruthy();
    expect(screen.getByText("Fees & Admission")).toBeTruthy();
    expect(screen.getByText("Previous School & Additional Notes")).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByText("Class 5")).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText(/Class \/ Form/i), { target: { value: "c1" } });
    fireEvent.change(screen.getByLabelText(/^Section/i), { target: { value: "sec1" } });

    await waitFor(() => {
      expect(screen.getAllByText("$50/mo").length).toBeGreaterThan(0);
      expect(screen.getAllByText("$25").length).toBeGreaterThan(0);
    });

    // Select Partial Payment for first-month tuition ($20 of $50 -> $30 remaining)
    fireEvent.change(screen.getByLabelText(/First-Month Payment Collection/i), {
      target: { value: "PARTIAL_NOW" },
    });
    fireEvent.change(screen.getByLabelText(/Amount Received \(USD\)/i), {
      target: { value: "20" },
    });

    expect(screen.getByText("$30")).toBeTruthy();

    // Fill required fields and open View & Review modal (without submitting)
    fireEvent.change(screen.getByPlaceholderText("Enter first name"), { target: { value: "Amina" } });
    fireEvent.change(screen.getByPlaceholderText("Enter father's name"), { target: { value: "Hassan" } });
    fireEvent.change(screen.getByPlaceholderText("Enter grandfather's name"), { target: { value: "Ali" } });
    fireEvent.change(screen.getByLabelText(/^Gender/i), { target: { value: "FEMALE" } });
    fireEvent.change(screen.getByLabelText(/Date of Birth/i), { target: { value: "2014-05-01" } });

    fireEvent.click(screen.getByRole("button", { name: /View & Review/i }));
    await waitFor(() => {
      expect(screen.getByText("Review Student Registration")).toBeTruthy();
      expect(screen.getByRole("button", { name: /Confirm & Create Student/i })).toBeTruthy();
    });
  });
});
