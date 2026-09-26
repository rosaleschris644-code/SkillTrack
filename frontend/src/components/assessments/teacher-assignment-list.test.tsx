import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { TeacherAssignmentList } from "@/components/assessments/teacher-assignment-list";
import type { TeacherAssignmentListItem } from "@/lib/assessments/types";

const baseAssignment: TeacherAssignmentListItem = {
  id: 21,
  student_id: 31,
  student_username: "student-one",
  student_first_name: "Student",
  student_last_name: "One",
  available_from: null,
  due_at: null,
  assigned_at: "2026-09-21T00:00:00Z",
  is_submitted: false,
};

function renderList(
  assignments: TeacherAssignmentListItem[],
  onUnassign = vi.fn(),
) {
  render(
    <TeacherAssignmentList
      assignments={assignments}
      pendingUnassignId={null}
      controlsDisabled={false}
      assignmentAllowed
      onUnassign={onUnassign}
    />,
  );
  return onUnassign;
}

describe("TeacherAssignmentList schedules", () => {
  it("shows configured opening and deadline in the viewer's local timezone", () => {
    const availableFrom = "2026-10-02T01:15:00Z";
    const dueAt = "2026-10-03T08:30:00Z";
    renderList([
      { ...baseAssignment, available_from: availableFrom, due_at: dueAt },
    ]);

    expect(screen.getByText("Opens")).toBeInTheDocument();
    expect(screen.getByText("Deadline")).toBeInTheDocument();
    expect(document.querySelector(`time[datetime="${availableFrom}"]`)).toHaveTextContent(
      new Intl.DateTimeFormat("en", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(availableFrom)),
    );
    expect(document.querySelector(`time[datetime="${dueAt}"]`)).toHaveTextContent(
      new Intl.DateTimeFormat("en", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(dueAt)),
    );
  });

  it("keeps unscheduled assignments free of schedule labels", () => {
    renderList([baseAssignment]);

    expect(screen.queryByText("Opens")).not.toBeInTheDocument();
    expect(screen.queryByText("Deadline")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Unassign Student One" }),
    ).toBeEnabled();
  });

  it("preserves the existing unassignment action", async () => {
    const user = userEvent.setup();
    const onUnassign = renderList([baseAssignment]);

    await user.click(
      screen.getByRole("button", { name: "Unassign Student One" }),
    );

    expect(onUnassign).toHaveBeenCalledWith(baseAssignment);
  });
});
