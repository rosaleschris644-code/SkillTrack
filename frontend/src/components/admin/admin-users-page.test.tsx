import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mockLoadAdminUsers = vi.fn();
const mockCreateAdminUser = vi.fn();
const mockIssueAdminAccountSetupToken = vi.fn();
const mockUpdateAdminUserEmail = vi.fn();
const mockSendAdminAccountSetupInvitation = vi.fn();
const mockSendAdminPasswordReset = vi.fn();
const mockUpdateAdminUserStatus = vi.fn();

vi.mock("@/lib/accounts/client", () => ({
  loadAdminUsers: (...args: unknown[]) => mockLoadAdminUsers(...args),
  createAdminUser: (...args: unknown[]) => mockCreateAdminUser(...args),
  issueAdminAccountSetupToken: (...args: unknown[]) =>
    mockIssueAdminAccountSetupToken(...args),
  updateAdminUserEmail: (...args: unknown[]) =>
    mockUpdateAdminUserEmail(...args),
  sendAdminAccountSetupInvitation: (...args: unknown[]) =>
    mockSendAdminAccountSetupInvitation(...args),
  sendAdminPasswordReset: (...args: unknown[]) => mockSendAdminPasswordReset(...args),
  updateAdminUserStatus: (...args: unknown[]) =>
    mockUpdateAdminUserStatus(...args),
}));

import { AdminUsersPage } from "@/components/admin/admin-users-page";

const TEACHER = {
  id: 1,
  username: "terry.teach",
  role: "TEACHER" as const,
  is_active: true,
  first_name: "Terry",
  last_name: "Teach",
  email: "teacher@example.com",
  setup_available: true,
};

const INACTIVE_STUDENT = {
  id: 2,
  username: "sam.student",
  role: "STUDENT" as const,
  is_active: false,
  first_name: "Sam",
  last_name: "Student",
  email: "",
};

beforeEach(() => {
  mockLoadAdminUsers.mockReset();
  mockCreateAdminUser.mockReset();
  mockIssueAdminAccountSetupToken.mockReset();
  mockUpdateAdminUserEmail.mockReset();
  mockSendAdminAccountSetupInvitation.mockReset();
  mockSendAdminPasswordReset.mockReset();
  mockUpdateAdminUserStatus.mockReset();
});

describe("AdminUsersPage", () => {
  it("shows a loading state before data resolves", () => {
    mockLoadAdminUsers.mockReturnValue(new Promise(() => {}));
    render(<AdminUsersPage />);
    expect(screen.getByText("Loading users.")).toBeInTheDocument();
  });

  it("renders compact semantic user records with identity, status, and actions", async () => {
    mockLoadAdminUsers.mockResolvedValue({
      ok: true,
      status: 200,
      data: [TEACHER, INACTIVE_STUDENT],
    });

    render(<AdminUsersPage />);

    const teacherRow = (
      await screen.findByText("@terry.teach · Teacher")
    ).closest("li")!;
    const studentRow = screen.getByText("@sam.student · Student").closest(
      "li",
    )!;
    expect(teacherRow.querySelector("article")).toBeInTheDocument();
    expect(studentRow.querySelector("article")).toBeInTheDocument();
    expect(within(teacherRow).getByText("Active")).toBeInTheDocument();
    expect(within(teacherRow).getByText("teacher@example.com")).toBeInTheDocument();
    expect(within(studentRow).getByText("Inactive")).toBeInTheDocument();
    expect(within(studentRow).getByText("No email address")).toBeInTheDocument();
    expect(
      within(teacherRow).getByRole("group", {
        name: "Actions for terry.teach",
      }),
    ).toBeInTheDocument();
  });

  it("shows an empty state when no users exist", async () => {
    mockLoadAdminUsers.mockResolvedValue({ ok: true, status: 200, data: [] });

    render(<AdminUsersPage />);

    expect(await screen.findByText("No users found.")).toBeInTheDocument();
  });

  it("shows an error state and supports retry", async () => {
    mockLoadAdminUsers.mockResolvedValueOnce({ ok: false, status: 503 });
    mockLoadAdminUsers.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: [TEACHER],
    });
    const user = userEvent.setup();

    render(<AdminUsersPage />);

    expect(
      await screen.findByText(
        "SkillTrack is temporarily unavailable. Please try again.",
      ),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /try again/i }));

    expect(await screen.findByText("@terry.teach · Teacher")).toBeInTheDocument();
  });

  it("filters the loaded list by search text client-side", async () => {
    mockLoadAdminUsers.mockResolvedValue({
      ok: true,
      status: 200,
      data: [TEACHER, INACTIVE_STUDENT],
    });
    const user = userEvent.setup();

    render(<AdminUsersPage />);
    await screen.findByText("@terry.teach · Teacher");

    await user.type(screen.getByLabelText("Search users"), "sam");

    expect(screen.getByRole("status")).toHaveTextContent("1 user shown");
    expect(screen.queryByText("@terry.teach · Teacher")).not.toBeInTheDocument();
    expect(screen.getByText("@sam.student · Student")).toBeInTheDocument();
  });

  it("filters the loaded list by email client-side", async () => {
    mockLoadAdminUsers.mockResolvedValue({
      ok: true,
      status: 200,
      data: [TEACHER, INACTIVE_STUDENT],
    });
    const user = userEvent.setup();

    render(<AdminUsersPage />);
    await screen.findByText("@terry.teach · Teacher");
    await user.type(screen.getByLabelText("Search users"), "teacher@example");

    expect(screen.getByText("@terry.teach · Teacher")).toBeInTheDocument();
    expect(screen.queryByText("@sam.student · Student")).not.toBeInTheDocument();
  });

  it("updates the visible email after Setup access saves it", async () => {
    mockLoadAdminUsers.mockResolvedValue({ ok: true, status: 200, data: [TEACHER] });
    mockUpdateAdminUserEmail.mockResolvedValue({
      ok: true,
      status: 200,
      data: { ...TEACHER, email: "updated@example.com" },
    });
    const user = userEvent.setup();

    render(<AdminUsersPage />);
    await user.click(
      await screen.findByRole("button", { name: "Setup access for terry.teach" }),
    );
    const email = await screen.findByLabelText("Email");
    await user.clear(email);
    await user.type(email, "updated@example.com");
    await user.click(screen.getByRole("button", { name: "Save email" }));

    expect(await screen.findByText("updated@example.com")).toBeInTheDocument();
    expect(mockLoadAdminUsers).toHaveBeenCalledTimes(1);
  });

  it("shows a search-no-results state", async () => {
    mockLoadAdminUsers.mockResolvedValue({
      ok: true,
      status: 200,
      data: [TEACHER],
    });
    const user = userEvent.setup();

    render(<AdminUsersPage />);
    await screen.findByText("@terry.teach · Teacher");

    await user.type(screen.getByLabelText("Search users"), "nobody");

    expect(
      await screen.findByText("No users match your search."),
    ).toBeInTheDocument();
  });

  it("reloads with a role filter", async () => {
    mockLoadAdminUsers.mockResolvedValue({
      ok: true,
      status: 200,
      data: [TEACHER],
    });
    const user = userEvent.setup();

    render(<AdminUsersPage />);
    await waitFor(() => expect(mockLoadAdminUsers).toHaveBeenCalledTimes(1));

    await user.selectOptions(screen.getByLabelText("Role"), "STUDENT");

    await waitFor(() => expect(mockLoadAdminUsers).toHaveBeenCalledTimes(2));
    expect(mockLoadAdminUsers.mock.calls[1][0]).toEqual({
      role: "STUDENT",
      status: undefined,
    });
  });

  it("reloads with a status filter", async () => {
    mockLoadAdminUsers.mockResolvedValue({
      ok: true,
      status: 200,
      data: [TEACHER],
    });
    const user = userEvent.setup();

    render(<AdminUsersPage />);
    await waitFor(() => expect(mockLoadAdminUsers).toHaveBeenCalledTimes(1));

    await user.selectOptions(screen.getByLabelText("Status"), "inactive");

    await waitFor(() => expect(mockLoadAdminUsers).toHaveBeenCalledTimes(2));
    expect(mockLoadAdminUsers.mock.calls[1][0]).toEqual({
      role: undefined,
      status: "inactive",
    });
  });

  it("opens the create dialog from the Add user button", async () => {
    mockLoadAdminUsers.mockResolvedValue({ ok: true, status: 200, data: [] });
    const user = userEvent.setup();

    render(<AdminUsersPage />);
    await screen.findByText("No users found.");

    await user.click(screen.getByRole("button", { name: /add user/i }));

    expect(
      await screen.findByRole("dialog", { name: /add user/i }),
    ).toBeInTheDocument();
  });

  it("offers bulk import without replacing individual user creation", async () => {
    mockLoadAdminUsers.mockResolvedValue({ ok: true, status: 200, data: [] });

    render(<AdminUsersPage />);
    await screen.findByText("No users found.");

    expect(screen.getByRole("button", { name: /add user/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /import users/i })).toHaveAttribute(
      "href",
      "/workspace/users/import",
    );
    expect(screen.getByRole("link", { name: /parent & learner links/i })).toHaveAttribute(
      "href",
      "/workspace/users/parent-links",
    );
    expect(
      screen.getByRole("link", { name: "Back to dashboard" }),
    ).toHaveAttribute("href", "/workspace");
  });

  it("offers Setup access for managed users and opens it for the selected user", async () => {
    mockLoadAdminUsers.mockResolvedValue({
      ok: true,
      status: 200,
      data: [TEACHER, INACTIVE_STUDENT],
    });
    const user = userEvent.setup();

    render(<AdminUsersPage />);
    expect(
      await screen.findByRole("button", {
        name: "Setup access for terry.teach",
      }),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "Setup access for sam.student" }),
    );

    const dialog = await screen.findByRole("dialog", {
      name: "Set up account access",
    });
    expect(within(dialog).getByText("Sam Student")).toBeInTheDocument();
    expect(within(dialog).getByText("@sam.student · Student")).toBeInTheDocument();
    expect(mockIssueAdminAccountSetupToken).not.toHaveBeenCalled();
  });

  it("does not reload the users list after issuing a setup link", async () => {
    mockLoadAdminUsers.mockResolvedValue({
      ok: true,
      status: 200,
      data: [TEACHER],
    });
    mockIssueAdminAccountSetupToken.mockResolvedValue({
      ok: true,
      status: 201,
      data: {
        token: "one-time-token",
        expires_at: "2026-09-16T08:30:00Z",
      },
    });
    const user = userEvent.setup();

    render(<AdminUsersPage />);
    await screen.findByRole("button", {
      name: "Setup access for terry.teach",
    });
    expect(mockLoadAdminUsers).toHaveBeenCalledTimes(1);

    await user.click(
      screen.getByRole("button", { name: "Setup access for terry.teach" }),
    );
    await user.click(
      await screen.findByRole("button", { name: "Generate setup link" }),
    );

    expect(await screen.findByLabelText("Setup link")).toBeInTheDocument();
    expect(mockLoadAdminUsers).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/one-time-token/)).not.toBeInTheDocument();
  });

  it("shows a success banner and reloads the list after creating a user", async () => {
    mockLoadAdminUsers.mockResolvedValue({ ok: true, status: 200, data: [] });
    mockCreateAdminUser.mockResolvedValue({
      ok: true,
      status: 201,
      data: { ...TEACHER, username: "new-teacher" },
    });
    const user = userEvent.setup();

    render(<AdminUsersPage />);
    await screen.findByText("No users found.");

    await user.click(screen.getByRole("button", { name: /add user/i }));
    const dialog = await screen.findByRole("dialog", { name: /add user/i });
    await user.type(within(dialog).getByLabelText(/^username/i), "new-teacher");
    await user.click(within(dialog).getByRole("button", { name: /create user/i }));

    expect(
      await screen.findByText(/teacher account "new-teacher" created/i),
    ).toBeInTheDocument();
    await waitFor(() => expect(mockLoadAdminUsers).toHaveBeenCalledTimes(2));
  });

  it("opens the status confirmation dialog and deactivates a user", async () => {
    mockLoadAdminUsers.mockResolvedValue({
      ok: true,
      status: 200,
      data: [TEACHER],
    });
    mockUpdateAdminUserStatus.mockResolvedValue({
      ok: true,
      status: 200,
      data: { ...TEACHER, is_active: false },
    });
    const user = userEvent.setup();

    render(<AdminUsersPage />);
    await screen.findByText("@terry.teach · Teacher");

    await user.click(
      screen.getByRole("button", { name: /deactivate terry.teach/i }),
    );
    const dialog = await screen.findByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: "Deactivate" }),
    );

    await waitFor(() =>
      expect(mockUpdateAdminUserStatus).toHaveBeenCalledWith(
        1,
        false,
        expect.anything(),
      ),
    );
    expect(
      await screen.findByText(/"terry.teach" deactivated/i),
    ).toBeInTheDocument();
  });
});
