import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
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
  it("bounds the form and scrolls only the body, keeping header and footer outside it", () => {
    renderDialog();
    const dialog = screen.getByRole("dialog", { name: /add user/i });
    const form = screen.getByLabelText(/^username/i).closest("form");
    const header = dialog.querySelector('[data-slot="dialog-header"]');
    const body = dialog.querySelector('[data-slot="dialog-body"]');
    const footer = dialog.querySelector('[data-slot="dialog-footer"]');

    expect(dialog).toHaveClass("flex", "flex-col", "max-h-[85vh]", "overflow-hidden");
    expect(form).toHaveClass("flex", "min-h-0", "flex-1", "flex-col", "overflow-hidden");
    expect(body).toHaveClass("grid", "min-h-0", "flex-1", "overflow-y-auto");
    expect(header).toHaveClass("shrink-0");
    expect(footer).toHaveClass("shrink-0");
    expect(form).toContainElement(body as HTMLElement);
    expect(form).toContainElement(footer as HTMLElement);
    expect(form).not.toContainElement(header as HTMLElement);
    expect(body).not.toContainElement(footer as HTMLElement);
    expect(footer).toContainElement(screen.getByRole("button", { name: /cancel/i }));
    expect(footer).toContainElement(screen.getByRole("button", { name: /create user/i }));
    expect(screen.getByLabelText(/^first name/i).parentElement?.parentElement).toHaveClass("sm:grid-cols-2");
  });

  it.each(["Cancel", "Escape"])("preserves %s dismissal without submitting", async (action) => {
    const user = userEvent.setup();
    const { onOpenChange } = renderDialog();
    if (action === "Cancel") await user.click(screen.getByRole("button", { name: /cancel/i }));
    else await user.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(mockCreateAdminUser).not.toHaveBeenCalled();
  });

  it("keeps footer actions keyboard-reachable and focus trapped in the dialog", async () => {
    const user = userEvent.setup();
    renderDialog();
    const dialog = screen.getByRole("dialog", { name: /add user/i });
    await user.click(screen.getByLabelText(/^email/i));
    await user.tab();
    expect(within(dialog).getByRole("button", { name: /cancel/i })).toHaveFocus();
    await user.tab();
    expect(within(dialog).getByRole("button", { name: /create user/i })).toHaveFocus();
    await user.tab();
    expect(within(dialog).getByRole("button", { name: /^close$/i })).toHaveFocus();
    await user.tab();
    await waitFor(() => expect(screen.getByLabelText(/^username/i)).toHaveFocus());
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
  });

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
    expect(screen.getByLabelText(/^username/i)).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText(/^username/i)).toHaveAccessibleDescription("Enter a username.");
    await waitFor(() => expect(screen.getByRole("alert")).toHaveFocus());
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
    const { onOpenChange } = renderDialog();

    await user.type(screen.getByLabelText(/^username/i), "new-teacher");
    await user.click(screen.getByRole("button", { name: /create user/i }));

    expect(screen.getByRole("button", { name: /cancel/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^close$/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /creating/i })).toBeDisabled();
    await user.keyboard("{Escape}");
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(mockCreateAdminUser).toHaveBeenCalledTimes(1);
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
