import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mockLoadUsers = vi.fn();
const mockCreate = vi.fn();
vi.mock("@/lib/accounts/client", () => ({ loadAdminUsers: (...args: unknown[]) => mockLoadUsers(...args) }));
vi.mock("@/lib/admin-parent-links/client", () => ({ createAdminParentLearnerLink: (...args: unknown[]) => mockCreate(...args) }));

import { AdminParentLearnerLinkCreateDialog } from "@/components/admin/admin-parent-learner-link-create-dialog";

const PARENT = { id: 10, role: "PARENT", username: "pat.parent", first_name: "Pat", last_name: "Parent", email: "pat@example.com", is_active: true };
const STUDENT = { id: 20, role: "STUDENT", username: "lee.learner", first_name: "Lee", last_name: "Learner", email: "", is_active: true };
const LINK = { id: 7, parent: PARENT, student: STUDENT, is_verified: false, created_at: "2026-09-21T08:30:00Z", updated_at: "2026-09-21T08:30:00Z" };

beforeEach(() => {
  mockLoadUsers.mockReset();
  mockCreate.mockReset();
  mockLoadUsers.mockImplementation((filters: { role: string }) => Promise.resolve({ ok: true, status: 200, data: filters.role === "PARENT" ? [PARENT] : [STUDENT] }));
});

describe("AdminParentLearnerLinkCreateDialog", () => {
  it("loads only active Parent and Student options and never mutates before submit", async () => {
    const user = userEvent.setup();
    render(<AdminParentLearnerLinkCreateDialog onOpenChange={vi.fn()} onCreated={vi.fn()} />);
    const dialog = screen.getByRole("dialog", { name: "Link parent and learner" });
    expect(within(dialog).getByText("Loading active accounts…")).toBeInTheDocument();
    await waitFor(() => expect(mockLoadUsers).toHaveBeenCalledTimes(2));
    expect(mockLoadUsers).toHaveBeenCalledWith({ role: "PARENT", status: "active" }, expect.any(AbortSignal));
    expect(mockLoadUsers).toHaveBeenCalledWith({ role: "STUDENT", status: "active" }, expect.any(AbortSignal));
    expect(await within(dialog).findByRole("option", { name: /Pat Parent.*pat.parent/ })).toBeInTheDocument();
    expect(within(dialog).getByRole("option", { name: /Lee Learner.*lee.learner/ })).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Create link" }));
    expect(within(dialog).getByText("Select an active Parent account.")).toBeInTheDocument();
    expect(within(dialog).getByText("Select an active Learner account.")).toBeInTheDocument();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("submits exact numeric IDs, leaves link unverified, and closes on success", async () => {
    mockCreate.mockResolvedValue({ ok: true, status: 201, data: LINK });
    const onCreated = vi.fn();
    const onOpenChange = vi.fn();
    const user = userEvent.setup();
    render(<AdminParentLearnerLinkCreateDialog onOpenChange={onOpenChange} onCreated={onCreated} />);
    const dialog = screen.getByRole("dialog");
    await within(dialog).findByRole("option", { name: /Pat Parent/ });
    await user.selectOptions(within(dialog).getByLabelText(/Parent account/), "10");
    await user.selectOptions(within(dialog).getByLabelText(/Learner account/), "20");
    await user.click(within(dialog).getByRole("button", { name: "Create link" }));
    await waitFor(() => expect(mockCreate).toHaveBeenCalledWith({ parent_id: 10, student_id: 20 }, expect.any(AbortSignal)));
    expect(onCreated).toHaveBeenCalledWith(LINK);
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(within(dialog).getByText(/New relationships start unverified/)).toBeInTheDocument();
  });

  it("shows duplicate and structured field errors without closing", async () => {
    mockCreate.mockResolvedValueOnce({ ok: false, kind: "duplicate", status: 409, data: { detail: "This parent and learner are already linked." } });
    mockCreate.mockResolvedValueOnce({ ok: false, kind: "validation", status: 400, errors: { parent_id: ["Parent is unavailable."], student_id: ["Student is unavailable."] } });
    const user = userEvent.setup();
    render(<AdminParentLearnerLinkCreateDialog onOpenChange={vi.fn()} onCreated={vi.fn()} />);
    const dialog = screen.getByRole("dialog");
    await within(dialog).findByRole("option", { name: /Pat Parent/ });
    await user.selectOptions(within(dialog).getByLabelText(/Parent account/), "10");
    await user.selectOptions(within(dialog).getByLabelText(/Learner account/), "20");
    await user.click(within(dialog).getByRole("button", { name: "Create link" }));
    expect(await within(dialog).findByText("This parent and learner are already linked.")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Create link" }));
    expect(await within(dialog).findByText("Parent is unavailable.")).toBeInTheDocument();
    expect(within(dialog).getByText("Student is unavailable.")).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/Parent account/)).toHaveAttribute("aria-invalid", "true");
  });

  it("retries failed choices and prevents duplicate pending submissions", async () => {
    mockLoadUsers.mockResolvedValueOnce({ ok: false, status: 503 }).mockResolvedValueOnce({ ok: true, status: 200, data: [STUDENT] });
    mockLoadUsers.mockResolvedValueOnce({ ok: true, status: 200, data: [PARENT] }).mockResolvedValueOnce({ ok: true, status: 200, data: [STUDENT] });
    let resolveCreate: (value: unknown) => void = () => {};
    mockCreate.mockReturnValue(new Promise((resolve) => { resolveCreate = resolve; }));
    const user = userEvent.setup();
    render(<AdminParentLearnerLinkCreateDialog onOpenChange={vi.fn()} onCreated={vi.fn()} />);
    expect(await screen.findByText("SkillTrack is temporarily unavailable. Please try again.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create link" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByRole("option", { name: /Pat Parent/ });
    await user.selectOptions(screen.getByLabelText(/Parent account/), "10");
    await user.selectOptions(screen.getByLabelText(/Learner account/), "20");
    await user.click(screen.getByRole("button", { name: "Create link" }));
    expect(screen.getByRole("button", { name: "Creating…" })).toBeDisabled();
    expect(mockCreate).toHaveBeenCalledTimes(1);
    resolveCreate({ ok: true, status: 201, data: LINK });
  });
});
