import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PortalLoginCard } from "./pages/PortalLoginPage";
import { SchoolDashboard } from "./pages/Shell";
import { api, type SessionUser } from "./lib/api";

const mockNavigate = vi.fn();

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock("./components/BranchCommandDashboard", () => ({
  BranchCommandDashboard: ({ baseData }: { baseData?: { school?: { name?: string } } }) => (
    <div data-testid="branch-command-dashboard">{baseData?.school?.name ?? "Branch"} Dashboard</div>
  ),
}));

vi.mock("./lib/api", async () => {
  const actual = await vi.importActual<typeof import("./lib/api")>("./lib/api");
  return {
    ...actual,
    api: vi.fn(),
  };
});

const mockedApi = vi.mocked(api);

describe("School Admin Login & Session Hydration (Phase 2)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("hydrates full SessionUser directly from /auth/login when school and assignedBranches are present", async () => {
    const fullUser: SessionUser = {
      id: "u1",
      email: "admin@branch1.edu",
      role: "SCHOOL_ADMIN",
      firstName: "Amina",
      lastName: "Hassan",
      schoolId: "s1",
      school: { id: "s1", name: "Main Campus", code: "MC", type: "PRIMARY_AND_SECONDARY" },
      assignedBranches: [{ id: "s1", name: "Main Campus", code: "MC", type: "PRIMARY_AND_SECONDARY" }],
      isCentralAccountant: false,
      organizationName: "Ilays Academy",
    };

    mockedApi.mockResolvedValueOnce(fullUser);
    const onSuccess = vi.fn();

    render(
      <MemoryRouter>
        <PortalLoginCard portal="school" onSuccess={onSuccess} />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText(/^email$/i), { target: { value: "admin@branch1.edu" } });
    fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: "Password123!" } });
    fireEvent.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledWith(fullUser);
    });
    expect(mockedApi).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith("/school/dashboard");
  });

  it("falls back to /auth/me when /auth/login returns a partial user without school or assignedBranches", async () => {
    const partialLogin = {
      id: "u1",
      email: "admin@branch1.edu",
      role: "SCHOOL_ADMIN",
      firstName: "Amina",
      lastName: "Hassan",
      schoolId: "s1",
    };
    const hydratedMe: SessionUser = {
      ...partialLogin,
      school: { id: "s1", name: "Main Campus", code: "MC", type: "PRIMARY_AND_SECONDARY" },
      assignedBranches: [
        { id: "s1", name: "Main Campus", code: "MC", type: "PRIMARY_AND_SECONDARY" },
        { id: "s2", name: "North Campus", code: "NC", type: "PRIMARY_ONLY" },
      ],
      isCentralAccountant: false,
    };

    mockedApi.mockResolvedValueOnce(partialLogin).mockResolvedValueOnce(hydratedMe);
    const onSuccess = vi.fn();

    render(
      <MemoryRouter>
        <PortalLoginCard portal="school" onSuccess={onSuccess} />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText(/^email$/i), { target: { value: "admin@branch1.edu" } });
    fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: "Password123!" } });
    fireEvent.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledWith(hydratedMe);
    });
    expect(mockedApi).toHaveBeenNthCalledWith(2, "/api/v1/auth/me");
    expect(mockNavigate).toHaveBeenCalledWith("/school/dashboard");
  });

  it("surfaces error and does not call onSuccess if fallback /auth/me fails", async () => {
    mockedApi
      .mockResolvedValueOnce({
        id: "u1",
        email: "admin@branch1.edu",
        role: "SCHOOL_ADMIN",
        firstName: "Amina",
        lastName: "Hassan",
        schoolId: "s1",
      })
      .mockRejectedValueOnce(new Error("Network failure during hydration"));

    const onSuccess = vi.fn();

    render(
      <MemoryRouter>
        <PortalLoginCard portal="school" onSuccess={onSuccess} />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText(/^email$/i), { target: { value: "admin@branch1.edu" } });
    fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: "Password123!" } });
    fireEvent.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByText("Network failure during hydration")).toBeTruthy();
    });
    expect(onSuccess).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("renders BranchCommandDashboard immediately for assigned single/multi-branch School Admin without Awaiting Assignment screen", async () => {
    const multiBranchAdmin: SessionUser = {
      id: "u1",
      email: "admin@branch1.edu",
      role: "SCHOOL_ADMIN",
      firstName: "Amina",
      lastName: "Hassan",
      schoolId: "s1",
      school: { id: "s1", name: "Main Campus", code: "MC", type: "PRIMARY_AND_SECONDARY" },
      assignedBranches: [
        { id: "s1", name: "Main Campus", code: "MC", type: "PRIMARY_AND_SECONDARY" },
        { id: "s2", name: "North Campus", code: "NC", type: "PRIMARY_ONLY" },
      ],
    };

    mockedApi.mockResolvedValue({
      school: { name: "Main Campus", code: "MC", type: "PRIMARY_AND_SECONDARY" },
      students: 10,
      activeEnrollments: 10,
      teachers: 2,
      parents: 5,
      graduates: 0,
      staff: 1,
      fees: { unpaid: 0, partial: 0, paid: 10, collected: 500, outstanding: 0 },
      pendingTransfers: 0,
      alumni: 0,
      publishedAnnouncements: 0,
      exams: 1,
      attendanceRate: 95,
    });

    render(
      <MemoryRouter>
        <SchoolDashboard user={multiBranchAdmin} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("branch-command-dashboard").textContent).toContain("Main Campus Dashboard");
    });
    expect(screen.queryByText(/Awaiting School Assignment/i)).toBeNull();
  });

  it("renders Awaiting School Assignment only for genuinely unassigned School Admin", () => {
    const unassignedAdmin: SessionUser = {
      id: "u2",
      email: "newadmin@ilays.edu",
      role: "SCHOOL_ADMIN",
      firstName: "Farah",
      lastName: "Ali",
      schoolId: null,
      school: null,
      assignedBranches: [],
    };

    render(
      <MemoryRouter>
        <SchoolDashboard user={unassignedAdmin} />
      </MemoryRouter>,
    );

    expect(screen.getByText(/Account Created — Awaiting School Assignment/i)).toBeTruthy();
  });

  it("renders API error instead of Awaiting School Assignment when dashboard API fails", async () => {
    const assignedAdmin: SessionUser = {
      id: "u1",
      email: "admin@branch1.edu",
      role: "SCHOOL_ADMIN",
      firstName: "Amina",
      lastName: "Hassan",
      schoolId: "s1",
      school: { id: "s1", name: "Main Campus", code: "MC", type: "PRIMARY_AND_SECONDARY" },
      assignedBranches: [{ id: "s1", name: "Main Campus", code: "MC", type: "PRIMARY_AND_SECONDARY" }],
    };

    mockedApi.mockRejectedValue(new Error("Dashboard service unavailable"));

    render(
      <MemoryRouter>
        <SchoolDashboard user={assignedAdmin} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Dashboard service unavailable")).toBeTruthy();
    });
    expect(screen.queryByText(/Awaiting School Assignment/i)).toBeNull();
  });
});
