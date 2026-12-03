import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadAssessment: vi.fn(),
  useAuth: vi.fn(),
}));

vi.mock("@/components/auth/use-auth", () => ({ useAuth: mocks.useAuth }));

vi.mock("@/lib/assessments/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/assessments/client")>();
  return {
    ...actual,
    loadAssessment: (...args: unknown[]) => mocks.loadAssessment(...args),
  };
});

import { AssessmentReviewPage } from "@/components/assessments/assessment-review-page";
import type { AssessmentDetail } from "@/lib/assessments/types";

const assessment: AssessmentDetail = {
  id: 42,
  created_by: 7,
  title: "Read-only science review",
  description: "Review cell structures.",
  instructions: "Choose the best answer.",
  subject: "Legacy Science",
  grade_level: "Legacy Grade",
  curriculum_subject: {
    id: 8,
    is_active: true,
    framework: { id: 1, code: "K12", name: "K–12 Curriculum" },
    grade_level: { id: 2, name: "Grade 8" },
    subject: { id: 3, name: "Science" },
    course_type: null,
    track: null,
    cluster: "",
  },
  status: "PUBLISHED",
  duration_minutes: 30,
  randomize_delivery_order: true,
  result_release_mode: "MANUAL",
  results_released_at: null,
  total_points: 3,
  created_at: "2026-10-01T00:00:00Z",
  updated_at: "2026-10-02T00:00:00Z",
  questions: [
    {
      id: 102,
      question_type: "MCQ",
      prompt: "Second question",
      position: 2,
      points: 2,
      explanation: "Second explanation",
      accepted_answer_groups: [],
      rubric_criteria: [],
      skills: [],
      choices: [
        { id: 203, text: "Later choice", position: 2, is_correct: false },
        { id: 204, text: "Earlier correct choice", position: 1, is_correct: true },
      ],
    },
    {
      id: 101,
      question_type: "TRUE_FALSE",
      prompt: "First question",
      position: 1,
      points: 1,
      explanation: "First explanation",
      accepted_answer_groups: [],
      rubric_criteria: [],
      skills: [{ id: 11, name: "Scientific reasoning", is_active: true }],
      choices: [
        { id: 202, text: "Second choice", position: 2, is_correct: false },
        { id: 201, text: "First correct choice", position: 1, is_correct: true },
      ],
    },
  ],
};

beforeEach(() => {
  mocks.useAuth.mockReset();
  mocks.useAuth.mockReturnValue({ status: "authenticated", user: { id: 7, role: "TEACHER" } });
  mocks.loadAssessment.mockReset();
  mocks.loadAssessment.mockResolvedValue({
    ok: true,
    status: 200,
    data: assessment,
  });
});

describe("AssessmentReviewPage", () => {
  it("renders the complete answer key in canonical position order without mutation controls", async () => {
    const user = userEvent.setup();
    render(<AssessmentReviewPage assessmentId="42" />);

    expect(await screen.findByRole("heading", { name: assessment.title })).toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent("Read-only");
    expect(screen.getByText("Published")).toBeInTheDocument();
    expect(screen.getByText("K–12 Curriculum")).toBeInTheDocument();
    expect(screen.getByText("Science")).toBeInTheDocument();
    expect(screen.getByText("Grade 8")).toBeInTheDocument();
    expect(screen.getByText("30 minutes")).toBeInTheDocument();
    expect(screen.getByText("Manual — awaiting release")).toBeInTheDocument();
    expect(screen.getByText("On")).toBeInTheDocument();
    expect(screen.getByText("2 questions")).toBeInTheDocument();
    expect(screen.getByText("Review cell structures.")).toBeInTheDocument();
    expect(screen.getByText("Choose the best answer.")).toBeInTheDocument();
    expect(screen.getByText("Scientific reasoning")).toBeInTheDocument();
    expect(screen.getByText("True / False")).toBeInTheDocument();
    expect(screen.getByText("Multiple choice")).toBeInTheDocument();

    const questionLabels = screen.getAllByText(/^Question [12]$/);
    expect(questionLabels.map((label) => label.textContent)).toEqual([
      "Question 1",
      "Question 2",
    ]);
    const firstChoices = screen.getByRole("list", {
      name: "Answer choices for Question 1",
    });
    expect(
      within(firstChoices)
        .getAllByRole("listitem")
        .map((choice) => choice.textContent),
    ).toEqual([
      expect.stringContaining("First correct choice"),
      expect.stringContaining("Second choice"),
    ]);
    expect(within(firstChoices).getByText("Correct answer")).toBeInTheDocument();

    expect(screen.queryByRole("button", { name: /edit|save|delete|remove/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /edit|delete|remove/i })).not.toBeInTheDocument();
    expect(document.querySelector("[data-assessment-review]")).toHaveClass("min-w-0");

    await user.tab();
    const back = screen.getByRole("link", { name: "Back to assessments" });
    expect(back).toHaveFocus();
    expect(back).toHaveAttribute("href", "/workspace/assessments");
  });

  it("keeps a visible loading state and renders an explicit empty-question state", async () => {
    mocks.loadAssessment.mockReturnValueOnce(new Promise(() => undefined));
    const loading = render(<AssessmentReviewPage assessmentId="42" />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading assessment review.");
    loading.unmount();

    mocks.loadAssessment.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: { ...assessment, questions: [], total_points: 0 },
    });
    render(<AssessmentReviewPage assessmentId="42" />);

    expect(await screen.findByRole("heading", { name: "No questions saved" })).toBeInTheDocument();
    expect(screen.getByText("This assessment does not contain any questions.")).toBeInTheDocument();
    expect(screen.getByText("0 questions")).toBeInTheDocument();
  });

  it("shows constructed question types and their accepted-answer key read-only", async () => {
    mocks.loadAssessment.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: {
        ...assessment,
        questions: [
          {
            id: 301,
            question_type: "SHORT_ANSWER",
            prompt: "Name the process.",
            position: 1,
            points: 2,
            explanation: "",
            choices: [],
            accepted_answer_groups: [
              {
                id: 401,
                position: 1,
                alternatives: [
                  { id: 501, text: "Photosynthesis" },
                  { id: 502, text: "Photo synthesis" },
                ],
              },
            ],
            rubric_criteria: [],
            skills: [],
          },
          {
            id: 302,
            question_type: "ESSAY",
            prompt: "Explain the process.",
            position: 2,
            points: 3,
            explanation: "",
            choices: [],
            accepted_answer_groups: [],
            rubric_criteria: [
              {
                id: 601,
                position: 1,
                title: "Accuracy",
                description: "Explains the process accurately.",
                max_points: 3,
              },
            ],
            skills: [],
          },
          {
            id: 303,
            question_type: "ENUMERATION",
            prompt: "List the reactants.\nUse the terms from the lesson.",
            position: 3,
            points: 2,
            explanation: "",
            choices: [],
            accepted_answer_groups: [
              { id: 402, position: 1, alternatives: [{ id: 503, text: "Water" }] },
              { id: 403, position: 2, alternatives: [{ id: 504, text: "Carbon dioxide" }] },
            ],
            rubric_criteria: [],
            skills: [],
          },
        ],
      },
    });

    render(<AssessmentReviewPage assessmentId="42" />);

    expect(await screen.findByText("Short Answer")).toBeInTheDocument();
    expect(screen.getByText(/Photosynthesis or Photo synthesis/)).toBeInTheDocument();
    expect(screen.getByText("Essay")).toBeInTheDocument();
    expect(screen.getByText(/Accuracy/)).toBeInTheDocument();
    expect(screen.getByText("Explains the process accurately.")).toBeInTheDocument();
    expect(screen.getByText("3 max points")).toBeInTheDocument();
    expect(screen.getByText("Enumeration")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /List the reactants/ })).toHaveClass("whitespace-pre-wrap");
    expect(screen.getByRole("list", { name: "Accepted answers for Question 3" })).toHaveTextContent(
      /Expected item 1: Water.*Expected item 2: Carbon dioxide/,
    );
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /edit|save|delete|remove/i })).not.toBeInTheDocument();
  });

  it("shows a safe error and retries the existing strict detail request", async () => {
    const user = userEvent.setup();
    mocks.loadAssessment
      .mockResolvedValueOnce({ ok: false, status: 503, fieldErrors: {}, nonFieldError: null })
      .mockResolvedValueOnce({ ok: true, status: 200, data: assessment });
    render(<AssessmentReviewPage assessmentId="42" />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "SkillTrack is temporarily unavailable. Please try again.",
    );
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("heading", { name: assessment.title })).toBeInTheDocument();
    expect(mocks.loadAssessment).toHaveBeenCalledTimes(2);
    expect(mocks.loadAssessment).toHaveBeenLastCalledWith(42, expect.any(AbortSignal));
  });

  it("rejects an invalid route identifier without making a request", async () => {
    render(<AssessmentReviewPage assessmentId="unsafe" />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This assessment link is invalid.",
    );
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
    expect(mocks.loadAssessment).not.toHaveBeenCalled();
  });

  it("hides the prior answer key while a changed route loads", async () => {
    let resolveSecond:
      | ((value: { ok: true; status: 200; data: AssessmentDetail }) => void)
      | undefined;
    mocks.loadAssessment
      .mockResolvedValueOnce({ ok: true, status: 200, data: assessment })
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveSecond = resolve;
        }),
      );
    const view = render(<AssessmentReviewPage assessmentId="42" />);

    expect(await screen.findByRole("heading", { name: assessment.title })).toBeInTheDocument();
    view.rerender(<AssessmentReviewPage assessmentId="43" />);

    expect(screen.getByRole("status")).toHaveTextContent("Loading assessment review.");
    expect(screen.queryByText("First correct choice")).not.toBeInTheDocument();
    resolveSecond?.({
      ok: true,
      status: 200,
      data: { ...assessment, id: 43, title: "Current assessment" },
    });
    expect(await screen.findByRole("heading", { name: "Current assessment" })).toBeInTheDocument();
  });

  it.each(["DRAFT", "CLOSED", "ARCHIVED"] as const)("preserves read-only access for %s", async (status) => {
    mocks.loadAssessment.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: {
        ...assessment,
        status,
        curriculum_subject: null,
        subject: "",
        grade_level: "",
        duration_minutes: null,
        answer_review_policy: "AFTER_CLOSE",
        results_released_at: status === "ARCHIVED" ? "2026-10-03T00:00:00Z" : null,
      },
    });
    render(<AssessmentReviewPage assessmentId="42" />);

    expect(await screen.findByText(new RegExp(`^${status}$`, "i"))).toBeInTheDocument();
    expect(screen.getAllByText("Not specified")).toHaveLength(2);
    expect(screen.getByText("Untimed")).toBeInTheDocument();
    expect(screen.getByText("After assessment closes")).toBeInTheDocument();
    if (status === "ARCHIVED") expect(screen.getByText("Manual — released")).toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it.each([
    [403, "Assessment review is available only to teachers and administrators."],
    [404, "This assessment is unavailable or does not belong to you."],
  ])("keeps an HTTP %s response distinct from empty content", async (status, message) => {
    mocks.loadAssessment.mockResolvedValueOnce({ ok: false, status });
    render(<AssessmentReviewPage assessmentId="42" />);
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.queryByText("No questions saved")).not.toBeInTheDocument();
    expect(screen.queryByText("First correct choice")).not.toBeInTheDocument();
  });

  it("clears loaded content, aborts superseded reads, and hides answers after authorization loss", async () => {
    let resolveSuperseded: (result: unknown) => void = () => undefined;
    mocks.loadAssessment
      .mockResolvedValueOnce({ ok: true, data: assessment })
      .mockReturnValueOnce(new Promise((resolve) => { resolveSuperseded = resolve; }));
    const view = render(<AssessmentReviewPage assessmentId="42" />);
    expect(await screen.findByText("First correct choice")).toBeInTheDocument();

    mocks.useAuth.mockReturnValue({ status: "authenticated", user: { id: 8, role: "TEACHER" } });
    view.rerender(<AssessmentReviewPage assessmentId="42" />);
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.queryByText("First correct choice")).not.toBeInTheDocument();
    const pendingSignal = mocks.loadAssessment.mock.lastCall?.[1] as AbortSignal;

    mocks.useAuth.mockReturnValue({ status: "authenticated", user: { id: 8, role: "PARENT" } });
    view.rerender(<AssessmentReviewPage assessmentId="42" />);
    expect(pendingSignal.aborted).toBe(true);
    resolveSuperseded({ ok: true, data: assessment });
    expect(await screen.findByRole("alert")).toHaveTextContent(/teachers and administrators/);
    expect(screen.queryByText("First correct choice")).not.toBeInTheDocument();
    expect(mocks.loadAssessment).toHaveBeenCalledTimes(2);
  });

  it("refuses a same-route response belonging to a different owner", async () => {
    mocks.loadAssessment.mockResolvedValueOnce({ ok: true, data: { ...assessment, created_by: 8 } });
    render(<AssessmentReviewPage assessmentId="42" />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/does not belong to you/);
    expect(screen.queryByText("First correct choice")).not.toBeInTheDocument();
  });
});
