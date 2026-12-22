import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SuperAdminManagementPage } from "./pages/SuperAdminManagementPage";
import { PortalLoginCard } from "./pages/PortalLoginPage";
import { Shell } from "./pages/Shell";
import { api, type SessionUser } from "./lib/api";

vi.mock("./lib/api", async () => {
  const actual = await vi.importActual<typeof import("./lib/api")>("./lib/api");
  return {
    ...actual,
    api: vi.fn(),
  };
});

const mockedApi = vi.mocked(api);

const currentSuperAdmin: SessionUser = {
  id: "sa-1",
  email: "hamze@ilays.edu",
  role: "SUPER_ADMIN",
  firstName: "Hamze",
  lastName: "Mursal",
  schoolId: null,
};

const samplePayload = {
  superAdmins: [
    {
      id: "sa-1",
      email: "hamze@ilays.edu",
      firstName: "Hamze",
      lastName: "Mursal",
      name: "Hamze Mursal",
      phone: null,
      status: "ACTIVE",
      hasPassword: true,
      invitedBy: "System Bootstrap",
      invitationCreatedAt: null,
      invitationExpiresAt: null,
      invitationUsedAt: null,
      activatedAt: "2026-12-01T08:00:00.000Z",
      lastActivityAt: "2026-12-22T10:00:00.000Z",
      createdAt: "2026-12-01T08:00:00.000Z",
    },
    {
      id: "sa-2",
      email: "admin3@gmail.com",
      firstName: "Amina",
      lastName: "Warsame",
      name: "Amina Warsame",
      phone: "+252611000111",
      status: "INVITED",
      hasPassword: false,
      invitedBy: "Hamze Mursal",
      invitationCreatedAt: "2026-12-22T09:00:00.000Z",
      invitationExpiresAt: "2026-12-24T09:00:00.000Z",
      invitationUsedAt: null,
      activatedAt: null,
      lastActivityAt: "2026-12-22T09:00:00.000Z",
      createdAt: "2026-12-22T09:00:00.000Z",
    },
    {
      id: "sa-3",
      email: "admin4@gmail.com",
      firstName: "Abdi",
      lastName: "Farah",
      name: "Abdi Farah",
      phone: null,
      status: "DISABLED",
      hasPassword: true,
      invitedBy: "Hamze Mursal",
      invitationCreatedAt: null,
      invitationExpiresAt: null,
      invitationUsedAt: null,
      activatedAt: "2026-12-10T08:00:00.000Z",
      lastActivityAt: "2026-12-20T08:00:00.000Z",
      createdAt: "2026-12-10T08:00:00.000Z",
    },
  ],
  auditEvents: [
    {
      id: "ev-1",
      action: "SUPERADMIN_ACCOUNT_INVITED",
      entityType: "User",
      entityId: "sa-2",
      summary: "Hamze Mursal invited admin3@gmail.com as SUPER_ADMIN (status: INVITED).",
      createdAt: "2026-12-22T09:00:00.000Z",
      actor: { id: "sa-1", name: "Hamze Mursal", email: "hamze@ilays.edu", role: "SUPER_ADMIN" },
    },
  ],
};

describe("Super Admin Management Page & Invitation UI (Stage C)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders loading state, summary cards, accounts, search and status filters", async () => {
    mockedApi.mockResolvedValue(samplePayload);

    render(
      <MemoryRouter>
        <SuperAdminManagementPage currentUser={currentSuperAdmin} />
      </MemoryRouter>,
    );

    expect(screen.getByText(/Loading Super Admin accounts/i)).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByTestId("kpi-total").textContent).toBe("3");
    });
    expect(screen.getByTestId("kpi-active").textContent).toBe("1");
    expect(screen.getByTestId("kpi-invited").textContent).toBe("1");
    expect(screen.getByTestId("kpi-disabled").textContent).toBe("1");

    expect(screen.getAllByText("admin3@gmail.com").length).toBeGreaterThan(0);

    // Filter by INVITED
    fireEvent.click(screen.getByRole("button", { name: "Invited" }));
    expect(screen.getAllByText("admin3@gmail.com").length).toBeGreaterThan(0);
    expect(screen.queryByText("admin4@gmail.com")).toBeNull();

    // Filter All and search by name
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    fireEvent.change(screen.getByPlaceholderText(/Search by administrator name or email/i), {
      target: { value: "Abdi" },
    });
    expect(screen.getAllByText("admin4@gmail.com").length).toBeGreaterThan(0);
    expect(screen.queryByText("admin3@gmail.com")).toBeNull();
  });

  it("renders empty state and API error state", async () => {
    mockedApi.mockRejectedValueOnce(new Error("Access denied"));

    render(
      <MemoryRouter>
        <SuperAdminManagementPage currentUser={currentSuperAdmin} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Access denied")).toBeTruthy();
    });

    mockedApi.mockResolvedValueOnce({ superAdmins: [], auditEvents: [] });
    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));

    await waitFor(() => {
      expect(screen.getByText("No Super Admin accounts found.")).toBeTruthy();
    });
  });

  it("validates invitation form, handles successful email delivery, and handles email delivery warning", async () => {
    mockedApi.mockResolvedValue(samplePayload);

    render(
      <MemoryRouter>
        <SuperAdminManagementPage currentUser={currentSuperAdmin} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("kpi-total").textContent).toBe("3");
    });

    fireEvent.click(screen.getByRole("button", { name: /Invite Super Admin/i }));
    fireEvent.change(screen.getByLabelText(/First Name/i), { target: { value: "Zahra" } });
    fireEvent.change(screen.getByLabelText(/Last Name/i), { target: { value: "Ali" } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: "bad-email" } });
    fireEvent.submit(screen.getByRole("button", { name: "Send Invitation" }).closest("form")!);

    expect(screen.getByText("Please enter a valid email address.")).toBeTruthy();

    // Valid submit with emailSent: true
    mockedApi
      .mockResolvedValueOnce({
        ok: true,
        emailSent: true,
        user: { id: "sa-9", email: "zahra@ilays.edu", status: "INVITED" },
      })
      .mockResolvedValueOnce(samplePayload);

    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: "zahra@ilays.edu" } });
    fireEvent.submit(screen.getByRole("button", { name: "Send Invitation" }).closest("form")!);

    await waitFor(() => {
      expect(
        screen.getByText("Invitation created. An invitation email has been sent to the administrator."),
      ).toBeTruthy();
    });

    // Email delivery failure keeps INVITED warning
    fireEvent.click(screen.getByRole("button", { name: /Invite Super Admin/i }));
    fireEvent.change(screen.getByLabelText(/First Name/i), { target: { value: "Omar" } });
    fireEvent.change(screen.getByLabelText(/Last Name/i), { target: { value: "Hassan" } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: "omar@ilays.edu" } });

    mockedApi
      .mockResolvedValueOnce({
        ok: true,
        emailSent: false,
        warning: "Account created in INVITED status, but email delivery failed. You can resend the invitation.",
        user: { id: "sa-10", email: "omar@ilays.edu", status: "INVITED" },
      })
      .mockResolvedValueOnce(samplePayload);

    fireEvent.submit(screen.getByRole("button", { name: "Send Invitation" }).closest("form")!);

    await waitFor(() => {
      expect(screen.getByText(/Account created in INVITED status, but email delivery failed/i)).toBeTruthy();
    });
  });

  it("supports resending invitation, disabling with API rejection handling, reactivating, and viewing audit events", async () => {
    mockedApi.mockResolvedValue(samplePayload);

    render(
      <MemoryRouter>
        <SuperAdminManagementPage currentUser={currentSuperAdmin} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("kpi-total").textContent).toBe("3");
    });

    // Resend invitation
    mockedApi
      .mockResolvedValueOnce({ ok: true, emailSent: true, expiresAt: "2026-12-25T09:00:00.000Z" })
      .mockResolvedValueOnce(samplePayload);

    fireEvent.click(screen.getAllByRole("button", { name: "Resend Invitation" })[0]);
    await waitFor(() => {
      expect(screen.getByText("A new invitation email has been sent to admin3@gmail.com.")).toBeTruthy();
    });

    // Disable with API rejection
    fireEvent.click(screen.getAllByRole("button", { name: "Disable Account" })[0]);
    expect(
      screen.getByText(/Disabling this account will prevent the administrator from signing in and revoke active sessions/i),
    ).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Reason for Disabling/i), { target: { value: "Security review" } });
    fireEvent.click(screen.getByLabelText(/I confirm disabling this account/i));

    mockedApi.mockRejectedValueOnce(new Error("Cannot disable the last active Super Admin account."));
    fireEvent.click(screen.getByRole("button", { name: "Confirm Disable" }));

    await waitFor(() => {
      expect(screen.getByText("Cannot disable the last active Super Admin account.")).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    // Reactivate disabled account
    fireEvent.click(screen.getAllByRole("button", { name: "Reactivate Account" })[0]);
    mockedApi.mockResolvedValueOnce({ ok: true, status: "ACTIVE" }).mockResolvedValueOnce(samplePayload);
    fireEvent.click(screen.getByRole("button", { name: "Confirm Reactivate" }));

    await waitFor(() => {
      expect(screen.getByText("Super Admin account admin4@gmail.com reactivated with status ACTIVE.")).toBeTruthy();
    });

    // Audit Activity tab
    fireEvent.click(screen.getByRole("button", { name: /Audit Activity/i }));
    expect(
      screen.getByText("Hamze Mursal invited admin3@gmail.com as SUPER_ADMIN (status: INVITED)."),
    ).toBeTruthy();
  });

  it("hides Super Admin Management nav item from non-Super Admin roles and supports self-service resend generic response", async () => {
    const schoolAdmin: SessionUser = {
      id: "sch-1",
      email: "school@ilays.edu",
      role: "SCHOOL_ADMIN",
      firstName: "School",
      lastName: "Admin",
      schoolId: "s1",
      school: { id: "s1", name: "Main Campus", code: "MC", type: "PRIMARY_AND_SECONDARY" },
    };

    render(
      <MemoryRouter initialEntries={["/school/dashboard"]}>
        <Shell user={schoolAdmin} onLogout={vi.fn()} title="Dashboard">
          <div>Content</div>
        </Shell>
      </MemoryRouter>,
    );

    expect(screen.queryByText("Super Admin Management")).toBeNull();

    // Self-service resend on Super Admin login card
    mockedApi.mockResolvedValueOnce({
      ok: true,
      message: "If an eligible pending Super Admin invitation exists for this email, a new activation link has been sent.",
    });

    render(
      <MemoryRouter>
        <PortalLoginCard portal="super" onSuccess={vi.fn()} />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Need a new invitation\?/i }));
    fireEvent.change(screen.getByLabelText("Invited Super Admin Email"), {
      target: { value: "admin3@gmail.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    await waitFor(() => {
      expect(
        screen.getByText(
          "If an eligible pending Super Admin invitation exists for this email, a new activation link has been sent.",
        ),
      ).toBeTruthy();
    });
  });
});
