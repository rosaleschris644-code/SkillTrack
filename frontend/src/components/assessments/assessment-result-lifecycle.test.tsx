import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TeacherRecommendation, TeacherResultDetail } from "@/lib/assessments/types";
import { MOCK_USERS, renderWithAuth } from "@/test/test-utils";

const mocks = vi.hoisted(() => ({
  loadAssessment: vi.fn(),
  loadTeacherResultDetail: vi.fn(),
  loadTeacherSubmissionResultDetail: vi.fn(),
  loadTeacherRecommendation: vi.fn(),
  loadTeacherSubmissionRecommendation: vi.fn(),
  generateRecommendation: vi.fn(),
  generateSubmissionRecommendation: vi.fn(),
  regenerateTeacherRecommendation: vi.fn(),
  approveRecommendation: vi.fn(),
  approveSubmissionRecommendation: vi.fn(),
  approveRecommendationWithEdits: vi.fn(),
  approveSubmissionRecommendationWithEdits: vi.fn(),
  rejectRecommendation: vi.fn(),
  rejectSubmissionRecommendation: vi.fn(),
  reviewPendingStudentAnswer: vi.fn(),
  requestEssayGradingSuggestion: vi.fn(),
}));

vi.mock("@/lib/assessments/client", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/assessments/client")>(),
  ...mocks,
}));
vi.mock("@/components/assessments/assessment-integrity", () => ({ TeacherIntegrityPanel: () => null }));

import { AssessmentResultDetailPage } from "@/components/assessments/assessment-result-detail-page";

const result: TeacherResultDetail = {
  id: 88, assignment_id: 42, assessment_id: 7, assessment_title: "Fractions",
  student_id: 3, student_username: "student-one", student_first_name: "Student", student_last_name: "One",
  status: "SCORED", submitted_at: "2026-10-04T08:00:00Z", earned_points: 8, total_points: 10,
  percentage: 80, skill_breakdown: [], attempt_number: 1, is_official: true,
  grading_pending: false, pending_answers: [], graded_essays: [],
};
const content = { summary: "Practise fractions.", strengths: ["Addition"], focus_areas: ["Division"], recommended_actions: ["Review examples"] };
const recommendation: TeacherRecommendation = {
  id: 4, status: "PENDING_TEACHER_REVIEW", source: "RULE_BASED", generated_content: content,
  final_content: null, is_teacher_revised: false, reviewed_at: null,
  created_at: "2026-10-04T08:00:00Z", updated_at: "2026-10-04T08:00:00Z",
};
const success = (data: unknown) => ({ ok: true, status: 200, data });
const unavailable = { ok: false, status: 503, error: null };
const missing = { ok: false, status: 404, error: null };
const pendingResult: TeacherResultDetail = {
  ...result, status: "SUBMITTED", grading_pending: true, percentage: null,
  pending_answers: [{
    id: 55, question_id: 66, question_prompt: "Name the process.", question_type: "SHORT_ANSWER",
    question_points: 5, text_response: "Student wording", enumeration_response: null,
    accepted_answer_groups: [{ id: 77, position: 1, alternatives: [{ id: 89, text: "Expected wording" }] }],
    rubric_criteria: [], teacher_feedback: "",
  }],
};
function render(ui: ReactElement) {
  return renderWithAuth(ui, { user: MOCK_USERS.TEACHER });
}
function deferred() {
  let resolve!: (value: unknown) => void;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}
function expectNoMutations() {
  expect(screen.queryByRole("button", { name: /generate recommendation|regenerate|approve|reject|edit|accept as correct|mark incorrect|confirm decision|review final grade/i })).not.toBeInTheDocument();
  for (const [name, mock] of Object.entries(mocks)) {
    if (!name.startsWith("load")) expect(mock).not.toHaveBeenCalled();
  }
}

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset());
  mocks.loadAssessment.mockResolvedValue(success({ id: 7, status: "PUBLISHED" }));
  mocks.loadTeacherResultDetail.mockResolvedValue(success(result));
  mocks.loadTeacherSubmissionResultDetail.mockResolvedValue(success(result));
  mocks.loadTeacherRecommendation.mockResolvedValue(success(recommendation));
  mocks.loadTeacherSubmissionRecommendation.mockResolvedValue(success(recommendation));
});

describe.each([undefined, "88"])("result lifecycle gate (submissionId=%s)", (submissionId) => {
  const page = () => <AssessmentResultDetailPage assessmentId="7" assignmentId="42" submissionId={submissionId} />;

  it.each(["none", "pending", "approved"])("keeps archived %s recommendations read-only without losing historical scores/content", async (state) => {
    mocks.loadAssessment.mockResolvedValue(success({ id: 7, status: "ARCHIVED" }));
    const response = state === "none" ? missing : success(state === "approved"
      ? { ...recommendation, status: "APPROVED", final_content: { ...content, summary: "Approved historical guidance." }, reviewed_at: "2026-10-05T08:00:00Z" }
      : recommendation);
    mocks.loadTeacherRecommendation.mockResolvedValue(response);
    mocks.loadTeacherSubmissionRecommendation.mockResolvedValue(response);
    render(page());
    expect(await screen.findByText("Archived assessments are read-only.")).toBeInTheDocument();
    expect(await screen.findByText(state === "none" ? /No recommendation has been generated/ : state === "approved" ? "Approved historical guidance." : content.summary)).toBeInTheDocument();
    expect(screen.getByText("8 / 10")).toBeInTheDocument();
    expectNoMutations();
    expect(submissionId ? mocks.loadTeacherSubmissionRecommendation : mocks.loadTeacherRecommendation)
      .toHaveBeenCalledWith(7, submissionId ? 88 : 42, expect.any(AbortSignal));
  });

  it.each(["none", "pending"])("fails closed during lifecycle loading with %s recommendation while keeping scores readable", async (state) => {
    const pending = deferred();
    mocks.loadAssessment.mockReturnValue(pending.promise);
    if (state === "none") {
      mocks.loadTeacherRecommendation.mockResolvedValue(missing);
      mocks.loadTeacherSubmissionRecommendation.mockResolvedValue(missing);
    }
    render(page());
    expect(await screen.findByText(state === "none" ? /No recommendation has been generated/ : content.summary)).toBeInTheDocument();
    expect(screen.getByText("8 / 10")).toBeInTheDocument();
    expect(screen.getByText(/Checking assessment status/)).toBeInTheDocument();
    expectNoMutations();
    await act(async () => pending.resolve(success({ id: 7, status: "ARCHIVED" })));
    expectNoMutations();
  });

  it.each(["http", "network", "wrong identity"])("fails closed after %s metadata failure and recovers with a safe GET retry", async (failure) => {
    if (failure === "network") mocks.loadAssessment.mockRejectedValueOnce(new Error("offline"));
    else mocks.loadAssessment.mockResolvedValueOnce(failure === "http" ? unavailable : success({ id: 9, status: "PUBLISHED" }));
    render(page());
    expect(await screen.findByText(/Assessment status could not be confirmed/)).toBeInTheDocument();
    expect(await screen.findByText(content.summary)).toBeInTheDocument();
    expectNoMutations();
    fireEvent.click(screen.getByRole("button", { name: "Retry assessment status" }));
    expect(await screen.findByRole("button", { name: "Approve" })).toBeEnabled();
    expect(mocks.loadAssessment).toHaveBeenCalledTimes(2);
    expect(mocks.loadTeacherResultDetail).toHaveBeenCalledTimes(submissionId ? 0 : 1);
  });

  it.each(["PUBLISHED", "CLOSED"])("preserves %s generation and review controls", async (status) => {
    mocks.loadAssessment.mockResolvedValue(success({ id: 7, status }));
    mocks.loadTeacherRecommendation.mockResolvedValueOnce(missing);
    mocks.loadTeacherSubmissionRecommendation.mockResolvedValueOnce(missing);
    const generate = submissionId ? mocks.generateSubmissionRecommendation : mocks.generateRecommendation;
    generate.mockResolvedValue({ ok: true, status: 201, data: recommendation });
    render(page());
    fireEvent.click(await screen.findByRole("button", { name: "Generate recommendation" }));
    expect(await screen.findByRole("button", { name: "Approve" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Reject" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Regenerate" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Edit before approving" })).toBeEnabled();
    expect(generate).toHaveBeenCalledExactlyOnceWith(7, submissionId ? 88 : 42, expect.any(AbortSignal));
  });

  it("removes an open editor immediately during revalidation and ignores superseded lifecycle responses", async () => {
    const old = deferred();
    const current = deferred();
    render(page());
    fireEvent.click(await screen.findByRole("button", { name: "Edit before approving" }));
    expect(screen.getByRole("button", { name: "Save edits and approve" })).toBeInTheDocument();
    mocks.loadAssessment.mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise);
    fireEvent(window, new Event("focus"));
    expect(screen.queryByLabelText("Summary")).not.toBeInTheDocument();
    expectNoMutations();
    fireEvent(window, new Event("focus"));
    await act(async () => current.resolve(success({ id: 7, status: "ARCHIVED" })));
    await act(async () => old.resolve(success({ id: 7, status: "PUBLISHED" })));
    expect(screen.getByText("Archived assessments are read-only.")).toBeInTheDocument();
    expect(screen.getByText(content.summary)).toBeInTheDocument();
    expectNoMutations();
  });

  it("gates adjacent pending grading using the same lifecycle check", async () => {
    mocks.loadTeacherResultDetail.mockResolvedValue(success(pendingResult));
    mocks.loadTeacherSubmissionResultDetail.mockResolvedValue(success(pendingResult));
    mocks.loadAssessment.mockResolvedValueOnce(success({ id: 7, status: "ARCHIVED" }));
    render(page());
    expect(await screen.findByText("Archived assessments are read-only.")).toBeInTheDocument();
    expect(screen.getByText("Awaiting teacher review")).toBeInTheDocument();
    expectNoMutations();
    fireEvent(window, new Event("focus"));
    fireEvent.click(await screen.findByRole("button", { name: "Accept as correct" }));
    expect(screen.getByRole("button", { name: "Confirm decision" })).toBeEnabled();
    const pending = deferred();
    mocks.loadAssessment.mockReturnValueOnce(pending.promise);
    fireEvent(window, new Event("focus"));
    expectNoMutations();
    expect(screen.getByRole("button", { name: "Confirm decision", hidden: true })).toBeDisabled();
    await act(async () => pending.resolve(success({ id: 7, status: "CLOSED" })));
    expect(screen.getByRole("button", { name: "Confirm decision" })).toBeEnabled();
    expect(mocks.reviewPendingStudentAnswer).not.toHaveBeenCalled();
  });

  it("keeps an unresolved result check available during metadata loading and failure while preserving the rubric draft", async () => {
    const essay = {
      ...pendingResult.pending_answers[0], id: 56, question_id: 67,
      question_prompt: "Explain the process.", question_type: "ESSAY" as const,
      accepted_answer_groups: [],
      rubric_criteria: [{ id: 90, position: 1, title: "Accuracy", description: "Explains the process.", max_points: 5 }],
    };
    const initial = { ...pendingResult, pending_answers: [...pendingResult.pending_answers, essay] };
    const checked = { ...pendingResult, pending_answers: [essay] };
    const initialLoad = submissionId ? mocks.loadTeacherSubmissionResultDetail : mocks.loadTeacherResultDetail;
    initialLoad.mockResolvedValueOnce(success(initial));
    mocks.loadTeacherSubmissionResultDetail.mockResolvedValueOnce(success(checked));
    mocks.reviewPendingStudentAnswer.mockResolvedValueOnce(unavailable);
    render(page());

    fireEvent.change(await screen.findByRole("spinbutton", { name: /Accuracy/ }), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Teacher feedback"), { target: { value: "Keep this rubric feedback." } });
    fireEvent.click(screen.getByRole("button", { name: "Review final grade" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm final grade" }));
    expect(await screen.findByText("Grading status needs confirmation")).toBeVisible();
    expect(screen.getByText("2 answers awaiting review")).toBeVisible();

    const metadata = deferred();
    mocks.loadAssessment.mockReturnValueOnce(metadata.promise);
    fireEvent(window, new Event("focus"));
    expect(screen.getByText(/Checking assessment status/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Check saved result" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Confirm final grade" })).not.toBeInTheDocument();
    await act(async () => metadata.resolve(unavailable));
    expect(screen.getByText(/Assessment status could not be confirmed/)).toBeVisible();
    expect(screen.getByText("Grading status needs confirmation")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Check saved result" }));
    expect(await screen.findByText("1 answer awaiting review")).toBeVisible();
    expect(screen.getByText(/still lists this answer/)).toBeVisible();
    expect(screen.getByText(/Assessment status could not be confirmed/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Review final grade" })).not.toBeInTheDocument();
    expect(mocks.loadAssessment).toHaveBeenCalledTimes(2);
    expect(mocks.loadTeacherSubmissionResultDetail).toHaveBeenCalledTimes(submissionId ? 2 : 1);
    expect(mocks.loadTeacherSubmissionResultDetail).toHaveBeenLastCalledWith(7, 88, expect.any(AbortSignal));
    expect(mocks.reviewPendingStudentAnswer).toHaveBeenCalledOnce();

    mocks.loadAssessment.mockResolvedValueOnce(success({ id: 7, status: "CLOSED" }));
    fireEvent.click(screen.getByRole("button", { name: "Retry assessment status" }));
    expect(await screen.findByRole("button", { name: "Review final grade" })).toBeEnabled();
    expect(screen.getByRole("spinbutton", { name: /Accuracy/ })).toHaveValue(2);
    expect(screen.getByLabelText("Teacher feedback")).toHaveValue("Keep this rubric feedback.");
    expect(screen.queryByRole("button", { name: "Confirm final grade" })).not.toBeInTheDocument();
    expect(mocks.reviewPendingStudentAnswer).toHaveBeenCalledOnce();
  });

  it.each([
    { id: 99 }, { assignment_id: 24 }, { assessment_id: 99 }, { student_id: 33 }, { attempt_number: 2 },
  ])("holds a mismatched grading receipt %j and recovers by re-reading the selected result", async (changed) => {
    const load = submissionId ? mocks.loadTeacherSubmissionResultDetail : mocks.loadTeacherResultDetail;
    load.mockResolvedValueOnce(success(pendingResult));
    mocks.loadTeacherSubmissionResultDetail.mockResolvedValueOnce(success(result));
    mocks.reviewPendingStudentAnswer.mockResolvedValueOnce(success({
      ...result, ...changed, student_first_name: "Unrelated", student_last_name: "learner",
    }));
    render(page());
    fireEvent.click(await screen.findByRole("button", { name: "Accept as correct" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm decision" }));
    expect(await screen.findByText("Grading status needs confirmation")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Student One" })).toBeVisible();
    expect(screen.queryByText("Unrelated learner")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm decision" })).toBeDisabled();
    expect(mocks.loadTeacherSubmissionRecommendation).not.toHaveBeenCalled();
    expect(mocks.loadTeacherRecommendation).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Check saved result" }));
    expect(await screen.findByText("8 / 10")).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(mocks.loadTeacherResultDetail).toHaveBeenCalledTimes(submissionId ? 0 : 1);
    expect(mocks.loadTeacherSubmissionResultDetail).toHaveBeenCalledTimes(submissionId ? 2 : 1);
    expect(mocks.loadTeacherSubmissionResultDetail).toHaveBeenLastCalledWith(7, 88, expect.any(AbortSignal));
    expect(mocks.reviewPendingStudentAnswer).toHaveBeenCalledOnce();
  });

  it.each([
    { student_id: 33 },
    { attempt_number: 2 },
  ])("keeps recovery pinned after a failed read and repeated incompatible results %j", async (changed) => {
    const initialLoad = submissionId ? mocks.loadTeacherSubmissionResultDetail : mocks.loadTeacherResultDetail;
    initialLoad.mockResolvedValueOnce(success(pendingResult));
    const recovered = { ...result, earned_points: 7, percentage: 70, is_official: false };
    mocks.loadTeacherSubmissionResultDetail
      .mockResolvedValueOnce(unavailable)
      .mockResolvedValueOnce(success({ ...pendingResult, ...changed, student_first_name: "Incompatible learner" }))
      .mockResolvedValueOnce(success({ ...recovered, ...changed }))
      .mockResolvedValueOnce(success(recovered));
    mocks.reviewPendingStudentAnswer.mockResolvedValueOnce(success({ ...result, id: 99 }));

    render(page());
    fireEvent.click(await screen.findByRole("button", { name: "Accept as correct" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm decision" }));
    expect(await screen.findByText("Grading status needs confirmation")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Check saved result" }));
    expect(await screen.findByText(/saved result could not be checked/)).toBeVisible();
    for (let retry = 0; retry < 2; retry++) {
      fireEvent.click(screen.getByRole("button", { name: "Check saved result" }));
      expect(await screen.findByText(/result could not be verified/)).toBeVisible();
      expect(screen.queryByText("Incompatible learner")).not.toBeInTheDocument();
      expect(screen.queryByText("7 / 10")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Confirm decision" })).toBeDisabled();
      expect(mocks.loadTeacherRecommendation).not.toHaveBeenCalled();
      expect(mocks.loadTeacherSubmissionRecommendation).not.toHaveBeenCalled();
    }

    fireEvent.click(screen.getByRole("button", { name: "Check saved result" }));
    expect(await screen.findByText("7 / 10")).toBeVisible();
    expect(screen.getByText("70%")).toBeVisible();
    expect(screen.getByText("Attempt 1")).toBeVisible();
    expect(screen.queryByText("Official result")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(mocks.loadTeacherResultDetail).toHaveBeenCalledTimes(submissionId ? 0 : 1);
    expect(mocks.loadTeacherSubmissionResultDetail).toHaveBeenCalledTimes(submissionId ? 5 : 4);
    for (const [assessment, submission] of mocks.loadTeacherSubmissionResultDetail.mock.calls) {
      expect([assessment, submission]).toEqual([7, 88]);
    }
    expect(mocks.reviewPendingStudentAnswer).toHaveBeenCalledOnce();
  });

  it("keeps a readable Draft result read-only", async () => {
    mocks.loadAssessment.mockResolvedValue(success({ id: 7, status: "DRAFT" }));
    render(page());
    expect(await screen.findByText(/changes are unavailable for this assessment status/)).toBeVisible();
    expect(screen.getByText("8 / 10")).toBeVisible();
    expect(await screen.findByText(content.summary)).toBeVisible();
    expectNoMutations();
  });
});

it("aborts lifecycle requests on identity change and unmount; old metadata cannot unlock another result", async () => {
  const pending = deferred();
  mocks.loadAssessment.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(unavailable);
  const view = render(<AssessmentResultDetailPage assessmentId="7" assignmentId="42" />);
  await screen.findByText(content.summary);
  const signal = mocks.loadAssessment.mock.calls[0][1] as AbortSignal;
  mocks.loadTeacherResultDetail.mockResolvedValue(success({ ...result, assessment_id: 8 }));
  view.rerender(<AssessmentResultDetailPage assessmentId="8" assignmentId="42" />);
  expect(signal.aborted).toBe(true);
  await screen.findByText(/Assessment status could not be confirmed/);
  await act(async () => pending.resolve(success({ id: 7, status: "PUBLISHED" })));
  expectNoMutations();
  view.unmount();
  expect((mocks.loadAssessment.mock.calls[1][1] as AbortSignal).aborted).toBe(true);
  fireEvent(window, new Event("focus"));
  await waitFor(() => expect(mocks.loadAssessment).toHaveBeenCalledTimes(2));
});
