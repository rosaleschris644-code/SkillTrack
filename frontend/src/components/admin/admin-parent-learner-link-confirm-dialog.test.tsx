import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mockSetVerified = vi.fn();
vi.mock("@/lib/admin-parent-links/client", () => ({ setAdminParentLearnerLinkVerified: (...args: unknown[]) => mockSetVerified(...args) }));

import { AdminParentLearnerLinkConfirmDialog } from "@/components/admin/admin-parent-learner-link-confirm-dialog";

const LINK = {
  id: 7,
  parent: { id: 10, username: "pat.parent", first_name: "Pat", last_name: "Parent", email: "", is_active: true },
  student: { id: 20, username: "lee.learner", first_name: "Lee", last_name: "Learner", email: "", is_active: true },
  is_verified: false,
  created_at: "2026-09-21T08:30:00Z", updated_at: "2026-09-21T08:30:00Z",
};

beforeEach(() => mockSetVerified.mockReset());

describe("AdminParentLearnerLinkConfirmDialog", () => {
  it("requires confirmation before verifying and sends true once", async () => {
    mockSetVerified.mockResolvedValue({ ok: true, status: 200, data: { ...LINK, is_verified: true } });
    const onUpdated = vi.fn();
    const user = userEvent.setup();
    render(<AdminParentLearnerLinkConfirmDialog link={LINK} onOpenChange={vi.fn()} onUpdated={onUpdated} />);
    expect(screen.getByRole("dialog", { name: "Verify link?" })).toBeInTheDocument();
    expect(screen.getByText(/approved report workflow/)).toBeInTheDocument();
    expect(mockSetVerified).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Verify link" }));
    await waitFor(() => expect(mockSetVerified).toHaveBeenCalledWith(7, true, expect.any(AbortSignal)));
    expect(onUpdated).toHaveBeenCalledWith({ ...LINK, is_verified: true });
  });

  it("warns about immediate revocation and permits unverify for inactive historical accounts", async () => {
    const historical = { ...LINK, is_verified: true, parent: { ...LINK.parent, is_active: false } };
    mockSetVerified.mockResolvedValue({ ok: true, status: 200, data: { ...historical, is_verified: false } });
    const user = userEvent.setup();
    render(<AdminParentLearnerLinkConfirmDialog link={historical} onOpenChange={vi.fn()} onUpdated={vi.fn()} />);
    expect(screen.getByText(/immediately revokes relationship-based Parent access/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Mark unverified" }));
    await waitFor(() => expect(mockSetVerified).toHaveBeenCalledWith(7, false, expect.any(AbortSignal)));
  });

  it.each([
    [{ parent_id: ["Select an active Parent account."] }, "Select an active Parent account."],
    [{ student_id: ["Select an active Student account."] }, "Select an active Student account."],
    [{ is_verified: ["Both accounts must be active."] }, "Both accounts must be active."],
    [{ non_field_errors: ["This link cannot be verified."] }, "This link cannot be verified."],
    [{ parent_id: ["Select an active Parent account."], student_id: ["Select an active Student account."] }, "Select an active Parent account."],
  ])("keeps verification errors actionable without changing the relationship: %#", async (errors, message) => {
    mockSetVerified.mockResolvedValue({ ok: false, kind: "validation", status: 400, errors });
    const onUpdated = vi.fn();
    const onOpenChange = vi.fn();
    const user = userEvent.setup();
    render(<AdminParentLearnerLinkConfirmDialog link={LINK} onOpenChange={onOpenChange} onUpdated={onUpdated} />);

    await user.click(screen.getByRole("button", { name: "Verify link" }));

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(mockSetVerified).toHaveBeenCalledTimes(1);
    expect(mockSetVerified).toHaveBeenCalledWith(7, true, expect.any(AbortSignal));
    expect(onUpdated).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Verify link?" })).toBeInTheDocument();
  });

  it("shows safe typed validation and blocks a duplicate pending request", async () => {
    let resolveUpdate: (value: unknown) => void = () => {};
    mockSetVerified.mockReturnValueOnce(new Promise((resolve) => { resolveUpdate = resolve; }));
    mockSetVerified.mockResolvedValueOnce({ ok: false, kind: "validation", status: 400, errors: { is_verified: ["Both accounts must be active."] } });
    const user = userEvent.setup();
    render(<AdminParentLearnerLinkConfirmDialog link={LINK} onOpenChange={vi.fn()} onUpdated={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Verify link" }));
    expect(screen.getByRole("button", { name: "Verify link" })).toBeDisabled();
    expect(mockSetVerified).toHaveBeenCalledTimes(1);
    resolveUpdate({ ok: false, kind: "validation", status: 400, errors: { is_verified: ["Both accounts must be active."] } });
    expect(await screen.findByText("Both accounts must be active.")).toBeInTheDocument();
  });
});
