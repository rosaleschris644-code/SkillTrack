import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockDeleteAssignment = vi.fn();

vi.mock("@/lib/academics/client", () => ({
  deleteTeacherClassAssignment: (...args: unknown[]) =>
    mockDeleteAssignment(...args),
}));

import { TeacherClassAssignmentRemoveDialog } from "@/components/academics/teacher-class-assignment-remove-dialog";

const ASSIGNMENT = {
  id: 27,
  teaching_class: {
    id: 18,
    section: {
      id: 12,
      name: "Rizal",
      academic_year: {
        id: 4,
        name: "2026-2027",
        starts_on: "2026-06-01",
        ends_on: "2027-03-31",
        is_active: true,
      },
      grade_level: {
        id: 7,
        name: "Grade 7",
        position: 7,
        is_active: true,
      },
    },
    subject: { id: 9, name: "Mathematics", is_active: true },
    is_active: true,
  },
  teacher: {
    id: 31,
    username: "ada",
    first_name: "Ada",
    last_name: "Lovelace",
    is_active: true,
  },
  role: "PRIMARY" as const,
  start_date: "2026-06-01",
  end_date: null,
  effective_end_date: "2027-03-31",
  status: "CURRENT" as const,
};

beforeEach(() => {
  mockDeleteAssignment.mockReset();
});

function renderDialog(onRemoved = vi.fn(), onOpenChange = vi.fn()) {
  render(
    <TeacherClassAssignmentRemoveDialog
      open
      assignment={ASSIGNMENT}
      onOpenChange={onOpenChange}
      onRemoved={onRemoved}
    />,
  );
}

describe("TeacherClassAssignmentRemoveDialog", () => {
  it("requires confirmation and explains the End date alternative", () => {
    renderDialog();

    expect(screen.getByRole("dialog", { name: "Remove Teacher Assignment" })).toBeInTheDocument();
    expect(screen.getByText(/permanently removes the assignment/i)).toBeInTheDocument();
    expect(screen.getByText(/edit the End date instead/i)).toBeInTheDocument();
    expect(mockDeleteAssignment).not.toHaveBeenCalled();
  });

  it("removes only after a successful 204 response", async () => {
    mockDeleteAssignment.mockResolvedValue({ ok: true, status: 204 });
    const onRemoved = vi.fn();
    const onOpenChange = vi.fn();
    const user = userEvent.setup();
    renderDialog(onRemoved, onOpenChange);

    await user.click(screen.getByRole("button", { name: "Remove Assignment" }));

    expect(mockDeleteAssignment).toHaveBeenCalledWith(
      27,
      expect.any(AbortSignal),
    );
    expect(onRemoved).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("shows backend coverage errors and keeps the dialog open", async () => {
    mockDeleteAssignment.mockResolvedValue({
      ok: false,
      status: 400,
      fieldErrors: {
        teaching_class:
          "This change would leave a co-teacher assignment without coverage.",
      },
      nonFieldError: null,
    });
    const onRemoved = vi.fn();
    const onOpenChange = vi.fn();
    const user = userEvent.setup();
    renderDialog(onRemoved, onOpenChange);

    await user.click(screen.getByRole("button", { name: "Remove Assignment" }));

    expect(await screen.findByText(/leave a co-teacher assignment without coverage/i)).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(onRemoved).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("prevents duplicate removal and disables closing while pending", async () => {
    mockDeleteAssignment.mockReturnValue(new Promise(() => {}));
    renderDialog();
    const remove = screen.getByRole("button", { name: "Remove Assignment" });

    fireEvent.click(remove);
    fireEvent.click(remove);

    await waitFor(() => expect(mockDeleteAssignment).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button", { name: /removing/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /cancel/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Close" })).toBeDisabled();
  });
});
