import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { AuthContext, type AuthContextValue } from "@/components/auth/auth-provider";
import { AssessmentMetadataForm } from "./assessment-metadata-form";
import { StudentAssessmentTakeForm } from "./student-assessment-take-form";
import { StudentAssignmentDetailPage } from "./student-assignment-detail-page";
import { StudentDeliveryGate } from "./student-delivery-gate";
import { AssessmentResultDetailPage } from "./assessment-result-detail-page";
import type { AssessmentDetail, StudentAssessmentDetail, TeacherResultDetail } from "@/lib/assessments/types";

const mocks = vi.hoisted(() => ({
  loadStudentIntegrityPolicy: vi.fn(), loadTeacherIntegrityPolicy: vi.fn(), loadTeacherIntegritySummary: vi.fn(),
  recordStudentIntegritySignal: vi.fn(), updateTeacherIntegrityPolicy: vi.fn(), loadCurriculumSubjectOfferingList: vi.fn(),
  updateAssessment: vi.fn(), loadStudentAssessmentDraft: vi.fn(), saveStudentAssessmentDraft: vi.fn(),
  submitAssignedAssessment: vi.fn(), loadAssignedAssessmentResult: vi.fn(), loadAssignedAssessmentDetail: vi.fn(),
  loadAssignedAssessments: vi.fn(), loadStudentAssessmentTiming: vi.fn(), startStudentAssessment: vi.fn(),
  finalizeExpiredStudentAssessment: vi.fn(), loadTeacherResultDetail: vi.fn(), loadTeacherSubmissionResultDetail: vi.fn(),
}));
vi.mock("@/lib/assessments/integrity-client", () => ({
  loadStudentIntegrityPolicy: mocks.loadStudentIntegrityPolicy, loadTeacherIntegrityPolicy: mocks.loadTeacherIntegrityPolicy,
  loadTeacherIntegritySummary: mocks.loadTeacherIntegritySummary, recordStudentIntegritySignal: mocks.recordStudentIntegritySignal,
  updateTeacherIntegrityPolicy: mocks.updateTeacherIntegrityPolicy,
}));
vi.mock("@/lib/academics/client", async (original) => ({ ...await original<typeof import("@/lib/academics/client")>(),
  loadCurriculumSubjectOfferingList: mocks.loadCurriculumSubjectOfferingList }));
vi.mock("@/lib/assessments/client", async (original) => ({ ...await original<typeof import("@/lib/assessments/client")>(),
  updateAssessment: mocks.updateAssessment, loadStudentAssessmentDraft: mocks.loadStudentAssessmentDraft,
  saveStudentAssessmentDraft: mocks.saveStudentAssessmentDraft, submitAssignedAssessment: mocks.submitAssignedAssessment,
  loadAssignedAssessmentResult: mocks.loadAssignedAssessmentResult, loadAssignedAssessmentDetail: mocks.loadAssignedAssessmentDetail,
  loadAssignedAssessments: mocks.loadAssignedAssessments, loadStudentAssessmentTiming: mocks.loadStudentAssessmentTiming,
  startStudentAssessment: mocks.startStudentAssessment, finalizeExpiredStudentAssessment: mocks.finalizeExpiredStudentAssessment,
  loadTeacherResultDetail: mocks.loadTeacherResultDetail, loadTeacherSubmissionResultDetail: mocks.loadTeacherSubmissionResultDetail,
}));
vi.mock("@/components/assessments/assessment-page-shell", () => ({ AssessmentPageShell: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/components/assessments/teacher-result-detail-view", () => ({ TeacherResultDetailView: () => <p>Teacher score</p> }));
vi.mock("@/components/assessments/teacher-recommendation-panel", () => ({ TeacherRecommendationPanel: () => null }));
vi.mock("@/components/assessments/student-recommendation-panel", () => ({ StudentRecommendationPanel: () => null }));
vi.mock("@/components/assessments/student-assessment-result", () => ({ StudentAssessmentResult: () => <p>Final result</p> }));

const ok = (data: unknown) => ({ ok: true, status: 200, data });
const draft: AssessmentDetail = { id: 8, created_by: 2, title: "Controlled assessment", description: "Existing description",
  instructions: "Choose an answer", subject: "Science", grade_level: "7", curriculum_subject: null, status: "DRAFT",
  duration_minutes: null, randomize_delivery_order: false, result_release_mode: "IMMEDIATE", results_released_at: null,
  total_points: 0, created_at: "2026-10-17T00:00:00Z", updated_at: "2026-10-17T00:00:00Z", questions: [] };
const assessment: StudentAssessmentDetail = { id: 8, title: "Controlled assessment", description: "", instructions: "Choose",
  status: "PUBLISHED", duration_minutes: null, total_points: 1, questions: [{ id: 11, prompt: "Controlled question", points: 1,
    position: 1, question_type: "MCQ", response_item_count: 1, choices: [{ id: 101, text: "Answer", position: 1 }, { id: 102, text: "Other", position: 2 }] }] };
const policy = { tracking_enabled: true, attempt_id: 41, event_type: "PAGE_HIDDEN", max_events: 200, recorded_count: 0,
  limit_reached: false, recording_allowed: true, unavailable_reason: null };
const result: TeacherResultDetail = { id: 88, assignment_id: 9, assessment_id: 8, assessment_title: assessment.title,
  student_id: 3, student_username: "synthetic-student", student_first_name: "", student_last_name: "", status: "SCORED",
  submitted_at: "2026-10-17T00:00:00Z", earned_points: 1, total_points: 1, percentage: 100, skill_breakdown: [],
  attempt_number: 1, is_official: true, grading_pending: false, pending_answers: [], graded_essays: [] };
const timing = { status: "ACTIVE", server_now: "2026-10-17T00:00:00Z", available_from: null, due_at: null,
  started_at: "2026-10-17T00:00:00Z", expires_at: "2026-10-17T00:30:00Z", effective_cutoff: "2026-10-17T00:30:00Z", availability_code: null };
function session(children: ReactNode, role: "TEACHER" | "STUDENT") {
  const value: AuthContextValue = { status: "authenticated", user: { id: role === "TEACHER" ? 2 : 3,
    role, username: "synthetic", first_name: "", last_name: "" }, isLoggingOut: false, sessionError: null,
    acceptUser: vi.fn(), reloadSession: vi.fn(), logout: vi.fn() };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
let visibility: DocumentVisibilityState;
function changeVisibility(state: DocumentVisibilityState) { visibility = state; fireEvent(document, new Event("visibilitychange")); }
beforeEach(() => {
  vi.resetAllMocks(); visibility = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  mocks.loadStudentIntegrityPolicy.mockResolvedValue(ok(policy));
  mocks.loadTeacherIntegrityPolicy.mockResolvedValue(ok({ tracking_enabled: false }));
  mocks.updateTeacherIntegrityPolicy.mockImplementation((_id, input) => Promise.resolve(ok(input)));
  mocks.loadTeacherIntegritySummary.mockResolvedValue(ok({ tracking_enabled: true, recorded_count: 0, limit_reached: false, max_events: 200, events: [] }));
  mocks.loadCurriculumSubjectOfferingList.mockResolvedValue(ok([]));
  mocks.updateAssessment.mockResolvedValue(ok(draft));
  mocks.loadStudentAssessmentDraft.mockResolvedValue(ok({ revision: 0, updated_at: null, answers: [] }));
  mocks.saveStudentAssessmentDraft.mockImplementation((_id, input) => Promise.resolve(ok({ ...input, revision: input.revision + 1, updated_at: "2026-10-17T00:00:00Z" })));
  mocks.submitAssignedAssessment.mockResolvedValue(ok(result));
  mocks.loadAssignedAssessmentResult.mockResolvedValue({ ok: false, status: 404, error: { code: "submission.not_found", detail: "Not submitted" } });
  mocks.loadAssignedAssessments.mockResolvedValue(ok([]));
  mocks.loadAssignedAssessmentDetail.mockResolvedValue(ok({ ...assessment, duration_minutes: 30 }));
  mocks.loadStudentAssessmentTiming.mockResolvedValue(ok(timing));
  mocks.startStudentAssessment.mockResolvedValue(ok(timing));
  mocks.finalizeExpiredStudentAssessment.mockResolvedValue(ok(result));
  mocks.loadTeacherSubmissionResultDetail.mockResolvedValue(ok(result));
  mocks.loadTeacherResultDetail.mockResolvedValue(ok(result));
});
afterEach(() => vi.useRealTimers());

describe("Area 20C integration boundaries", () => {
  it("keeps the denied Student route's protected detail unmounted", async () => {
    render(session(
      <StudentDeliveryGate><StudentAssignmentDetailPage assignmentId="9" /></StudentDeliveryGate>,
      "TEACHER",
    ));
    expect(screen.getByRole("heading", { level: 1, name: "Assigned assessments are unavailable." })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Return to workspace" })).toHaveAttribute("href", "/workspace");
    expect(mocks.loadAssignedAssessmentResult).not.toHaveBeenCalled();
    expect(mocks.loadAssignedAssessments).not.toHaveBeenCalled();
    expect(mocks.loadAssignedAssessmentDetail).not.toHaveBeenCalled();
    expect(mocks.loadStudentAssessmentTiming).not.toHaveBeenCalled();
    expect(mocks.loadStudentAssessmentDraft).not.toHaveBeenCalled();
  });
  it("saves opt-in separately without changing or submitting metadata", async () => {
    const onSaved = vi.fn();
    render(session(<AssessmentMetadataForm mode="edit" assessmentId={8} initialAssessment={draft} onSaved={onSaved} />, "TEACHER"));
    const checkbox = screen.getByRole("checkbox", { name: "Track when students leave the assessment page" });
    await waitFor(() => expect(checkbox).toBeEnabled());
    await userEvent.click(checkbox);
    await waitFor(() => expect(checkbox).toBeChecked());
    expect(mocks.updateAssessment).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue("Existing description")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save details" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(draft));
    expect(mocks.updateAssessment.mock.calls[0][1]).not.toHaveProperty("tracking_enabled");
    expect(mocks.updateAssessment.mock.calls[0][1]).not.toHaveProperty("track_focus_changes");
  });
  it.each(["pending", "failed"])("%s telemetry never delays autosave or submission", async (state) => {
    if (state === "pending") mocks.recordStudentIntegritySignal.mockReturnValue(new Promise(() => {}));
    else mocks.recordStudentIntegritySignal.mockResolvedValue({ ok: false, status: 503, error: null });
    const onSubmitted = vi.fn();
    render(session(<StudentAssessmentTakeForm assignmentId={9} assessment={assessment} onSubmitted={onSubmitted} />, "STUDENT"));
    await screen.findByText("Page-visibility recording enabled");
    await screen.findByText("Saved");
    await userEvent.click(screen.getByRole("radio", { name: "Answer" }));
    changeVisibility("hidden");
    await waitFor(() => expect(mocks.recordStudentIntegritySignal).toHaveBeenCalledOnce());
    expect(mocks.recordStudentIntegritySignal.mock.calls[0][1].attempt_id).toBe(41);
    await waitFor(() => expect(mocks.saveStudentAssessmentDraft).toHaveBeenCalled());
    await userEvent.click(screen.getByRole("button", { name: "Submit assessment" }));
    await waitFor(() => expect(onSubmitted).toHaveBeenCalledWith(result));
    expect(mocks.submitAssignedAssessment.mock.calls[0][1]).toEqual([{ question_id: 11, choice_id: 101 }]);
    changeVisibility("visible"); changeVisibility("hidden");
    expect(mocks.recordStudentIntegritySignal).toHaveBeenCalledOnce();
    expect(screen.getByRole("radio", { name: "Answer" })).toBeDisabled();
  });
  it("does not fetch or collect before timed Start; uses the policy Attempt after Start", async () => {
    mocks.loadStudentAssessmentTiming.mockResolvedValueOnce(ok({ ...timing, status: "NOT_STARTED", started_at: null, expires_at: null, effective_cutoff: null }));
    render(session(<StudentAssignmentDetailPage assignmentId="9" />, "STUDENT"));
    const start = await screen.findByRole("button", { name: "Start assessment" });
    changeVisibility("hidden"); expect(mocks.loadStudentIntegrityPolicy).not.toHaveBeenCalled();
    await userEvent.click(start);
    await screen.findByText("Page-visibility recording enabled"); await screen.findByText("Saved");
    mocks.recordStudentIntegritySignal.mockReturnValue(new Promise(() => {}));
    changeVisibility("visible"); changeVisibility("hidden");
    expect(mocks.recordStudentIntegritySignal).toHaveBeenCalledWith(9,
      expect.objectContaining({ attempt_id: 41 }), expect.any(AbortSignal));
  });
  it("stops collection at timer expiration without changing timeout finalization", async () => {
    vi.useFakeTimers();
    mocks.loadStudentAssessmentTiming.mockResolvedValue(ok({ ...timing,
      expires_at: "2026-10-17T00:00:01Z", effective_cutoff: "2026-10-17T00:00:01Z" }));
    await act(async () => { render(session(<StudentAssignmentDetailPage assignmentId="9" />, "STUDENT")); });
    expect(screen.getByText("Page-visibility recording enabled")).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(mocks.finalizeExpiredStudentAssessment).toHaveBeenCalledExactlyOnceWith(9, expect.any(AbortSignal));
    expect(screen.getByText("Final result")).toBeInTheDocument();
    changeVisibility("hidden"); expect(mocks.recordStudentIntegritySignal).not.toHaveBeenCalled();
    expect(screen.queryByText("Page-visibility recording enabled")).not.toBeInTheDocument();
  });
  it.each([true, false])("loads the exact result Submission, not assignment/current Attempt (exact route=%s)", async (exactRoute) => {
    render(session(<AssessmentResultDetailPage assessmentId="8" assignmentId="9" {...(exactRoute ? { submissionId: "88" } : {})} />, "TEACHER"));
    await screen.findByText("Tracking enabled");
    expect(mocks.loadTeacherIntegritySummary).toHaveBeenCalledExactlyOnceWith(8, 88, expect.any(AbortSignal));
  });
});
