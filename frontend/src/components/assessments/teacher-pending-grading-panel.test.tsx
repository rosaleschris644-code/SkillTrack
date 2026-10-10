import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  reviewPendingStudentAnswer: vi.fn(),
}));

vi.mock("@/lib/assessments/client", () => ({
  reviewPendingStudentAnswer: (...args: unknown[]) =>
    mocks.reviewPendingStudentAnswer(...args),
}));

import { TeacherPendingGradingPanel } from "@/components/assessments/teacher-pending-grading-panel";
import type { TeacherResultDetail } from "@/lib/assessments/types";

const pendingResult: TeacherResultDetail = {
  id: 44,
  assignment_id: 12,
  assessment_id: 7,
  assessment_title: "Written responses",
  student_id: 5,
  student_username: "student",
  student_first_name: "Student",
  student_last_name: "One",
  status: "SUBMITTED",
  submitted_at: "2026-10-10T08:00:00Z",
  earned_points: 0,
  total_points: 5,
  percentage: null,
  skill_breakdown: [],
  attempt_number: 1,
  is_official: false,
  grading_pending: true,
  pending_answers: [
    {
      id: 55,
      question_id: 66,
      question_prompt: "Name the process.",
      question_type: "SHORT_ANSWER",
      question_points: 5,
      text_response: "Student wording",
      enumeration_response: null,
      accepted_answer_groups: [
        {
          id: 77,
          position: 1,
          alternatives: [{ id: 88, text: "Expected wording" }],
        },
      ],
    },
  ],
};

const finalizedResult: TeacherResultDetail = {
  ...pendingResult,
  status: "SCORED",
  earned_points: 5,
  percentage: 100,
  grading_pending: false,
  pending_answers: [],
  is_official: true,
};

beforeEach(() => {
  mocks.reviewPendingStudentAnswer.mockReset();
});

describe("TeacherPendingGradingPanel", () => {
  it("requires confirmation and sends one exact binary grading decision", async () => {
    const user = userEvent.setup();
    const onResultChange = vi.fn();
    mocks.reviewPendingStudentAnswer.mockResolvedValue({
      ok: true,
      status: 200,
      data: finalizedResult,
    });

    render(
      <TeacherPendingGradingPanel
        assessmentId={7}
        result={pendingResult}
        onResultChange={onResultChange}
        onReload={vi.fn()}
      />,
    );

    expect(screen.getByText("Student wording")).toBeInTheDocument();
    expect(screen.getByText("Expected wording")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Accept as correct" }));
    expect(mocks.reviewPendingStudentAnswer).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Confirm decision" }));

    expect(mocks.reviewPendingStudentAnswer).toHaveBeenCalledWith(
      7,
      44,
      55,
      "accept",
      expect.any(AbortSignal),
    );
    expect(onResultChange).toHaveBeenCalledWith(finalizedResult);
  });

  it("prevents duplicate grading dispatch while a request is pending", async () => {
    const user = userEvent.setup();
    let resolveRequest: (value: unknown) => void;
    mocks.reviewPendingStudentAnswer.mockReturnValue(
      new Promise((resolve) => {
        resolveRequest = resolve;
      }),
    );

    render(
      <TeacherPendingGradingPanel
        assessmentId={7}
        result={pendingResult}
        onResultChange={vi.fn()}
        onReload={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Mark incorrect" }));
    const confirm = screen.getByRole("button", { name: "Confirm decision" });
    await user.click(confirm);
    await user.click(confirm);
    expect(mocks.reviewPendingStudentAnswer).toHaveBeenCalledTimes(1);

    resolveRequest!({ ok: true, status: 200, data: finalizedResult });
  });

  it("keeps a concurrent conflict safe and provides an explicit reload", async () => {
    const user = userEvent.setup();
    const onReload = vi.fn();
    mocks.reviewPendingStudentAnswer.mockResolvedValue({
      ok: false,
      status: 409,
      error: {
        code: "grading.invalid_transition",
        detail: "This answer is no longer awaiting teacher review.",
      },
    });

    render(
      <TeacherPendingGradingPanel
        assessmentId={7}
        result={pendingResult}
        onResultChange={vi.fn()}
        onReload={onReload}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Mark incorrect" }));
    await user.click(screen.getByRole("button", { name: "Confirm decision" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "already reviewed",
    );
    await user.click(screen.getByRole("button", { name: "Reload result" }));
    expect(onReload).toHaveBeenCalledOnce();
  });
});
