import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { FineManagementPanel } from "./components/FineManagementPanel";
import { NotificationBell } from "./components/NotificationBell";

const mockApi = vi.fn();
const mockUser = {
  id: "u-admin",
  email: "admin@school.test",
  firstName: "School",
  lastName: "Admin",
  role: "SCHOOL_ADMIN",
  schoolId: "s1",
};

vi.mock("./lib/api", () => ({
  api: (...args: any[]) => mockApi(...args),
}));

describe("FineManagementPanel & NotificationBell Frontend Tests", () => {
  beforeEach(() => {
    mockApi.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders FineManagementPanel KPI cards and fine rows", async () => {
    mockApi.mockImplementation((url: string) => {
      if (url === "/api/v1/auth/me") return Promise.resolve(mockUser);
      if (url.startsWith("/api/v1/fees/collection/hierarchy")) {
        return Promise.resolve({ academicYears: [] });
      }
      if (url.startsWith("/api/v1/fees/fines")) {
        return Promise.resolve({
          total: 1,
          page: 1,
          summary: {
            totalFines: 1,
            totalFineAmountCents: 1500,
            collectedAmountCents: 500,
            outstandingAmountCents: 1000,
            cancelledFinesCount: 0,
            cancelledAmountCents: 0,
            refundedAmountCents: 0,
          },
          items: [
            {
              id: "fine-1",
              invoiceNumber: "INV-001",
              title: "Repeated Lateness",
              fineCategory: "REPEATED_LATENESS",
              fineCategoryLabel: "Repeated Lateness",
              fineReason: "Late 4 times",
              fineIncidentDate: null,
              dueDate: null,
              status: "PARTIALLY_PAID",
              netAmountCents: 1500,
              paidCents: 500,
              outstandingCents: 1000,
              refundedCents: 0,
              pendingRefundCents: 0,
              cancelledAt: null,
              cancelReason: null,
              createdAt: new Date().toISOString(),
              studentId: "st-1",
              enrollmentId: "enr-1",
              permanentId: "STU-001",
              studentName: "Amina Hassan",
              academicYear: "2026/2027",
              academicYearId: "ay-1",
              classLabel: "Class 5",
              sectionName: "A",
              conductReport: {
                id: "cr-1",
                reportNumber: "CR-2026-0001",
                category: "REPEATED_LATENESS",
                severity: "MEDIUM",
                incidentDate: new Date().toISOString(),
              },
              payments: [],
              refundRequests: [],
            },
          ],
        });
      }
      if (url.startsWith("/api/v1/fees/fine-refunds")) {
        return Promise.resolve([]);
      }
      return Promise.resolve({});
    });

    render(<FineManagementPanel />);

    await waitFor(() => {
      expect(screen.getByText("Amina Hassan")).toBeTruthy();
      expect(screen.getByText("CR-2026-0001")).toBeTruthy();
      expect(screen.getAllByText("$15.00").length).toBeGreaterThanOrEqual(2);
    });
  });

  it("NotificationBell handles denied browser notification permission gracefully without crashing", async () => {
    mockApi.mockImplementation((url: string) => {
      if (url.startsWith("/api/v1/notifications")) {
        return Promise.resolve({
          items: [
            {
              id: "n-1",
              eventType: "FINE_ISSUED",
              title: "Disciplinary Fine Issued ($10.00)",
              body: "Repeated Lateness",
              actionUrl: "/student/fees?fineId=f1",
              entityType: "StudentFee",
              entityId: "f1",
              readAt: null,
              createdAt: new Date().toISOString(),
            },
          ],
          unreadCount: 1,
          preferences: { inAppEnabled: true, browserPushEnabled: false, soundEnabled: false },
        });
      }
      return Promise.resolve({});
    });

    Object.defineProperty(window, "Notification", {
      writable: true,
      value: {
        permission: "denied",
        requestPermission: vi.fn().mockResolvedValue("denied"),
      },
    });

    render(
      <MemoryRouter>
        <NotificationBell />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("1")).toBeTruthy();
    });

    fireEvent.click(screen.getByLabelText("Open notifications"));
    await waitFor(() => {
      expect(screen.getByText("Disciplinary Fine Issued ($10.00)")).toBeTruthy();
    });

    fireEvent.click(screen.getByLabelText("Notification settings"));
    fireEvent.click(screen.getByRole("button", { name: "Enable" }));

    await waitFor(() => {
      expect(screen.getByText(/Notifications are blocked in your browser/i)).toBeTruthy();
    });
  });
});
