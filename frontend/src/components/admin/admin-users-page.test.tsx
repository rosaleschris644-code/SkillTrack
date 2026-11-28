import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
import type { AdminUserRecord } from "@/lib/accounts/types";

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

const USERS: AdminUserRecord[] = [TEACHER, INACTIVE_STUDENT, {
  ...TEACHER, id: 3, username: "alex.parent", first_name: "Zoe", last_name: "Parent", role: "PARENT", email: "parent@example.com",
}];

function userOrder(): string[] {
  return within(screen.getByRole("table", { name: "Managed users" })).getAllByRole("row").slice(1)
    .map((row) => within(row).getAllByRole("cell")[0].querySelectorAll("p")[1].textContent ?? "");
}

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
  it.each([
    ["username:asc", ["alex.parent", "sam.student", "terry.teach"]],
    ["username:desc", ["terry.teach", "sam.student", "alex.parent"]],
    ["name:asc", ["sam.student", "terry.teach", "alex.parent"]],
    ["name:desc", ["alex.parent", "terry.teach", "sam.student"]],
    ["role:asc", ["alex.parent", "sam.student", "terry.teach"]],
    ["role:desc", ["terry.teach", "sam.student", "alex.parent"]],
    ["status:asc", ["terry.teach", "alex.parent", "sam.student"]],
    ["status:desc", ["sam.student", "terry.teach", "alex.parent"]],
  ])("sorts the loaded subset by %s without refetching", async (sort, expected) => {
    mockLoadAdminUsers.mockResolvedValue({ ok: true, status: 200, data: USERS });
    const user = userEvent.setup();
    render(<AdminUsersPage />);
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Sort users"), sort);
    expect(userOrder()).toEqual(expected.map((name) => `@${name}`));
    expect(mockLoadAdminUsers).toHaveBeenCalledTimes(1);
  });

  it("sorts full immutable arrays with ascending numeric ID ties", async () => {
    const ids = [19, 12, 17, 13, 16, 11, 18, 14, 15];
    const data = Object.freeze(ids.map((id) => Object.freeze({ ...TEACHER, id, username: `user-${id}` })));
    mockLoadAdminUsers.mockResolvedValue({ ok: true, status: 200, data });
    const user = userEvent.setup();
    render(<AdminUsersPage />);
    await screen.findByRole("table");
    for (const value of ["name:asc", "name:desc", "role:asc", "role:desc", "status:asc", "status:desc"]) {
      await user.selectOptions(screen.getByLabelText("Sort users"), value);
      expect(userOrder()).toEqual([11, 12, 13, 14, 15, 16, 17, 18, 19].map((id) => `@user-${id}`));
    }
    expect(data.map((record) => record.id)).toEqual(ids);
    expect(screen.getByRole("status")).toHaveTextContent("9 of 9 users shown in the loaded role/status subset");
  });

  it.each([" TERRY   TEACH ", "TEACHER@EXAMPLE", "terry.teach"])("normalizes local name/username/email search for %s", async (search) => {
    mockLoadAdminUsers.mockResolvedValue({ ok: true, status: 200, data: USERS });
    render(<AdminUsersPage />);
    await screen.findByRole("table");
    fireEvent.change(screen.getByLabelText("Search users"), { target: { value: search } });
    expect(userOrder()).toEqual(["@terry.teach"]);
    expect(mockLoadAdminUsers).toHaveBeenCalledTimes(1);
  });

  it("combines server filters with local sorting/search and resets without mutation", async () => {
    mockLoadAdminUsers.mockResolvedValueOnce({ ok: true, status: 200, data: USERS })
      .mockResolvedValueOnce({ ok: true, status: 200, data: [TEACHER] })
      .mockResolvedValueOnce({ ok: true, status: 200, data: [TEACHER] })
      .mockResolvedValueOnce({ ok: true, status: 200, data: USERS });
    const user = userEvent.setup();
    render(<AdminUsersPage />);
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Role"), "TEACHER");
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Status"), "active");
    await screen.findByRole("table");
    expect(mockLoadAdminUsers).toHaveBeenLastCalledWith({ role: "TEACHER", status: "active" }, expect.any(AbortSignal));
    await user.selectOptions(screen.getByLabelText("Sort users"), "name:desc");
    await user.type(screen.getByLabelText("Search users"), "Terry Teach");
    expect(userOrder()).toEqual(["@terry.teach"]);
    expect(screen.getByRole("status")).toHaveTextContent("1 of 1 users shown in the loaded role/status subset");
    expect(mockLoadAdminUsers).toHaveBeenCalledTimes(3);
    await user.click(screen.getByRole("button", { name: "Reset controls" }));
    await screen.findByRole("table");
    expect(userOrder()).toEqual(["@alex.parent", "@sam.student", "@terry.teach"]);
    expect(screen.getByLabelText("Search users")).toHaveValue("");
    expect(screen.getByLabelText("Role")).toHaveValue("");
    expect(screen.getByLabelText("Status")).toHaveValue("");
    expect(screen.getByLabelText("Sort users")).toHaveValue("username:asc");
    expect(mockLoadAdminUsers).toHaveBeenCalledTimes(4);
    expect(mockUpdateAdminUserStatus).not.toHaveBeenCalled();
    expect(mockIssueAdminAccountSetupToken).not.toHaveBeenCalled();
  });

  it.each(["role", "status"])("does not mislabel an empty server %s subset as no accounts", async (filter) => {
    mockLoadAdminUsers.mockResolvedValue({ ok: true, status: 200, data: [] });
    const user = userEvent.setup();
    render(<AdminUsersPage />);
    await screen.findByText("No users found.");
    await user.selectOptions(screen.getByLabelText(filter === "role" ? "Role" : "Status"), filter === "role" ? "PARENT" : "inactive");
    expect(await screen.findByText("No users match the selected role or status.")).toBeInTheDocument();
    expect(screen.queryByText("No teacher, student, or parent accounts have been created yet.")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reset controls" }));
    expect(await screen.findByText("No users found.")).toBeInTheDocument();
  });

  it("clears local no-matches and sorting without another request", async () => {
    mockLoadAdminUsers.mockResolvedValue({ ok: true, status: 200, data: USERS });
    const user = userEvent.setup();
    render(<AdminUsersPage />);
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Sort users"), "role:desc");
    await user.type(screen.getByLabelText("Search users"), "missing");
    expect(screen.getByText("No users match your search.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reset controls" }));
    expect(userOrder()).toEqual(["@alex.parent", "@sam.student", "@terry.teach"]);
    expect(mockLoadAdminUsers).toHaveBeenCalledTimes(1);
  });

  it("has five aligned semantic columns, accurate sort state and no hidden header buttons", async () => {
    const name = "LongName".repeat(25);
    const username = "longuser".repeat(20);
    const email = `${"longemail".repeat(20)}@example.com`;
    mockLoadAdminUsers.mockResolvedValue({ ok: true, status: 200, data: [{ ...TEACHER, first_name: name, username, email }] });
    const user = userEvent.setup();
    render(<AdminUsersPage />);
    const table = await screen.findByRole("table", { name: "Managed users" });
    const headers = within(table).getAllByRole("columnheader");
    expect(headers.map((header) => header.childNodes[0].textContent)).toEqual(["User", "Email", "Role", "Status", "Actions"]);
    expect(headers[0]).toHaveAttribute("aria-sort", "ascending");
    await user.selectOptions(screen.getByLabelText("Sort users"), "name:desc");
    expect(headers[0]).toHaveAttribute("aria-sort", "descending");
    await user.selectOptions(screen.getByLabelText("Sort users"), "status:asc");
    expect(headers[0]).toHaveAttribute("aria-sort", "none");
    expect(headers[3]).toHaveAttribute("aria-sort", "ascending");
    expect(within(table.querySelector("thead")!).queryByRole("button")).not.toBeInTheDocument();
    expect(table.parentElement).toHaveClass("@container");
    expect(table).toHaveClass("block", "@min-[58rem]:table");
    const row = screen.getByText(`@${username}`).closest("tr")!;
    expect(row).toHaveClass("grid", "@min-[58rem]:table-row");
    expect(screen.getByText(`${name} Teach`)).toHaveClass("[overflow-wrap:anywhere]");
    expect(screen.getByText(email)).toHaveClass("[overflow-wrap:anywhere]");
    const action = within(row).getByRole("button", { name: `Setup access for ${username}` });
    action.focus(); expect(action).toHaveFocus();
  });

  it("preserves inactive setup prerequisites and optional-field behavior", async () => {
    mockLoadAdminUsers.mockResolvedValue({ ok: true, status: 200, data: [
      { ...INACTIVE_STUDENT, setup_available: true },
      { ...INACTIVE_STUDENT, id: 4, username: "eligible.student", setup_available: false },
      { ...INACTIVE_STUDENT, id: 5, username: "legacy.student" },
      TEACHER,
    ] });
    const user = userEvent.setup();
    render(<AdminUsersPage />);
    await screen.findByRole("table");
    expect(screen.getByRole("button", { name: "Activate sam.student" })).toBeDisabled();
    const activate = screen.getByRole("button", { name: "Activate eligible.student" });
    expect(activate).toBeEnabled();
    expect(activate).toHaveClass("bg-success-surface", "text-success", "hover:bg-card");
    expect(activate).not.toHaveClass("hover:bg-success/15");
    expect(screen.getByRole("button", { name: "Activate legacy.student" })).toBeEnabled();
    const deactivate = screen.getByRole("button", { name: "Deactivate terry.teach" });
    expect(deactivate).toBeEnabled();
    expect(deactivate).toHaveClass("bg-warning-surface", "text-warning", "hover:bg-card");
    expect(deactivate).not.toHaveClass("hover:bg-warning/15");
    await user.click(screen.getByRole("button", { name: "Activate sam.student" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(mockUpdateAdminUserStatus).not.toHaveBeenCalled();
  });

  it("aborts a stale filter request and ignores its later completion", async () => {
    let resolve!: (value: unknown) => void;
    const stale = new Promise((done) => { resolve = done; });
    mockLoadAdminUsers.mockReturnValueOnce(stale)
      .mockResolvedValueOnce({ ok: true, status: 200, data: [INACTIVE_STUDENT] });
    const user = userEvent.setup();
    render(<AdminUsersPage />);
    const signal = mockLoadAdminUsers.mock.calls[0][1] as AbortSignal;
    await user.selectOptions(screen.getByLabelText("Role"), "STUDENT");
    expect(signal.aborted).toBe(true);
    await screen.findByRole("table");
    resolve({ ok: true, status: 200, data: [TEACHER] });
    await stale;
    expect(userOrder()).toEqual(["@sam.student"]);
    expect(screen.queryByText("@terry.teach")).not.toBeInTheDocument();
  });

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
      await screen.findByText("@terry.teach")
    ).closest("tr")!;
    const studentRow = screen.getByText("@sam.student").closest(
      "tr",
    )!;
    expect(within(teacherRow).getAllByRole("cell")).toHaveLength(5);
    expect(within(studentRow).getAllByRole("cell")).toHaveLength(5);
    expect(within(teacherRow).getByText("Teacher")).toBeInTheDocument();
    expect(within(studentRow).getByText("Student")).toBeInTheDocument();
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

    expect(await screen.findByText("@terry.teach")).toBeInTheDocument();
  });

  it("filters the loaded list by search text client-side", async () => {
    mockLoadAdminUsers.mockResolvedValue({
      ok: true,
      status: 200,
      data: [TEACHER, INACTIVE_STUDENT],
    });
    const user = userEvent.setup();

    render(<AdminUsersPage />);
    await screen.findByText("@terry.teach");

    await user.type(screen.getByLabelText("Search users"), "sam");

    expect(screen.getByRole("status")).toHaveTextContent("1 of 2 users shown in the loaded role/status subset");
    expect(screen.queryByText("@terry.teach")).not.toBeInTheDocument();
    expect(screen.getByText("@sam.student")).toBeInTheDocument();
  });

  it("filters the loaded list by email client-side", async () => {
    mockLoadAdminUsers.mockResolvedValue({
      ok: true,
      status: 200,
      data: [TEACHER, INACTIVE_STUDENT],
    });
    const user = userEvent.setup();

    render(<AdminUsersPage />);
    await screen.findByText("@terry.teach");
    await user.type(screen.getByLabelText("Search users"), "teacher@example");

    expect(screen.getByText("@terry.teach")).toBeInTheDocument();
    expect(screen.queryByText("@sam.student")).not.toBeInTheDocument();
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
    await screen.findByText("@terry.teach");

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
    expect(screen.queryByRole("link", { name: "Back to dashboard" })).not.toBeInTheDocument();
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
    await screen.findByText("@terry.teach");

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
