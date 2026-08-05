import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/lib/academics/client", () => ({
  createGradeLevel: vi.fn(),
  updateGradeLevel: vi.fn(),
}));

import { CurriculumStatusConfirmDialog } from "@/components/academics/curriculum-status-confirm-dialog";
import { GradeLevelFormDialog } from "@/components/academics/grade-level-form-dialog";
import { createGradeLevel } from "@/lib/academics/client";

const mockCreate = vi.mocked(createGradeLevel);

describe("mutation form accessibility", () => {
  it("associates every form field with an accessible label", async () => {
    render(
      <GradeLevelFormDialog
        mode="create"
        open
        onOpenChange={() => {}}
        onSaved={() => {}}
      />,
    );

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText(/^name/i)).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^position/i)).toBeInTheDocument();
    expect(
      within(dialog).getByRole("checkbox", { name: "Active" }),
    ).toBeInTheDocument();
  });

  it("can be dismissed via the Close control while idle", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <GradeLevelFormDialog
        mode="create"
        open
        onOpenChange={onOpenChange}
        onSaved={() => {}}
      />,
    );

    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: /close/i }));

    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("announces submission status via a visible, readable button state", async () => {
    let resolveCreate: (value: unknown) => void = () => {};
    mockCreate.mockReturnValue(
      new Promise((resolve) => {
        resolveCreate = resolve;
      }),
    );
    const user = userEvent.setup();
    render(
      <GradeLevelFormDialog
        mode="create"
        open
        onOpenChange={() => {}}
        onSaved={() => {}}
      />,
    );

    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/^name/i), "Level Gamma");
    await user.type(within(dialog).getByLabelText(/^position/i), "3");
    await user.click(
      within(dialog).getByRole("button", { name: /create grade level/i }),
    );

    expect(
      within(dialog).getByRole("button", { name: /creating…/i }),
    ).toBeInTheDocument();

    resolveCreate({
      ok: true,
      status: 201,
      data: { id: 3, name: "Level Gamma", position: 3, is_active: true },
    });
    await waitFor(() =>
      expect(mockCreate).toHaveBeenCalledTimes(1),
    );
  });

  it("keeps the Close control disabled while a submission is pending", async () => {
    mockCreate.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    render(
      <GradeLevelFormDialog
        mode="create"
        open
        onOpenChange={() => {}}
        onSaved={() => {}}
      />,
    );

    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/^name/i), "Level Gamma");
    await user.type(within(dialog).getByLabelText(/^position/i), "3");
    await user.click(
      within(dialog).getByRole("button", { name: /create grade level/i }),
    );

    expect(within(dialog).getByRole("button", { name: /close/i })).toBeDisabled();
  });
});

describe("confirmation dialog accessibility", () => {
  it("supports keyboard activation of the confirm action", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn().mockResolvedValue({ ok: true, errorMessage: null });

    render(
      <CurriculumStatusConfirmDialog
        open
        onOpenChange={() => {}}
        resourceLabel="grade level"
        recordName="Level Alpha"
        isCurrentlyActive
        onConfirm={onConfirm}
      />,
    );

    const dialog = await screen.findByRole("dialog");
    const confirmButton = within(dialog).getByRole("button", {
      name: "Deactivate",
    });
    confirmButton.focus();
    await user.keyboard("{Enter}");

    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1));
  });

  it("supports dismissing the confirmation via Cancel while idle", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const onConfirm = vi.fn().mockResolvedValue({ ok: true, errorMessage: null });

    render(
      <CurriculumStatusConfirmDialog
        open
        onOpenChange={onOpenChange}
        resourceLabel="grade level"
        recordName="Level Alpha"
        isCurrentlyActive
        onConfirm={onConfirm}
      />,
    );

    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
