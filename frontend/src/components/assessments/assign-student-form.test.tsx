import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import {
  AssignStudentForm,
  parseLocalDateTime,
} from "@/components/assessments/assign-student-form";

const student = {
  id: 31,
  username: "student-one",
  first_name: "Student",
  last_name: "One",
};

function renderForm(onAssign = vi.fn()) {
  render(
    <AssignStudentForm
      availableStudents={[student]}
      studentsLoading={false}
      studentsError={null}
      assignmentDisabled={false}
      disabledReason={null}
      controlsDisabled={false}
      isSubmitting={false}
      onAssign={onAssign}
    />,
  );
  return onAssign;
}

describe("AssignStudentForm scheduling", () => {
  it("defaults late submissions off and explicitly sends opt-in", async () => {
    const user = userEvent.setup();
    const onAssign = renderForm();
    const checkbox = screen.getByRole("checkbox", { name: "Allow Late Submissions" });
    expect(checkbox).not.toBeChecked();
    await user.selectOptions(screen.getByLabelText("Student"), "31");
    await user.click(checkbox);
    await user.click(screen.getByRole("button", { name: "Assign student" }));
    expect(onAssign).toHaveBeenCalledWith({ student_id: 31, allow_late_submissions: true });
  });
  it("rejects malformed and impossible local date-time values", () => {
    expect(parseLocalDateTime("not-a-date")).toBeNull();
    expect(parseLocalDateTime("2026-02-30T09:00")).toBeNull();
    expect(parseLocalDateTime("2026-10-02T09:15")).not.toBeNull();
  });

  it.each([
    ["unscheduled", "", "", {}],
    [
      "opening only",
      "2026-10-02T09:15",
      "",
      { available_from: new Date(2026, 9, 2, 9, 15).toISOString() },
    ],
    [
      "deadline only",
      "",
      "2026-10-03T16:30",
      { due_at: new Date(2026, 9, 3, 16, 30).toISOString() },
    ],
    [
      "opening and deadline",
      "2026-10-02T09:15",
      "2026-10-03T16:30",
      {
        available_from: new Date(2026, 9, 2, 9, 15).toISOString(),
        due_at: new Date(2026, 9, 3, 16, 30).toISOString(),
      },
    ],
  ])(
    "submits a timezone-aware payload for %s",
    async (_label, availableFrom, dueAt, expectedSchedule) => {
      const user = userEvent.setup();
      const onAssign = renderForm();

      await user.selectOptions(screen.getByLabelText("Student"), "31");
      if (availableFrom) {
        fireEvent.change(screen.getByLabelText("Opens at (optional)"), {
          target: { value: availableFrom },
        });
      }
      if (dueAt) {
        fireEvent.change(screen.getByLabelText("Deadline (optional)"), {
          target: { value: dueAt },
        });
      }
      await user.click(screen.getByRole("button", { name: "Assign student" }));

      expect(onAssign).toHaveBeenCalledWith({
        student_id: 31,
        ...expectedSchedule,
      });
    },
  );

  it("blocks an equal or reversed schedule with an accessible field error", async () => {
    const user = userEvent.setup();
    const onAssign = renderForm();

    await user.selectOptions(screen.getByLabelText("Student"), "31");
    fireEvent.change(screen.getByLabelText("Opens at (optional)"), {
      target: { value: "2026-10-03T16:30" },
    });
    fireEvent.change(screen.getByLabelText("Deadline (optional)"), {
      target: { value: "2026-10-02T09:15" },
    });
    await user.click(screen.getByRole("button", { name: "Assign student" }));

    expect(onAssign).not.toHaveBeenCalled();
    expect(
      screen.getByText("Deadline must be later than the opening time."),
    ).toHaveAttribute("role", "alert");
    expect(screen.getByLabelText("Deadline (optional)")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  it("labels both date controls and explains their local-time basis", () => {
    renderForm();

    expect(screen.getByLabelText("Opens at (optional)")).toHaveAttribute(
      "type",
      "datetime-local",
    );
    expect(screen.getByLabelText("Deadline (optional)")).toHaveAttribute(
      "type",
      "datetime-local",
    );
    expect(
      screen.getByText("Schedule times use your current local timezone."),
    ).toBeInTheDocument();
  });
});
