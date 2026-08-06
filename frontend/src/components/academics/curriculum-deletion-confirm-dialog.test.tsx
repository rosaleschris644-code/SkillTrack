import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { CurriculumDeletionConfirmDialog } from "@/components/academics/curriculum-deletion-confirm-dialog";
import type {
  CurriculumDeleteResult,
  CurriculumDeletionPreviewResult,
} from "@/lib/academics/client";
import type { CurriculumDeletionPreview } from "@/lib/academics/types";

const ALLOWED_PREVIEW: CurriculumDeletionPreview = {
  resource_type: "grade_level",
  resource_id: 1,
  is_active: false,
  requires_deactivation: false,
  has_blockers: false,
  blocker_count: 0,
  can_delete: true,
  dependencies: [],
};

const ACTIVE_BLOCKED_PREVIEW: CurriculumDeletionPreview = {
  ...ALLOWED_PREVIEW,
  is_active: true,
  requires_deactivation: true,
  can_delete: false,
};

const DEPENDENCY_BLOCKED_PREVIEW: CurriculumDeletionPreview = {
  ...ALLOWED_PREVIEW,
  has_blockers: true,
  blocker_count: 2,
  can_delete: false,
  dependencies: [
    { code: "sections", label: "Sections", count: 2 },
    { code: "assessments", label: "Assessments", count: 1 },
  ],
};

function ok(data: CurriculumDeletionPreview): CurriculumDeletionPreviewResult {
  return { ok: true, status: 200, data };
}

function renderDialog(
  overrides: Partial<{
    open: boolean;
    onOpenChange: (open: boolean) => void;
    previewDeletion: (
      signal: AbortSignal,
    ) => Promise<CurriculumDeletionPreviewResult>;
    deleteRecord: (signal: AbortSignal) => Promise<CurriculumDeleteResult>;
    onDeleted: () => void;
  }> = {},
) {
  const props = {
    open: true,
    onOpenChange: vi.fn(),
    resourceLabel: "grade level",
    recordName: "Level Alpha",
    previewDeletion: vi.fn().mockResolvedValue(ok(ALLOWED_PREVIEW)),
    deleteRecord: vi.fn().mockResolvedValue({ ok: true, status: 204 }),
    onDeleted: vi.fn(),
    ...overrides,
  };
  const view = render(<CurriculumDeletionConfirmDialog {...props} />);
  return { ...view, props };
}

async function confirmButton() {
  return screen.findByRole("button", { name: /permanently delete/i });
}

describe("CurriculumDeletionConfirmDialog — preview lifecycle", () => {
  it("does not request a preview while closed", () => {
    const previewDeletion = vi.fn().mockReturnValue(new Promise(() => {}));
    renderDialog({ open: false, previewDeletion });
    expect(previewDeletion).not.toHaveBeenCalled();
  });

  it("begins the preview request once opened", async () => {
    const previewDeletion = vi.fn().mockResolvedValue(ok(ALLOWED_PREVIEW));
    renderDialog({ previewDeletion });
    await waitFor(() => expect(previewDeletion).toHaveBeenCalledTimes(1));
  });

  it("shows a loading state before the preview resolves", async () => {
    renderDialog({ previewDeletion: vi.fn().mockReturnValue(new Promise(() => {})) });
    expect(
      await screen.findByText(/checking dependencies/i),
    ).toBeInTheDocument();
    expect(await confirmButton()).toBeDisabled();
  });

  it("enables confirmation once an allowed preview resolves", async () => {
    renderDialog({ previewDeletion: vi.fn().mockResolvedValue(ok(ALLOWED_PREVIEW)) });
    await waitFor(async () => expect(await confirmButton()).toBeEnabled());
  });

  it("disables confirmation and explains the active-record block", async () => {
    renderDialog({
      previewDeletion: vi.fn().mockResolvedValue(ok(ACTIVE_BLOCKED_PREVIEW)),
    });
    await screen.findByText(/is still active/i);
    expect(await confirmButton()).toBeDisabled();
  });

  it("disables confirmation and renders backend-provided dependency labels/counts", async () => {
    renderDialog({
      previewDeletion: vi.fn().mockResolvedValue(ok(DEPENDENCY_BLOCKED_PREVIEW)),
    });
    expect(await confirmButton()).toBeDisabled();
    expect(await screen.findByText("Sections (2)")).toBeInTheDocument();
    expect(screen.getByText("Assessments (1)")).toBeInTheDocument();
  });

  it("shows a retry action on preview failure and recovers on retry", async () => {
    const previewDeletion = vi.fn();
    previewDeletion.mockResolvedValueOnce({ ok: false, status: 500 });
    previewDeletion.mockResolvedValueOnce(ok(ALLOWED_PREVIEW));
    const user = userEvent.setup();
    renderDialog({ previewDeletion });

    const retry = await screen.findByRole("button", { name: /try again/i });
    expect(await confirmButton()).toBeDisabled();

    await user.click(retry);

    await waitFor(async () => expect(await confirmButton()).toBeEnabled());
    expect(previewDeletion).toHaveBeenCalledTimes(2);
  });

  it("does not let a stale aborted preview overwrite a newer request's result", async () => {
    let resolveFirst: (value: CurriculumDeletionPreviewResult) => void = () => {};
    const previewDeletion = vi.fn();
    previewDeletion.mockImplementationOnce(
      () =>
        new Promise<CurriculumDeletionPreviewResult>((resolve) => {
          resolveFirst = resolve;
        }),
    );
    previewDeletion.mockResolvedValueOnce(ok(ACTIVE_BLOCKED_PREVIEW));

    const { rerender, props } = renderDialog({ previewDeletion });
    await waitFor(() => expect(previewDeletion).toHaveBeenCalledTimes(1));

    rerender(<CurriculumDeletionConfirmDialog {...props} open={false} />);
    rerender(<CurriculumDeletionConfirmDialog {...props} open />);

    await waitFor(() => expect(previewDeletion).toHaveBeenCalledTimes(2));
    await screen.findByText(/is still active/i);

    resolveFirst(ok(ALLOWED_PREVIEW));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(screen.getByText(/is still active/i)).toBeInTheDocument();
    expect(await confirmButton()).toBeDisabled();
  });
});

describe("CurriculumDeletionConfirmDialog — delete lifecycle", () => {
  it("sends no DELETE request before explicit confirmation", async () => {
    const deleteRecord = vi.fn().mockResolvedValue({ ok: true, status: 204 });
    renderDialog({ deleteRecord });
    await waitFor(async () => expect(await confirmButton()).toBeEnabled());
    expect(deleteRecord).not.toHaveBeenCalled();
  });

  it("closes the dialog and calls onDeleted exactly once on a 204 success", async () => {
    const deleteRecord = vi.fn().mockResolvedValue({ ok: true, status: 204 });
    const onOpenChange = vi.fn();
    const onDeleted = vi.fn();
    const user = userEvent.setup();
    renderDialog({ deleteRecord, onOpenChange, onDeleted });

    await user.click(await confirmButton());

    await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("blocks a duplicate confirmation while a delete is pending", async () => {
    const deleteRecord = vi.fn().mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    renderDialog({ deleteRecord });

    const button = await confirmButton();
    await user.click(button);
    await user.click(button);

    expect(deleteRecord).toHaveBeenCalledTimes(1);
  });

  it("disables Close, Cancel, and confirmation while a delete is pending", async () => {
    const deleteRecord = vi.fn().mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    renderDialog({ deleteRecord });

    await user.click(await confirmButton());

    expect(await screen.findByRole("button", { name: /deleting/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(screen.getByRole("button", { name: /close/i })).toBeDisabled();
  });

  it("keeps the dialog open, does not call onDeleted, and shows a deletion-specific error on failure", async () => {
    const deleteRecord = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      error: {
        status: 500,
        code: null,
        detail: "We could not delete the grade level. Please try again.",
        blocker_count: null,
        dependencies: [],
      },
    });
    const onOpenChange = vi.fn();
    const onDeleted = vi.fn();
    const user = userEvent.setup();
    renderDialog({ deleteRecord, onOpenChange, onDeleted });

    await user.click(await confirmButton());

    await screen.findByText(
      "We could not delete the grade level. Please try again.",
    );
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it("does not call onDeleted when the dialog unmounts mid-delete", async () => {
    let resolveDelete: (value: CurriculumDeleteResult) => void = () => {};
    const deleteRecord = vi.fn().mockReturnValue(
      new Promise<CurriculumDeleteResult>((resolve) => {
        resolveDelete = resolve;
      }),
    );
    const onDeleted = vi.fn();
    const user = userEvent.setup();
    const { unmount } = renderDialog({ deleteRecord, onDeleted });

    await user.click(await confirmButton());
    await waitFor(() => expect(deleteRecord).toHaveBeenCalledTimes(1));

    unmount();
    resolveDelete({ ok: true, status: 204 });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(onDeleted).not.toHaveBeenCalled();
  });
});

describe("CurriculumDeletionConfirmDialog — 409/race handling", () => {
  it("keeps the dialog open and refreshes the preview after an active_record 409", async () => {
    const previewDeletion = vi.fn();
    previewDeletion.mockResolvedValueOnce(ok(ALLOWED_PREVIEW));
    previewDeletion.mockResolvedValueOnce(ok(ACTIVE_BLOCKED_PREVIEW));
    const deleteRecord = vi.fn().mockResolvedValue({
      ok: false,
      status: 409,
      error: {
        status: 409,
        code: "active_record",
        detail: "Deactivate this record before it can be permanently deleted.",
        blocker_count: null,
        dependencies: [],
      },
    });
    const onOpenChange = vi.fn();
    const onDeleted = vi.fn();
    const user = userEvent.setup();
    renderDialog({ previewDeletion, deleteRecord, onOpenChange, onDeleted });

    await user.click(await confirmButton());

    await screen.findByText(
      "Deactivate this record before it can be permanently deleted.",
    );
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(onDeleted).not.toHaveBeenCalled();
    await waitFor(() => expect(previewDeletion).toHaveBeenCalledTimes(2));
    await waitFor(async () => expect(await confirmButton()).toBeDisabled());
  });

  it("displays returned dependency details immediately on a has_dependencies 409, before the refresh resolves", async () => {
    const previewDeletion = vi.fn();
    previewDeletion.mockResolvedValueOnce(ok(ALLOWED_PREVIEW));
    previewDeletion.mockReturnValueOnce(new Promise(() => {}));
    const deleteRecord = vi.fn().mockResolvedValue({
      ok: false,
      status: 409,
      error: {
        status: 409,
        code: "has_dependencies",
        detail:
          "This record still has dependent data and cannot be permanently deleted.",
        blocker_count: 3,
        dependencies: [{ code: "sections", label: "Sections", count: 3 }],
      },
    });
    const user = userEvent.setup();
    renderDialog({ previewDeletion, deleteRecord });

    await user.click(await confirmButton());

    expect(await screen.findByText("Sections (3)")).toBeInTheDocument();
    await waitFor(() => expect(previewDeletion).toHaveBeenCalledTimes(2));
    await waitFor(async () => expect(await confirmButton()).toBeDisabled());
  });

  it("keeps the dialog open and refreshes the preview after a deletion_conflict race error", async () => {
    const previewDeletion = vi.fn();
    previewDeletion.mockResolvedValueOnce(ok(ALLOWED_PREVIEW));
    previewDeletion.mockResolvedValueOnce(ok(DEPENDENCY_BLOCKED_PREVIEW));
    const deleteRecord = vi.fn().mockResolvedValue({
      ok: false,
      status: 409,
      error: {
        status: 409,
        code: "deletion_conflict",
        detail:
          "This record's dependencies changed and it can no longer be safely deleted.",
        blocker_count: null,
        dependencies: [],
      },
    });
    const onOpenChange = vi.fn();
    const user = userEvent.setup();
    renderDialog({ previewDeletion, deleteRecord, onOpenChange });

    await user.click(await confirmButton());

    await screen.findByText(
      "This record's dependencies changed and it can no longer be safely deleted.",
    );
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    await waitFor(() => expect(previewDeletion).toHaveBeenCalledTimes(2));
  });
});

describe("CurriculumDeletionConfirmDialog — accessibility and content", () => {
  it("renders an accessible permanently-delete title", async () => {
    renderDialog();
    expect(
      await screen.findByRole("dialog", {
        name: /permanently delete grade level/i,
      }),
    ).toBeInTheDocument();
  });

  it("renders no typed-confirmation input", async () => {
    renderDialog({ previewDeletion: vi.fn().mockResolvedValue(ok(ALLOWED_PREVIEW)) });
    await confirmButton();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("mentions the record name and the permanent, irreversible nature of the action", async () => {
    renderDialog({ previewDeletion: vi.fn().mockResolvedValue(ok(ALLOWED_PREVIEW)) });
    await confirmButton();
    expect(screen.getByText(/Level Alpha/)).toBeInTheDocument();
    expect(screen.getByText(/cannot be undone/i)).toBeInTheDocument();
    expect(screen.getByText(/deactivate it/i)).toBeInTheDocument();
  });
});
