import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requestConstructedGradingSuggestion: vi.fn(),
  requestEssayGradingSuggestion: vi.fn(),
  reviewPendingStudentAnswer: vi.fn(),
}));

vi.mock("@/lib/assessments/client", () => ({
  requestConstructedGradingSuggestion: (...args: unknown[]) => mocks.requestConstructedGradingSuggestion(...args),
  requestEssayGradingSuggestion: (...args: unknown[]) =>
    mocks.requestEssayGradingSuggestion(...args),
  reviewPendingStudentAnswer: (...args: unknown[]) =>
    mocks.reviewPendingStudentAnswer(...args),
}));

import { TeacherPendingGradingPanel } from "@/components/assessments/teacher-pending-grading-panel";
import type { TeacherResultDetail } from "@/lib/assessments/types";
import { writeGradingDraft } from "@/lib/assessments/teacher-grading-drafts";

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
  graded_essays: [],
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
      rubric_criteria: [],
      teacher_feedback: "",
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

const pendingEssayResult: TeacherResultDetail = {
  ...pendingResult,
  total_points: 5,
  pending_answers: [
    {
      id: 56,
      question_id: 67,
      question_prompt: "Explain the water cycle.",
      question_type: "ESSAY",
      question_points: 5,
      text_response: "Water evaporates and later condenses.",
      enumeration_response: null,
      accepted_answer_groups: [],
      rubric_criteria: [
        {
          id: 91,
          position: 1,
          title: "Accuracy",
          description: "Explains the stages accurately.",
          max_points: 3,
        },
        {
          id: 92,
          position: 2,
          title: "Clarity",
          description: "Communicates the explanation clearly.",
          max_points: 2,
        },
      ],
      teacher_feedback: "",
    },
  ],
};

beforeEach(() => {
  mocks.requestConstructedGradingSuggestion.mockReset();
  mocks.requestEssayGradingSuggestion.mockReset();
  mocks.reviewPendingStudentAnswer.mockReset();
});

describe("TeacherPendingGradingPanel", () => {
  it("shows enumeration advice without saving it and only submits the Teacher's independent confirmation", async () => {
    const user = userEvent.setup();
    const result: TeacherResultDetail = { ...pendingResult, pending_answers: [{
      ...pendingResult.pending_answers[0], question_type: "ENUMERATION", text_response: null,
      enumeration_response: ["Expected wording", "Unmatched wording"],
    }] };
    mocks.requestConstructedGradingSuggestion.mockResolvedValue({ ok: true, status: 200, data: {
      suggested_score: 0, reasoning: "One response was extra.", feedback: "Check the number of requested items.",
      matches: [{ response_index: 0, group_index: 0 }], unmatched_response_indices: [1], unmatched_group_indices: [],
    } });
    mocks.reviewPendingStudentAnswer.mockResolvedValue({ ok: true, status: 200, data: finalizedResult });
    render(<TeacherPendingGradingPanel assessmentId={7} result={result} onResultChange={vi.fn()} onReload={vi.fn()} allowConstructedSuggestions />);
    await user.click(screen.getByRole("button", { name: "Suggest score with AI" }));
    expect(await screen.findByText(/Suggested score: 0/)).toHaveTextContent("not a grade");
    expect(screen.getByText(/Matched: response 1/)).toBeInTheDocument();
    expect(screen.getByText("Unmatched response numbers: 2")).toBeInTheDocument();
    expect(screen.getByText(/One response was extra/)).toBeInTheDocument();
    expect(screen.getByText(/Check the number of requested items/)).toBeInTheDocument();
    expect(mocks.requestConstructedGradingSuggestion).toHaveBeenCalledExactlyOnceWith(7, 44, 55, expect.any(AbortSignal));
    expect(mocks.reviewPendingStudentAnswer).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Accept as correct" }));
    const feedback = screen.getByLabelText("Teacher feedback (optional)");
    expect(feedback).toHaveValue("");
    await user.type(feedback, "The extra wording is acceptable here.");
    expect(mocks.reviewPendingStudentAnswer).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Confirm decision" }));
    expect(mocks.reviewPendingStudentAnswer).toHaveBeenCalledExactlyOnceWith(
      7, 44, 55, { decision: "accept", feedback: "The extra wording is acceptable here." }, expect.any(AbortSignal),
    );
  });

  it("allows Short Answer manual grading when suggestions are disabled", async () => {
    const user = userEvent.setup();
    mocks.requestConstructedGradingSuggestion.mockResolvedValue({
      ok: false, status: 503, error: { code: "constructed_grading.ai_disabled" },
    });
    render(<TeacherPendingGradingPanel assessmentId={7} result={pendingResult} onResultChange={vi.fn()} onReload={vi.fn()} allowConstructedSuggestions />);
    await user.click(screen.getByRole("button", { name: "Suggest score with AI" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("You can still grade manually.");
    await user.click(screen.getByRole("button", { name: "Mark incorrect" }));
    expect(screen.getByRole("button", { name: "Confirm decision" })).toBeEnabled();
    expect(mocks.reviewPendingStudentAnswer).not.toHaveBeenCalled();
  });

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
      { decision: "accept" },
      expect.any(AbortSignal),
    );
    expect(onResultChange).toHaveBeenCalledWith(finalizedResult);
  });

  it("restores an over-maximum draft score and blocks finalization until corrected", async () => {
    const user = userEvent.setup();
    const result: TeacherResultDetail = {
      ...pendingEssayResult,
      pending_answers: [{
        ...pendingEssayResult.pending_answers[0],
        rubric_criteria: [{ ...pendingEssayResult.pending_answers[0].rubric_criteria[0], max_points: 5 }],
      }],
    };
    writeGradingDraft({ teacherId: 9, assessmentId: 7, submissionId: result.id }, 56, {
      scores: { 91: "6" },
      feedback: "Preserve this Teacher feedback.",
    });
    mocks.reviewPendingStudentAnswer.mockResolvedValue({ ok: true, status: 200, data: finalizedResult });
    render(
      <TeacherPendingGradingPanel
        assessmentId={7}
        result={result}
        recoveryTeacherId={9}
        onResultChange={vi.fn()}
        onReload={vi.fn()}
      />,
    );
    expect(await screen.findByText(/Unsaved grading edits restored/)).toBeInTheDocument();
    expect(screen.getByRole("spinbutton")).toHaveValue(6);
    expect(screen.getByRole("textbox", { name: "Teacher feedback" })).toHaveValue("Preserve this Teacher feedback.");
    await user.click(screen.getByRole("button", { name: "Review final grade" }));
    expect(await screen.findByText(/Enter a whole-number score/)).toBeInTheDocument();
    expect(mocks.reviewPendingStudentAnswer).not.toHaveBeenCalled();

    await user.clear(screen.getByRole("spinbutton"));
    await user.type(screen.getByRole("spinbutton"), "5");
    await user.click(screen.getByRole("button", { name: "Review final grade" }));
    await user.click(screen.getByRole("button", { name: "Confirm final grade" }));
    expect(mocks.reviewPendingStudentAnswer).toHaveBeenCalledWith(
      7,
      result.id,
      56,
      { rubric_scores: [{ criterion_id: 91, points_awarded: 5 }], feedback: "Preserve this Teacher feedback." },
      expect.any(AbortSignal),
    );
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

  it("requires complete rubric scores and explicit confirmation for Essay partial credit", async () => {
    const user = userEvent.setup();
    const onResultChange = vi.fn();
    mocks.reviewPendingStudentAnswer.mockResolvedValue({
      ok: true,
      status: 200,
      data: { ...finalizedResult, earned_points: 3, total_points: 5, percentage: 60 },
    });

    render(
      <TeacherPendingGradingPanel
        assessmentId={7}
        result={pendingEssayResult}
        onResultChange={onResultChange}
        onReload={vi.fn()}
      />,
    );

    expect(screen.getByText("Water evaporates and later condenses.")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Score / 3"), "2");
    await user.click(screen.getByRole("button", { name: "Review final grade" }));
    expect(screen.getByRole("alert")).toHaveTextContent("every criterion");
    expect(mocks.reviewPendingStudentAnswer).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText("Score / 2"), "1");
    await user.type(screen.getByLabelText("Teacher feedback"), "Clear but incomplete.");
    await user.click(screen.getByRole("button", { name: "Review final grade" }));
    expect(mocks.reviewPendingStudentAnswer).not.toHaveBeenCalled();
    expect(screen.getByText("Finalize this essay with 3 of 5 points?")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Confirm final grade" }));

    expect(mocks.reviewPendingStudentAnswer).toHaveBeenCalledWith(
      7,
      44,
      56,
      {
        rubric_scores: [
          { criterion_id: 91, points_awarded: 2 },
          { criterion_id: 92, points_awarded: 1 },
        ],
        feedback: "Clear but incomplete.",
      },
      expect.any(AbortSignal),
    );
    expect(onResultChange).toHaveBeenCalledOnce();
  });

  it("keeps AI rubric suggestions advisory until the Teacher applies, edits, and confirms them", async () => {
    const user = userEvent.setup();
    mocks.requestEssayGradingSuggestion.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        criterion_suggestions: [
          { criterion_id: 91, points_awarded: 2, justification: "Mostly accurate." },
          { criterion_id: 92, points_awarded: 1, justification: "Clear response." },
        ],
        overall_feedback: "Add the precipitation stage.",
        suggested_total: 3,
      },
    });
    mocks.reviewPendingStudentAnswer.mockResolvedValue({
      ok: true,
      status: 200,
      data: { ...finalizedResult, earned_points: 4, percentage: 80 },
    });

    render(
      <TeacherPendingGradingPanel
        assessmentId={7}
        result={pendingEssayResult}
        onResultChange={vi.fn()}
        onReload={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Suggest with AI" }));
    expect(mocks.requestEssayGradingSuggestion).toHaveBeenCalledWith(
      7,
      44,
      56,
      expect.any(AbortSignal),
    );
    expect(await screen.findByText("Suggested total: 3 / 5")).toBeInTheDocument();
    expect(screen.getByLabelText("Score / 3")).toHaveValue(null);
    expect(mocks.reviewPendingStudentAnswer).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Apply suggestions" }));
    expect(screen.getByLabelText("Score / 3")).toHaveValue(2);
    expect(screen.getByLabelText("Score / 2")).toHaveValue(1);
    expect(screen.getByLabelText("Teacher feedback")).toHaveValue(
      "Add the precipitation stage.",
    );
    await user.clear(screen.getByLabelText("Score / 2"));
    await user.type(screen.getByLabelText("Score / 2"), "2");
    await user.click(screen.getByRole("button", { name: "Review final grade" }));
    expect(mocks.reviewPendingStudentAnswer).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Confirm final grade" }));

    expect(mocks.reviewPendingStudentAnswer).toHaveBeenCalledWith(
      7,
      44,
      56,
      {
        rubric_scores: [
          { criterion_id: 91, points_awarded: 2 },
          { criterion_id: 92, points_awarded: 2 },
        ],
        feedback: "Add the precipitation stage.",
      },
      expect.any(AbortSignal),
    );
  });

  it("prevents duplicate AI requests and leaves manual grading usable after failure", async () => {
    const user = userEvent.setup();
    let resolveSuggestion: (value: unknown) => void;
    mocks.requestEssayGradingSuggestion.mockReturnValue(
      new Promise((resolve) => {
        resolveSuggestion = resolve;
      }),
    );

    render(
      <TeacherPendingGradingPanel
        assessmentId={7}
        result={pendingEssayResult}
        onResultChange={vi.fn()}
        onReload={vi.fn()}
      />,
    );

    const suggest = screen.getByRole("button", { name: "Suggest with AI" });
    await user.click(suggest);
    await user.click(suggest);
    expect(mocks.requestEssayGradingSuggestion).toHaveBeenCalledTimes(1);
    resolveSuggestion!({
      ok: false,
      status: 503,
      error: {
        code: "essay_grading.ai_unavailable",
        detail: "AI grading suggestions are temporarily unavailable. Grade this Essay manually.",
      },
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Grade this Essay manually",
    );
    expect(screen.getByLabelText("Score / 3")).toBeEnabled();
    expect(screen.getByRole("button", { name: "Review final grade" })).toBeEnabled();
    expect(mocks.reviewPendingStudentAnswer).not.toHaveBeenCalled();
  });

  it("lets the Teacher ignore a suggestion without changing rubric fields", async () => {
    const user = userEvent.setup();
    mocks.requestEssayGradingSuggestion.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        criterion_suggestions: [
          { criterion_id: 91, points_awarded: 3, justification: "Accurate." },
          { criterion_id: 92, points_awarded: 2, justification: "Clear." },
        ],
        overall_feedback: "Strong response.",
        suggested_total: 5,
      },
    });
    render(
      <TeacherPendingGradingPanel
        assessmentId={7}
        result={pendingEssayResult}
        onResultChange={vi.fn()}
        onReload={vi.fn()}
      />,
    );
    await user.type(screen.getByLabelText("Score / 3"), "1");
    await user.click(screen.getByRole("button", { name: "Suggest with AI" }));
    await screen.findByText("Suggested total: 5 / 5");
    await user.click(screen.getByRole("button", { name: "Ignore suggestion" }));
    expect(screen.queryByLabelText("AI grading suggestion")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Score / 3")).toHaveValue(1);
  });
});
