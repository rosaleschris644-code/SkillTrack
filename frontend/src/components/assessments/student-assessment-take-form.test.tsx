import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadAssignedAssessmentResult: vi.fn(),
  loadStudentAssessmentDraft: vi.fn(),
  saveStudentAssessmentDraft: vi.fn(),
  submitAssignedAssessment: vi.fn(),
}));

vi.mock("@/lib/assessments/client", () => ({
  loadAssignedAssessmentResult: (...args: unknown[]) =>
    mocks.loadAssignedAssessmentResult(...args),
  loadStudentAssessmentDraft: (...args: unknown[]) =>
    mocks.loadStudentAssessmentDraft(...args),
  saveStudentAssessmentDraft: (...args: unknown[]) =>
    mocks.saveStudentAssessmentDraft(...args),
  submitAssignedAssessment: (...args: unknown[]) =>
    mocks.submitAssignedAssessment(...args),
}));

import { StudentAssessmentTakeForm } from "@/components/assessments/student-assessment-take-form";
import type { StudentAssessmentDetail, SubmissionResult } from "@/lib/assessments/types";

const assessment: StudentAssessmentDetail = {
  id: 8,
  title: "Science quiz",
  description: "",
  instructions: "Choose one answer per question.",
  status: "PUBLISHED",
  duration_minutes: 20,
  total_points: 3,
  questions: [
    {
      id: 11,
      question_type: "MCQ",
      position: 1,
      prompt: "Which material conducts electricity?",
      points: 1,
      response_item_count: 1,
      choices: [
        { id: 101, text: "Copper", position: 1 },
        { id: 102, text: "Wood", position: 2 },
      ],
    },
    {
      id: 12,
      question_type: "MCQ",
      position: 2,
      prompt: "Which planet is closest to the Sun?",
      points: 2,
      response_item_count: 1,
      choices: [
        { id: 103, text: "Mercury", position: 1 },
        { id: 104, text: "Mars", position: 2 },
      ],
    },
  ],
};

const submittedResult: SubmissionResult = {
  id: 6,
  assignment_id: 4,
  assessment_id: 8,
  assessment_title: "Science quiz",
  status: "SCORED",
  submitted_at: "2026-01-01T00:00:00Z",
  earned_points: 3,
  total_points: 3,
  percentage: 100,
  skill_breakdown: [],
  graded_essays: [],
};

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset());
  mocks.loadStudentAssessmentDraft.mockResolvedValue({
    ok: true,
    status: 200,
    data: { revision: 0, updated_at: null, answers: [] },
  });
  mocks.saveStudentAssessmentDraft.mockImplementation(
    (_assignmentId: number, draft: { revision: number; answers: unknown[] }) =>
      Promise.resolve({
        ok: true,
        status: 200,
        data: {
          revision: draft.revision + 1,
          updated_at: "2026-09-28T09:00:00Z",
          answers: draft.answers,
        },
      }),
  );
});

describe("StudentAssessmentTakeForm", () => {
  it("jumps directly from either navigator without unmounting answers", async () => {
    render(<StudentAssessmentTakeForm assignmentId={4} assessment={assessment} onSubmitted={() => {}} />);
    await screen.findByText("Saved");
    const groups = screen.getAllByRole("group", { name: /^Question/ });
    const navigator = screen.getByRole("navigation", { name: "Question navigator" });
    const copper = screen.getByRole("radio", { name: "Copper" });
    fireEvent.click(copper);
    expect(within(navigator).getByRole("button", { name: "Question 1: Answered" })).toBeInTheDocument();
    fireEvent.click(within(navigator).getByRole("button", { name: "Question 2: Unanswered" }));
    expect(groups[1]).toHaveFocus();
    const selector = screen.getByRole("combobox", { name: "Jump to question" });
    fireEvent.change(selector, { target: { value: "11" } });
    expect(groups[0]).toHaveFocus();
    expect(screen.getByRole("radio", { name: "Copper" })).toBe(copper);
    expect(copper).toBeChecked();
    expect(screen.queryByRole("button", { name: /previous question|next question/i })).not.toBeInTheDocument();
  });

  it.each(["MCQ", "TRUE_FALSE"] as const)("selects, replaces and clears a %s answer", async (questionType) => {
    const question = { ...assessment.questions[0], question_type: questionType };
    render(<StudentAssessmentTakeForm assignmentId={4} assessment={{ ...assessment, questions: [question] }} onSubmitted={vi.fn()} />);
    await screen.findByText("Saved");
    const [first, second] = screen.getAllByRole("radio");
    const submit = screen.getByRole("button", { name: "Submit assessment" });
    fireEvent.click(first);
    expect(first).toBeChecked();
    expect(submit).toBeEnabled();
    fireEvent.click(second);
    expect(first).not.toBeChecked();
    expect(second).toBeChecked();
    fireEvent.keyDown(second, { key: " " });
    fireEvent.keyDown(second, { key: " ", repeat: true });
    fireEvent.keyUp(second, { key: " " });
    expect(second).not.toBeChecked();
    expect(submit).toBeDisabled();
    expect(screen.getByText("0 of 1 answered")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Question 1: Unanswered" })).toBeInTheDocument();
  });

  it("restores and submits Short Answer and Enumeration responses by stable IDs", async () => {
    const constructedAssessment: StudentAssessmentDetail = {
      ...assessment,
      total_points: 5,
      questions: [
        {
          id: 21,
          question_type: "SHORT_ANSWER",
          position: 1,
          prompt: "Name the process.",
          points: 2,
          choices: [],
          response_item_count: 1,
        },
        {
          id: 22,
          question_type: "ENUMERATION",
          position: 2,
          prompt: "Name three states of matter.",
          points: 3,
          choices: [],
          response_item_count: 3,
        },
      ],
    };
    mocks.loadStudentAssessmentDraft.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: {
        revision: 2,
        updated_at: "2026-10-10T08:00:00Z",
        answers: [
          { question_id: 21, text_response: "Photosynthesis" },
          {
            question_id: 22,
            enumeration_response: ["Solid", "Liquid", "Gas"],
          },
        ],
      },
    });
    mocks.submitAssignedAssessment.mockResolvedValueOnce({
      ok: true,
      status: 201,
      data: {
        assignment_id: 4,
        submitted_at: "2026-10-10T08:30:00Z",
        result_available: false,
        grading_pending: true,
      },
    });
    const onSubmitted = vi.fn();

    render(
      <StudentAssessmentTakeForm
        assignmentId={4}
        assessment={constructedAssessment}
        onSubmitted={onSubmitted}
      />,
    );

    expect(await screen.findByDisplayValue("Photosynthesis")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Solid")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Liquid")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Gas")).toBeInTheDocument();

    fireEvent.change(screen.getByDisplayValue("Gas"), {
      target: { value: "Vapor" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit assessment" }));

    await waitFor(() =>
      expect(mocks.submitAssignedAssessment).toHaveBeenCalledWith(
        4,
        [
          { question_id: 21, text_response: "Photosynthesis" },
          {
            question_id: 22,
            enumeration_response: ["Solid", "Liquid", "Vapor"],
          },
        ],
        expect.any(AbortSignal),
      ),
    );
    expect(onSubmitted).toHaveBeenCalledWith(
      expect.objectContaining({ grading_pending: true }),
    );
  });

  it("allows blank constructed responses while still requiring objective answers", async () => {
    const mixedAssessment: StudentAssessmentDetail = {
      ...assessment,
      questions: [
        {
          id: 21,
          question_type: "SHORT_ANSWER",
          position: 1,
          prompt: "Optional response.",
          points: 1,
          choices: [],
          response_item_count: 1,
        },
        { ...assessment.questions[0], position: 2 },
      ],
    };
    mocks.submitAssignedAssessment.mockResolvedValueOnce({
      ok: true,
      status: 201,
      data: submittedResult,
    });

    render(
      <StudentAssessmentTakeForm
        assignmentId={4}
        assessment={mixedAssessment}
        onSubmitted={vi.fn()}
      />,
    );

    const submit = screen.getByRole("button", { name: "Submit assessment" });
    expect(submit).toBeDisabled();
    fireEvent.click(screen.getByRole("radio", { name: "Copper" }));
    expect(submit).toBeEnabled();
    fireEvent.click(submit);

    await waitFor(() =>
      expect(mocks.submitAssignedAssessment).toHaveBeenCalledWith(
        4,
        [
          { question_id: 21, text_response: "" },
          { question_id: 11, choice_id: 101 },
        ],
        expect.any(AbortSignal),
      ),
    );
  });

  it("restores and submits an Essay response without rubric data", async () => {
    const essayAssessment: StudentAssessmentDetail = {
      ...assessment,
      total_points: 5,
      questions: [
        {
          id: 31,
          question_type: "ESSAY",
          position: 1,
          prompt: "Explain the water cycle.",
          points: 5,
          choices: [],
          response_item_count: 1,
        },
      ],
    };
    mocks.loadStudentAssessmentDraft.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: {
        revision: 1,
        updated_at: "2026-10-10T08:00:00Z",
        answers: [{ question_id: 31, text_response: "Water evaporates." }],
      },
    });
    mocks.submitAssignedAssessment.mockResolvedValueOnce({
      ok: true,
      status: 201,
      data: {
        assignment_id: 4,
        submitted_at: "2026-10-10T08:30:00Z",
        result_available: false,
        grading_pending: true,
      },
    });

    render(
      <StudentAssessmentTakeForm
        assignmentId={4}
        assessment={essayAssessment}
        onSubmitted={vi.fn()}
      />,
    );

    const response = await screen.findByDisplayValue("Water evaporates.");
    expect(screen.getByText("Essay")).toBeInTheDocument();
    fireEvent.change(response, {
      target: { value: "Water evaporates and later condenses." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit assessment" }));

    await waitFor(() =>
      expect(mocks.submitAssignedAssessment).toHaveBeenCalledWith(
        4,
        [
          {
            question_id: 31,
            text_response: "Water evaporates and later condenses.",
          },
        ],
        expect.any(AbortSignal),
      ),
    );
    expect(mocks.saveStudentAssessmentDraft.mock.calls.flat()).not.toContainEqual(
      expect.objectContaining({ rubric_criteria: expect.anything() }),
    );
  });

  it("identifies True / False questions while preserving native radio choices", () => {
    const trueFalseAssessment: StudentAssessmentDetail = {
      ...assessment,
      questions: [
        {
          ...assessment.questions[0],
          question_type: "TRUE_FALSE",
          choices: [
            { id: 101, text: "True", position: 1 },
            { id: 102, text: "False", position: 2 },
          ],
        },
      ],
    };

    render(
      <StudentAssessmentTakeForm
        assignmentId={4}
        assessment={trueFalseAssessment}
        onSubmitted={vi.fn()}
      />,
    );

    expect(screen.getByText("True / False")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "True" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "False" })).toBeInTheDocument();
  });

  it("keeps the existing questions and choices readable with assessment context", () => {
    render(
      <StudentAssessmentTakeForm
        assignmentId={4}
        assessment={assessment}
        onSubmitted={vi.fn()}
      />,
    );

    expect(screen.getByText("2 questions")).toBeInTheDocument();
    expect(screen.getByText("Duration: 20 minutes")).toBeInTheDocument();
    expect(
      screen.getByText("Question 1", { selector: "p" }),
    ).toBeInTheDocument();
    expect(screen.getByText(assessment.questions[0].prompt)).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Copper" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Mercury" })).toBeInTheDocument();
    expect(screen.getByText(/Once submitted, your answers cannot be changed/i)).toBeInTheDocument();
  });

  it("keeps the server-provided delivery order and restores draft answers by IDs", async () => {
    const reorderedAssessment: StudentAssessmentDetail = {
      ...assessment,
      questions: [
        {
          ...assessment.questions[1],
          position: 1,
          choices: [
            { ...assessment.questions[1].choices[1], position: 1 },
            { ...assessment.questions[1].choices[0], position: 2 },
          ],
        },
        {
          ...assessment.questions[0],
          position: 2,
          choices: [
            { ...assessment.questions[0].choices[1], position: 1 },
            { ...assessment.questions[0].choices[0], position: 2 },
          ],
        },
      ],
    };
    mocks.loadStudentAssessmentDraft.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: {
        revision: 2,
        updated_at: "2026-10-04T09:00:00Z",
        answers: [
          { question_id: 12, choice_id: 104 },
          { question_id: 11, choice_id: 101 },
        ],
      },
    });

    render(
      <StudentAssessmentTakeForm
        assignmentId={4}
        assessment={reorderedAssessment}
        onSubmitted={vi.fn()}
      />,
    );

    const [firstQuestion, secondQuestion] = screen.getAllByRole("group");
    expect(
      within(firstQuestion).getByRole("heading", {
        name: "Which planet is closest to the Sun?",
      }),
    ).toBeInTheDocument();
    expect(
      within(firstQuestion).getAllByRole("radio").map((radio) => radio.getAttribute("value")),
    ).toEqual(["104", "103"]);
    expect(
      within(secondQuestion).getByRole("heading", {
        name: "Which material conducts electricity?",
      }),
    ).toBeInTheDocument();
    expect(
      within(secondQuestion).getAllByRole("radio").map((radio) => radio.getAttribute("value")),
    ).toEqual(["102", "101"]);

    await waitFor(() => {
      expect(screen.getByRole("radio", { name: "Mars" })).toBeChecked();
      expect(screen.getByRole("radio", { name: "Copper" })).toBeChecked();
    });
  });

  it("groups each visible question header and its choices inside one semantic card", () => {
    render(
      <StudentAssessmentTakeForm
        assignmentId={4}
        assessment={assessment}
        onSubmitted={vi.fn()}
      />,
    );

    const firstQuestion = screen.getByRole("group", { name: "Question 1" });
    const secondQuestion = screen.getByRole("group", { name: "Question 2" });

    expect(firstQuestion.tagName).toBe("FIELDSET");
    expect(secondQuestion.tagName).toBe("FIELDSET");
    expect(firstQuestion.querySelector("legend")).toHaveClass("sr-only");
    expect(secondQuestion.querySelector("legend")).toHaveClass("sr-only");

    expect(
      within(firstQuestion).getByText("Question 1", { selector: "p" }),
    ).toBeInTheDocument();
    expect(
      within(firstQuestion).getByRole("heading", {
        level: 2,
        name: "Which material conducts electricity?",
      }),
    ).toBeInTheDocument();
    expect(within(firstQuestion).getByText("(1 point)")).toBeInTheDocument();
    expect(
      within(firstQuestion).getByRole("radio", { name: "Copper" }),
    ).toHaveAttribute("name", "question-11");

    expect(
      within(secondQuestion).getByText("Question 2", { selector: "p" }),
    ).toBeInTheDocument();
    expect(
      within(secondQuestion).getByRole("heading", {
        level: 2,
        name: "Which planet is closest to the Sun?",
      }),
    ).toBeInTheDocument();
    expect(within(secondQuestion).getByText("(2 points)")).toBeInTheDocument();
    expect(
      within(secondQuestion).getByRole("radio", { name: "Mercury" }),
    ).toHaveAttribute("name", "question-12");
  });

  it("preserves answer selection and submits the existing payload once", async () => {
    const onSubmitted = vi.fn();
    mocks.submitAssignedAssessment.mockResolvedValue({
      ok: true,
      status: 201,
      data: submittedResult,
    });
    render(
      <StudentAssessmentTakeForm
        assignmentId={4}
        assessment={assessment}
        onSubmitted={onSubmitted}
      />,
    );

    fireEvent.click(screen.getByRole("radio", { name: "Copper" }));
    fireEvent.click(screen.getByRole("radio", { name: "Mercury" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit assessment" }));

    await waitFor(() => expect(onSubmitted).toHaveBeenCalledWith(submittedResult));
    expect(mocks.submitAssignedAssessment).toHaveBeenCalledWith(
      4,
      [
        { question_id: 11, choice_id: 101 },
        { question_id: 12, choice_id: 103 },
      ],
      expect.any(AbortSignal),
    );
  });

  it("hands a manual-release receipt to the page without treating it as a scored result", async () => {
    const onSubmitted = vi.fn();
    mocks.submitAssignedAssessment.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: {
        assignment_id: 4,
        submitted_at: "2026-10-02T10:00:00Z",
        result_available: false,
        grading_pending: false,
      },
    });
    render(<StudentAssessmentTakeForm assignmentId={4} assessment={assessment} onSubmitted={onSubmitted} />);
    fireEvent.click(screen.getByRole("radio", { name: "Copper" }));
    fireEvent.click(screen.getByRole("radio", { name: "Mercury" }));
    fireEvent.click(screen.getByRole("button", { name: /submit assessment/i }));
    await waitFor(() => expect(onSubmitted).toHaveBeenCalledWith({ assignment_id: 4, submitted_at: "2026-10-02T10:00:00Z", result_available: false, grading_pending: false }));
  });

  it("prevents duplicate dispatch while submission is pending", async () => {
    let resolveSubmit!: (value: {
      ok: true;
      status: number;
      data: SubmissionResult;
    }) => void;
    mocks.submitAssignedAssessment.mockReturnValue(
      new Promise((resolve) => {
        resolveSubmit = resolve;
      }),
    );
    const onSubmitted = vi.fn();
    render(
      <StudentAssessmentTakeForm
        assignmentId={4}
        assessment={assessment}
        onSubmitted={onSubmitted}
      />,
    );

    fireEvent.click(screen.getByRole("radio", { name: "Copper" }));
    fireEvent.click(screen.getByRole("radio", { name: "Mercury" }));
    const submit = screen.getByRole("button", { name: "Submit assessment" });
    fireEvent.click(submit);
    fireEvent.click(submit);

    expect(mocks.submitAssignedAssessment).toHaveBeenCalledTimes(1);
    expect(submit).toBeDisabled();
    resolveSubmit({ ok: true, status: 201, data: submittedResult });
    await waitFor(() => expect(onSubmitted).toHaveBeenCalledWith(submittedResult));
  });

  it("keeps existing submission failures visible after all questions are answered", async () => {
    mocks.submitAssignedAssessment.mockResolvedValue({
      ok: false,
      status: 503,
      error: null,
    });
    render(
      <StudentAssessmentTakeForm
        assignmentId={4}
        assessment={assessment}
        onSubmitted={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("radio", { name: "Copper" }));
    fireEvent.click(screen.getByRole("radio", { name: "Mercury" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit assessment" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "SkillTrack is temporarily unavailable. Please try again.",
    );
  });

  it.each([
    {
      code: "assignment.deadline_passed",
      message: "The deadline has passed. Your answers were not submitted.",
    },
    {
      code: "assignment.not_open",
      message:
        "This assessment is not available yet. Your answers were not submitted.",
    },
  ])(
    "preserves answers and blocks repeat submission after $code",
    async ({ code, message }) => {
      const onSubmitted = vi.fn();
      mocks.submitAssignedAssessment.mockResolvedValue({
        ok: false,
        status: 403,
        error: { code, detail: "A trusted detail that is not displayed." },
      });
      render(
        <StudentAssessmentTakeForm
          assignmentId={4}
          assessment={assessment}
          onSubmitted={onSubmitted}
        />,
      );

      const copper = screen.getByRole("radio", { name: "Copper" });
      const mercury = screen.getByRole("radio", { name: "Mercury" });
      fireEvent.click(copper);
      fireEvent.click(mercury);
      fireEvent.click(screen.getByRole("button", { name: "Submit assessment" }));

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(message);
      expect(alert).toHaveTextContent(
        "Your selected answers remain on this page, but they were not submitted.",
      );
      expect(alert).not.toHaveTextContent(
        "A trusted detail that is not displayed.",
      );
      expect(copper).toBeChecked();
      expect(mercury).toBeChecked();
      expect(onSubmitted).not.toHaveBeenCalled();

      const blockedSubmit = screen.getByRole("button", {
        name: "Submission unavailable",
      });
      expect(blockedSubmit).toBeDisabled();
      fireEvent.click(blockedSubmit);
      expect(mocks.submitAssignedAssessment).toHaveBeenCalledTimes(1);
    },
  );

  it("keeps unrelated 403 failures generic and retryable", async () => {
    mocks.submitAssignedAssessment.mockResolvedValue({
      ok: false,
      status: 403,
      error: {
        code: "permission.denied",
        detail: "Private authorization detail.",
      },
    });
    render(
      <StudentAssessmentTakeForm
        assignmentId={4}
        assessment={assessment}
        onSubmitted={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("radio", { name: "Copper" }));
    fireEvent.click(screen.getByRole("radio", { name: "Mercury" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit assessment" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Assigned assessments are available only to students.",
    );
    expect(alert).not.toHaveTextContent("Private authorization detail.");
    expect(
      screen.getByRole("button", { name: "Submit assessment" }),
    ).toBeEnabled();
  });

  it.each([
    [
      "assignment.not_started",
      "Start this assessment before answering.",
    ],
    [
      "assignment.expired",
      "The time limit for this assessment has expired.",
    ],
  ])("stops editable delivery and notifies its owner for %s", async (code, detail) => {
    const onTimerGate = vi.fn();
    mocks.submitAssignedAssessment.mockResolvedValue({
      ok: false,
      status: 403,
      error: { code, detail },
    });
    render(
      <StudentAssessmentTakeForm
        assignmentId={4}
        assessment={assessment}
        onSubmitted={vi.fn()}
        onTimerGate={onTimerGate}
      />,
    );
    fireEvent.click(screen.getByRole("radio", { name: "Copper" }));
    fireEvent.click(screen.getByRole("radio", { name: "Mercury" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit assessment" }));

    await waitFor(() => expect(onTimerGate).toHaveBeenCalledWith(code));
    expect(screen.getByRole("button", { name: "Submission unavailable" })).toBeDisabled();
    expect(screen.getByRole("radio", { name: "Copper" })).toBeDisabled();
  });

  it("does not trust a scheduling code returned with the wrong status", async () => {
    mocks.submitAssignedAssessment.mockResolvedValue({
      ok: false,
      status: 409,
      error: {
        code: "assignment.deadline_passed",
        detail: "The deadline for this assessment has passed.",
      },
    });
    render(
      <StudentAssessmentTakeForm
        assignmentId={4}
        assessment={assessment}
        onSubmitted={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("radio", { name: "Copper" }));
    fireEvent.click(screen.getByRole("radio", { name: "Mercury" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit assessment" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We could not submit your answers. Please try again.",
    );
    expect(
      screen.getByRole("button", { name: "Submit assessment" }),
    ).toBeEnabled();
  });

  it("preserves the existing duplicate-submission result recovery", async () => {
    const onSubmitted = vi.fn();
    mocks.submitAssignedAssessment.mockResolvedValue({
      ok: false,
      status: 409,
      error: {
        code: "submission.already_submitted",
        detail: "This assessment has already been submitted.",
      },
    });
    mocks.loadAssignedAssessmentResult.mockResolvedValue({
      ok: true,
      status: 200,
      data: submittedResult,
    });
    render(
      <StudentAssessmentTakeForm
        assignmentId={4}
        assessment={assessment}
        onSubmitted={onSubmitted}
      />,
    );

    fireEvent.click(screen.getByRole("radio", { name: "Copper" }));
    fireEvent.click(screen.getByRole("radio", { name: "Mercury" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit assessment" }));

    await waitFor(() => expect(onSubmitted).toHaveBeenCalledWith(submittedResult));
    expect(mocks.loadAssignedAssessmentResult).toHaveBeenCalledWith(
      4,
      expect.any(AbortSignal),
    );
  });

  it("resolves a duplicate submission into the withheld-result state without retrying", async () => {
    const onSubmitted = vi.fn();
    const onResultWithheld = vi.fn();
    mocks.submitAssignedAssessment.mockResolvedValue({
      ok: false,
      status: 409,
      error: {
        code: "submission.already_submitted",
        detail: "This assessment has already been submitted.",
      },
    });
    mocks.loadAssignedAssessmentResult.mockResolvedValue({
      ok: false,
      status: 409,
      error: {
        code: "result.not_released",
        detail: "Your result has been submitted and is awaiting teacher release.",
      },
    });
    render(
      <StudentAssessmentTakeForm
        assignmentId={4}
        assessment={assessment}
        onSubmitted={onSubmitted}
        onResultWithheld={onResultWithheld}
      />,
    );

    fireEvent.click(screen.getByRole("radio", { name: "Copper" }));
    fireEvent.click(screen.getByRole("radio", { name: "Mercury" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit assessment" }));

    await waitFor(() => expect(onResultWithheld).toHaveBeenCalledTimes(1));
    expect(onSubmitted).not.toHaveBeenCalled();
    expect(screen.queryByText(/could not load its result/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry result" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Submit assessment" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Submit assessment" }));
    expect(mocks.submitAssignedAssessment).toHaveBeenCalledTimes(1);
  });

  it("resolves a duplicate submission into pending grading without another submit", async () => {
    const onResultWithheld = vi.fn();
    mocks.submitAssignedAssessment.mockResolvedValue({
      ok: false,
      status: 409,
      error: {
        code: "submission.already_submitted",
        detail: "This assessment has already been submitted.",
      },
    });
    mocks.loadAssignedAssessmentResult.mockResolvedValue({
      ok: false,
      status: 409,
      error: {
        code: "result.grading_pending",
        detail: "Your assessment was submitted and is awaiting teacher review.",
      },
    });
    render(
      <StudentAssessmentTakeForm
        assignmentId={4}
        assessment={assessment}
        onSubmitted={vi.fn()}
        onResultWithheld={onResultWithheld}
      />,
    );

    fireEvent.click(screen.getByRole("radio", { name: "Copper" }));
    fireEvent.click(screen.getByRole("radio", { name: "Mercury" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit assessment" }));

    await waitFor(() => expect(onResultWithheld).toHaveBeenCalledWith(true));
    expect(screen.getByRole("button", { name: "Submit assessment" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Submit assessment" }));
    expect(mocks.submitAssignedAssessment).toHaveBeenCalledTimes(1);
  });

  it("keeps backend missing-question validation mapped to visible positions", async () => {
    mocks.submitAssignedAssessment.mockResolvedValue({
      ok: false,
      status: 400,
      error: {
        code: "answers.missing_questions",
        detail: "Private validation detail.",
        question_ids: [12],
      },
    });
    render(
      <StudentAssessmentTakeForm
        assignmentId={4}
        assessment={assessment}
        onSubmitted={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("radio", { name: "Copper" }));
    fireEvent.click(screen.getByRole("radio", { name: "Mercury" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit assessment" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Question 2 still needs an answer");
    expect(alert).not.toHaveTextContent("Private validation detail.");
  });

  it.each([
    "answers.unknown_questions",
    "answers.choice_question_mismatch",
  ])("keeps %s failures safe and tied to visible questions", async (code) => {
    mocks.submitAssignedAssessment.mockResolvedValue({
      ok: false,
      status: 400,
      error: {
        code,
        detail: "Private validation detail.",
        question_ids: [12],
      },
    });
    render(
      <StudentAssessmentTakeForm
        assignmentId={4}
        assessment={assessment}
        onSubmitted={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("radio", { name: "Copper" }));
    fireEvent.click(screen.getByRole("radio", { name: "Mercury" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit assessment" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "This assessment changed, or your answer to question 2 is no longer valid. Reopen the assessment and try again.",
    );
    expect(alert).not.toHaveTextContent("Private validation detail.");
  });

  it("keeps incomplete answers local and prevents an invalid request", () => {
    render(
      <StudentAssessmentTakeForm
        assignmentId={4}
        assessment={assessment}
        onSubmitted={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("radio", { name: "Copper" }));

    expect(screen.getByText("1 of 2 answered")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Submit assessment" }),
    ).toBeDisabled();
    expect(mocks.submitAssignedAssessment).not.toHaveBeenCalled();
  });

  it("uses a safe message for network failures", async () => {
    mocks.submitAssignedAssessment.mockRejectedValue(
      new TypeError("private network detail"),
    );
    render(
      <StudentAssessmentTakeForm
        assignmentId={4}
        assessment={assessment}
        onSubmitted={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("radio", { name: "Copper" }));
    fireEvent.click(screen.getByRole("radio", { name: "Mercury" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit assessment" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "We could not submit your answers. Please try again.",
    );
    expect(alert).not.toHaveTextContent("private network detail");
  });
});
