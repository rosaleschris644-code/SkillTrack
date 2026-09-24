import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadAssignedAssessmentResult: vi.fn(),
  submitAssignedAssessment: vi.fn(),
}));

vi.mock("@/lib/assessments/client", () => ({
  loadAssignedAssessmentResult: (...args: unknown[]) =>
    mocks.loadAssignedAssessmentResult(...args),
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
      position: 1,
      prompt: "Which material conducts electricity?",
      points: 1,
      choices: [
        { id: 101, text: "Copper", position: 1 },
        { id: 102, text: "Wood", position: 2 },
      ],
    },
    {
      id: 12,
      position: 2,
      prompt: "Which planet is closest to the Sun?",
      points: 2,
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
};

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset());
});

describe("StudentAssessmentTakeForm", () => {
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
    expect(screen.getByText("Question 1")).toBeInTheDocument();
    expect(screen.getByText(assessment.questions[0].prompt)).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Copper" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Mercury" })).toBeInTheDocument();
    expect(screen.getByText(/Once submitted, your answers cannot be changed/i)).toBeInTheDocument();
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
});
