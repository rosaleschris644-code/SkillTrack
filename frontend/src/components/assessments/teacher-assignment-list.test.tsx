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
  has_submission_history: false,
  current_attempt_number: 1,
  current_attempt_status: "READY",
  can_grant_retake: false,
};

function renderList(
  assignments: TeacherAssignmentListItem[],
  onUnassign = vi.fn(),
  options: {
    retakeConfirmationId?: number | null;
    onRequestRetake?: (assignment: TeacherAssignmentListItem) => void;
    onConfirmRetake?: (assignment: TeacherAssignmentListItem) => void;
    onCancelRetake?: () => void;
  } = {},
) {
  render(
    <TeacherAssignmentList
      assignments={assignments}
      pendingUnassignId={null}
      pendingRetakeId={null}
      retakeConfirmationId={options.retakeConfirmationId ?? null}
      controlsDisabled={false}
      assignmentAllowed
      onUnassign={onUnassign}
      onRequestRetake={options.onRequestRetake ?? vi.fn()}
      onConfirmRetake={options.onConfirmRetake ?? vi.fn()}
      onCancelRetake={options.onCancelRetake ?? vi.fn()}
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
        year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
      }).format(new Date(availableFrom)),
    );
    expect(document.querySelector(`time[datetime="${dueAt}"]`)).toHaveTextContent(
      new Intl.DateTimeFormat("en", {
        year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
      }).format(new Date(dueAt)),
    );
  });

  it("states when schedule limits are unset", () => {
    renderList([baseAssignment]);

    expect(screen.getByText("No opening time")).toBeInTheDocument();
    expect(screen.getByText("No deadline")).toBeInTheDocument();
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

    expect(onUnassign).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onUnassign).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Unassign Student One" }));
    await user.click(screen.getByRole("button", { name: "Confirm unassignment" }));
    expect(onUnassign).toHaveBeenCalledExactlyOnceWith(baseAssignment);
  });

  it("requires explicit confirmation for an eligible one-time retake", async () => {
    const user = userEvent.setup();
    const onRequestRetake = vi.fn();
    const onConfirmRetake = vi.fn();
    const eligible = {
      ...baseAssignment,
      is_submitted: true,
      has_submission_history: true,
      current_attempt_status: "COMPLETED" as const,
      can_grant_retake: true,
    };
    const { rerender } = render(
      <TeacherAssignmentList
        assignments={[eligible]}
        pendingUnassignId={null}
        pendingRetakeId={null}
        retakeConfirmationId={null}
        controlsDisabled={false}
        assignmentAllowed
        onUnassign={vi.fn()}
        onRequestRetake={onRequestRetake}
        onConfirmRetake={onConfirmRetake}
        onCancelRetake={vi.fn()}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: "Grant retake to Student One" }),
    );
    expect(onRequestRetake).toHaveBeenCalledWith(eligible);

    rerender(
      <TeacherAssignmentList
        assignments={[eligible]}
        pendingUnassignId={null}
        pendingRetakeId={null}
        retakeConfirmationId={eligible.id}
        controlsDisabled={false}
        assignmentAllowed
        onUnassign={vi.fn()}
        onRequestRetake={onRequestRetake}
        onConfirmRetake={onConfirmRetake}
        onCancelRetake={vi.fn()}
      />,
    );
    expect(screen.getByText("Grant one final retake?")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Confirm retake" }));
    expect(onConfirmRetake).toHaveBeenCalledWith(eligible);
  });

  it("does not expose another grant after Attempt 2 exists", () => {
    renderList([
      {
        ...baseAssignment,
        has_submission_history: true,
        current_attempt_number: 2,
        current_attempt_status: "READY",
        can_grant_retake: false,
      },
    ]);

    expect(screen.getByText("Retake ready")).toBeInTheDocument();
    expect(screen.getByText("Retake ready")).toHaveAttribute("data-assignment-status", "READY");
    expect(screen.queryByRole("button", { name: /grant retake/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /unassign/i })).not.toBeInTheDocument();
  });

  it.each([
    ["ACTIVE", "Retake in progress"],
    ["EXPIRED", "Retake expired"],
  ] as const)(
    "shows status-specific copy for an unsubmitted %s retake",
    (currentAttemptStatus, statusLabel) => {
      renderList([
        {
          ...baseAssignment,
          has_submission_history: true,
          current_attempt_number: 2,
          current_attempt_status: currentAttemptStatus,
          can_grant_retake: false,
        },
      ]);

      expect(screen.getByText(statusLabel)).toHaveAttribute("data-assignment-status", currentAttemptStatus);
      expect(screen.queryByText("Retake ready")).not.toBeInTheDocument();
    },
  );
});
