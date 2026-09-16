import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mockUpdateAdminUserStatus = vi.fn();

vi.mock("@/lib/accounts/client", () => ({
  updateAdminUserStatus: (...args: unknown[]) =>
    mockUpdateAdminUserStatus(...args),
}));

import { AdminUserStatusConfirmDialog } from "@/components/admin/admin-user-status-confirm-dialog";

const ACTIVE_USER = {
  id: 5,
  username: "terry.teach",
  role: "TEACHER" as const,
  is_active: true,
  first_name: "Terry",
  last_name: "Teach",
  email: "teacher@example.com",
};

const INACTIVE_USER = { ...ACTIVE_USER, is_active: false };

beforeEach(() => {
  mockUpdateAdminUserStatus.mockReset();
});

describe("AdminUserStatusConfirmDialog", () => {
  it("deactivates an active account", async () => {
    mockUpdateAdminUserStatus.mockResolvedValue({
      ok: true,
      status: 200,
      data: INACTIVE_USER,
    });
    const onUpdated = vi.fn();
    const user = userEvent.setup();

    render(
      <AdminUserStatusConfirmDialog
        open
        onOpenChange={vi.fn()}
        user={ACTIVE_USER}
        onUpdated={onUpdated}
      />,
    );

    expect(screen.getByText("Deactivate this account?")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Deactivate" }));

    await waitFor(() =>
      expect(mockUpdateAdminUserStatus).toHaveBeenCalledWith(
        5,
        false,
        expect.anything(),
      ),
    );
    expect(onUpdated).toHaveBeenCalledWith(INACTIVE_USER);
  });

  it("reactivates an inactive account", async () => {
    mockUpdateAdminUserStatus.mockResolvedValue({
      ok: true,
      status: 200,
      data: ACTIVE_USER,
    });
    const onUpdated = vi.fn();
    const user = userEvent.setup();

    render(
      <AdminUserStatusConfirmDialog
        open
        onOpenChange={vi.fn()}
        user={INACTIVE_USER}
        onUpdated={onUpdated}
      />,
    );

    expect(screen.getByText("Activate this account?")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Activate" }));

    await waitFor(() =>
      expect(mockUpdateAdminUserStatus).toHaveBeenCalledWith(
        5,
        true,
        expect.anything(),
      ),
    );
    expect(onUpdated).toHaveBeenCalledWith(ACTIVE_USER);
  });

  it("keeps the dialog open and shows an error when the mutation fails, leaving state unchanged", async () => {
    mockUpdateAdminUserStatus.mockResolvedValue({
      ok: false,
      status: 404,
      fieldErrors: {},
      nonFieldError: "This account is unavailable or no longer exists.",
    });
    const onUpdated = vi.fn();
    const user = userEvent.setup();

    render(
      <AdminUserStatusConfirmDialog
        open
        onOpenChange={vi.fn()}
        user={ACTIVE_USER}
        onUpdated={onUpdated}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Deactivate" }));

    expect(
      await screen.findByText(
        "This account is unavailable or no longer exists.",
      ),
    ).toBeInTheDocument();
    expect(onUpdated).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("prevents a duplicate mutation while one is pending", async () => {
    let resolveUpdate: (value: unknown) => void = () => {};
    mockUpdateAdminUserStatus.mockReturnValue(
      new Promise((resolve) => {
        resolveUpdate = resolve;
      }),
    );
    const user = userEvent.setup();

    render(
      <AdminUserStatusConfirmDialog
        open
        onOpenChange={vi.fn()}
        user={ACTIVE_USER}
        onUpdated={vi.fn()}
      />,
    );

    const button = screen.getByRole("button", { name: /deactivat/i });
    await user.click(button);
    await user.click(button);

    expect(mockUpdateAdminUserStatus).toHaveBeenCalledTimes(1);
    resolveUpdate({ ok: true, status: 200, data: INACTIVE_USER });
  });
});
