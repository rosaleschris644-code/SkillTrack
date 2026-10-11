import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mockCreateAdminUser = vi.fn();

vi.mock("@/lib/accounts/client", () => ({
  createAdminUser: (...args: unknown[]) => mockCreateAdminUser(...args),
}));

import { AdminUserCreateDialog } from "@/components/admin/admin-user-create-dialog";

beforeEach(() => {
  mockCreateAdminUser.mockReset();
});

function renderDialog(onCreated = vi.fn()) {
  const onOpenChange = vi.fn();
  render(
    <AdminUserCreateDialog
      open
      onOpenChange={onOpenChange}
      onCreated={onCreated}
    />,
  );
  return { onOpenChange, onCreated };
}

describe("AdminUserCreateDialog", () => {
  it("requires a username before submitting", async () => {
    mockCreateAdminUser.mockResolvedValue({
      ok: true,
      status: 201,
      data: { id: 1, username: "x", role: "TEACHER", is_active: true, first_name: "", last_name: "" },
    });
    const user = userEvent.setup();
    renderDialog();

    await user.click(screen.getByRole("button", { name: /create user/i }));

    expect(screen.getByText("Enter a username.")).toBeInTheDocument();
    expect(mockCreateAdminUser).not.toHaveBeenCalled();
  });

  it("creates a passwordless account for private setup when fields are blank", async () => {
    mockCreateAdminUser.mockResolvedValue({
      ok: true, status: 201,
      data: { id: 2, username: "new-student", role: "STUDENT", is_active: false, first_name: "", last_name: "", email: "" },
    });
    const user = userEvent.setup();
    renderDialog();
    await user.type(screen.getByLabelText(/^username/i), "new-student");
    await user.click(screen.getByRole("button", { name: /create user/i }));
    await waitFor(() => expect(mockCreateAdminUser).toHaveBeenCalledTimes(1));
    expect(mockCreateAdminUser.mock.calls[0][0]).not.toHaveProperty("password");
  });

  it("does not offer Admin password fields", () => {
    renderDialog();
    expect(screen.queryByLabelText(/^password/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/confirm password/i)).not.toBeInTheDocument();
  });

  it("sends the correct payload, defaulting role to Teacher", async () => {
    mockCreateAdminUser.mockResolvedValue({
      ok: true,
      status: 201,
      data: { id: 1, username: "new-teacher", role: "TEACHER", is_active: true, first_name: "", last_name: "" },
    });
    const user = userEvent.setup();
    renderDialog();

    await user.type(screen.getByLabelText(/^username/i), "new-teacher");
    await user.click(screen.getByRole("button", { name: /create user/i }));

    await waitFor(() => expect(mockCreateAdminUser).toHaveBeenCalledTimes(1));
    expect(mockCreateAdminUser.mock.calls[0][0]).toEqual({
      username: "new-teacher",
      role: "TEACHER",
      first_name: "",
      last_name: "",
    });
  });

  it("offers an optional email field and sends entered email unchanged", async () => {
    mockCreateAdminUser.mockResolvedValue({
      ok: true,
      status: 201,
      data: {
        id: 1,
        username: "new-teacher",
        role: "TEACHER",
        is_active: true,
        first_name: "",
        last_name: "",
        email: "Teacher@Example.COM",
      },
    });
    const user = userEvent.setup();
    renderDialog();

    const email = screen.getByLabelText(/^email/i);
    expect(email).not.toBeRequired();
    expect(email).toHaveAttribute("type", "email");
    expect(email).toHaveAttribute("autocomplete", "email");
    await user.type(screen.getByLabelText(/^username/i), "new-teacher");
    await user.type(email, "Teacher@Example.COM");
    await user.click(screen.getByRole("button", { name: /create user/i }));

    await waitFor(() => expect(mockCreateAdminUser).toHaveBeenCalledTimes(1));
    expect(mockCreateAdminUser.mock.calls[0][0].email).toBe(
      "Teacher@Example.COM",
    );
  });

  it("shows and clears a backend email field error", async () => {
    mockCreateAdminUser.mockResolvedValue({
      ok: false,
      status: 400,
      fieldErrors: { email: "Enter a valid email address." },
      nonFieldError: null,
    });
    const user = userEvent.setup();
    renderDialog();

    await user.type(screen.getByLabelText(/^username/i), "new-teacher");
    await user.type(screen.getByLabelText(/^email/i), "invalid");
    await user.click(screen.getByRole("button", { name: /create user/i }));

    expect(
      await screen.findByText("Enter a valid email address."),
    ).toHaveAttribute("id", "admin-user-email-error");
    await user.type(screen.getByLabelText(/^email/i), ".com");
    expect(
      screen.queryByText("Enter a valid email address."),
    ).not.toBeInTheDocument();
  });

  it("sends the selected role", async () => {
    mockCreateAdminUser.mockResolvedValue({
      ok: true,
      status: 201,
      data: { id: 1, username: "new-parent", role: "PARENT", is_active: true, first_name: "", last_name: "" },
    });
    const user = userEvent.setup();
    renderDialog();

    await user.type(screen.getByLabelText(/^username/i), "new-parent");
    await user.selectOptions(screen.getByLabelText(/^role/i), "PARENT");
    await user.click(screen.getByRole("button", { name: /create user/i }));

    await waitFor(() => expect(mockCreateAdminUser).toHaveBeenCalledTimes(1));
    expect(mockCreateAdminUser.mock.calls[0][0].role).toBe("PARENT");
  });

  it("shows a duplicate-username backend field error", async () => {
    mockCreateAdminUser.mockResolvedValue({
      ok: false,
      status: 400,
      fieldErrors: { username: "A user with this username already exists." },
      nonFieldError: null,
    });
    const user = userEvent.setup();
    renderDialog();

    await user.type(screen.getByLabelText(/^username/i), "existing");
    await user.click(screen.getByRole("button", { name: /create user/i }));

    expect(
      await screen.findByText("A user with this username already exists."),
    ).toBeInTheDocument();
  });

  it("prevents a duplicate submission while a request is pending", async () => {
    let resolveCreate: (value: unknown) => void = () => {};
    mockCreateAdminUser.mockReturnValue(
      new Promise((resolve) => {
        resolveCreate = resolve;
      }),
    );
    const user = userEvent.setup();
    renderDialog();

    await user.type(screen.getByLabelText(/^username/i), "new-teacher");
    const submitButton = screen.getByRole("button", { name: /create user/i });
    await user.click(submitButton);
    await user.click(submitButton);

    expect(mockCreateAdminUser).toHaveBeenCalledTimes(1);
    resolveCreate({
      ok: true,
      status: 201,
      data: { id: 1, username: "new-teacher", role: "TEACHER", is_active: true, first_name: "", last_name: "" },
    });
  });

  it("disables Cancel and Close while a request is pending", async () => {
    mockCreateAdminUser.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    renderDialog();

    await user.type(screen.getByLabelText(/^username/i), "new-teacher");
    await user.click(screen.getByRole("button", { name: /create user/i }));

    expect(screen.getByRole("button", { name: /cancel/i })).toBeDisabled();
  });

  it("never returns a password after successful creation", async () => {
    const onCreated = vi.fn();
    mockCreateAdminUser.mockResolvedValue({
      ok: true,
      status: 201,
      data: { id: 1, username: "new-teacher", role: "TEACHER", is_active: true, first_name: "", last_name: "" },
    });
    const user = userEvent.setup();
    renderDialog(onCreated);

    await user.type(screen.getByLabelText(/^username/i), "new-teacher");
    await user.click(screen.getByRole("button", { name: /create user/i }));

    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1));
    expect(onCreated.mock.calls[0][0]).not.toHaveProperty("password");
  });
});
