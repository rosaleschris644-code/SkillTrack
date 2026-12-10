import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AssessmentResultsListPage } from "@/components/assessments/assessment-results-list-page";
import { AuthContext, type AuthContextValue } from "@/components/auth/auth-provider";
import type { ManagedAssessmentListItem, TeacherAssignmentListItem, TeacherResultListItem } from "@/lib/assessments/types";
import { MOCK_USERS } from "@/test/test-utils";

const mocks = vi.hoisted(() => ({
  loadManagedAssessments: vi.fn(),
  loadTeacherAssignments: vi.fn(),
  loadTeacherResults: vi.fn(),
}));

vi.mock("@/lib/assessments/client", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/assessments/client")>(),
  ...mocks,
}));

vi.mock("@/components/assessments/teacher-review-queue", () => ({
  TeacherReviewQueue: ({ assessmentId, onExit }: { assessmentId: number; onExit: () => void }) => (
    <div>Queue for {assessmentId}<button onClick={onExit}>Back to results</button></div>
  ),
}));

const SUBMITTED_AT = "2026-10-01T09:00:00Z";
const ok = <T,>(data: T) => ({ ok: true, status: 200, data });
const unavailable = (status: number) => ({ ok: false, status });

function metadata(overrides: Partial<ManagedAssessmentListItem> = {}): ManagedAssessmentListItem {
  return {
    id: 9, title: "Historical science quiz", subject: "Science", grade_level: "Grade 8",
    status: "CLOSED", duration_minutes: null, randomize_delivery_order: false,
    result_release_mode: "MANUAL", results_released_at: null, question_count: 6,
    total_points: 35, created_at: SUBMITTED_AT, updated_at: SUBMITTED_AT, ...overrides,
  };
}

function scored(overrides: Partial<TeacherResultListItem> = {}): TeacherResultListItem {
  return {
    assignment_id: 20, submission_id: 30, assessment_id: 9, assessment_title: "Historical science quiz",
    student_id: 40, student_username: "student-one", student_first_name: "Student", student_last_name: "One",
    status: "SCORED", submitted_at: SUBMITTED_AT, earned_points: 4, total_points: 5,
    percentage: 80, attempt_number: 1, is_official: true, grading_pending: false, ...overrides,
  };
}

function pending(overrides: Partial<TeacherResultListItem> = {}) {
  return scored({
    submission_id: 31, status: "SUBMITTED", earned_points: 2, percentage: null,
    attempt_number: 2, is_official: false, grading_pending: true, ...overrides,
  });
}

function assignment(id: number, studentId: number, hasHistory = true): TeacherAssignmentListItem {
  return {
    id, student_id: studentId, student_username: "student-" + studentId, student_first_name: "Student",
    student_last_name: "Example", available_from: null, due_at: null, assigned_at: SUBMITTED_AT,
    is_submitted: false, has_submission_history: hasHistory, current_attempt_number: 2,
    current_attempt_status: "COMPLETED", can_grant_retake: false,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

function metric(name: string) {
  return screen.getByText(name, { selector: "dt" }).nextElementSibling;
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.loadManagedAssessments.mockResolvedValue(ok([metadata()]));
  mocks.loadTeacherAssignments.mockResolvedValue(ok([assignment(20, 40)]));
  mocks.loadTeacherResults.mockResolvedValue(ok([scored()]));
});

describe("AssessmentResultsListPage", () => {
  it("keeps recipient, submission and official-score counts distinct while filters change", async () => {
    const user = userEvent.setup();
    mocks.loadTeacherResults.mockResolvedValue(ok([
      pending(), scored(),
      pending({ assignment_id: 21, student_id: 41, submission_id: 32, attempt_number: 1, student_last_name: "Two" }),
    ]));
    mocks.loadTeacherAssignments.mockResolvedValue(ok([
      assignment(20, 40), assignment(21, 41), assignment(22, 42, false),
    ]));

    const { container } = render(<AssessmentResultsListPage assessmentId="9" />);
    expect(await screen.findByRole("heading", { name: "Historical science quiz" })).toBeInTheDocument();
    expect(metric("Assigned recipients")).toHaveTextContent("3");
    expect(metric("Submitted recipients")).toHaveTextContent("2");
    expect(metric("Submissions awaiting grading")).toHaveTextContent("2");
    expect(metric("Official scores")).toHaveTextContent("1");
    expect(screen.getByText("2 of 3 recipients submitted")).toBeInTheDocument();
    expect(screen.getByText("67%")).toBeInTheDocument();
    expect(screen.getByText("35 assessment points")).toBeInTheDocument();
    expect(screen.getByText("Score 4 / 5")).toBeInTheDocument();
    expect(screen.getByText("Awaiting release")).toBeInTheDocument();
    expect(screen.getByText("1 result")).toBeInTheDocument();

    const distribution = container.querySelector("#teacher-score-distribution-heading")!;
    const table = screen.getByRole("table", { name: "Submitted results" });
    expect(Boolean(distribution.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
    await user.selectOptions(screen.getByLabelText("Review status"), "pending");
    expect(screen.getByText(/2 of 3 submissions shown/)).toBeInTheDocument();
    expect(metric("Assigned recipients")).toHaveTextContent("3");
    expect(metric("Official scores")).toHaveTextContent("1");
    expect(screen.getByRole("link", { name: "Review Attempt 2 answers for Student One" }))
      .toHaveAttribute("href", "/workspace/assessments/assign/9/results/20?submissionId=31");
  });

  it.each(["DRAFT", "PUBLISHED", "CLOSED", "ARCHIVED"] as const)(
    "uses the owned %s metadata from the managed endpoint",
    async (status) => {
      mocks.loadTeacherResults.mockResolvedValue(ok(status === "DRAFT" ? [] : [scored()]));
      mocks.loadTeacherAssignments.mockResolvedValue(ok(status === "DRAFT" ? [] : [assignment(20, 40)]));
      mocks.loadManagedAssessments.mockResolvedValue(ok([
        metadata({ id: 10, title: "Wrong assessment" }),
        metadata({ status, results_released_at: status === "ARCHIVED" ? SUBMITTED_AT : null }),
      ]));
      render(<AssessmentResultsListPage assessmentId="9" />);
      expect(await screen.findByRole("heading", { name: "Historical science quiz" })).toBeInTheDocument();
      const details = within(screen.getByRole("list", { name: "Assessment details" }));
      expect(details.getByText("Science")).toBeInTheDocument();
      expect(details.getByText("Grade 8")).toBeInTheDocument();
      expect(screen.getByText(status[0] + status.slice(1).toLowerCase())).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Back to assessments" })).toHaveAttribute("href", "/workspace/assessments");
      if (status === "ARCHIVED") {
        expect(screen.getByText("Archived results are read-only.")).toBeInTheDocument();
        expect(screen.getByText("Released")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: /Review queue|Release results/ })).not.toBeInTheDocument();
      }
    },
  );

  it.each([
    [[], "No assigned recipients.", false],
    [[assignment(20, 40, false)], "No submitted results yet.", true],
  ] as const)("distinguishes empty assignment and submission results", async (assignments, empty, percentage) => {
    mocks.loadTeacherAssignments.mockResolvedValue(ok(assignments));
    mocks.loadTeacherResults.mockResolvedValue(ok([]));
    render(<AssessmentResultsListPage assessmentId="9" />);
    expect(await screen.findByText(empty)).toBeInTheDocument();
    expect(metric("Submitted recipients")).toHaveTextContent("0");
    expect(metric("Submissions awaiting grading")).toHaveTextContent("0");
    expect(screen.queryByRole("button", { name: "Refresh results" })).not.toBeInTheDocument();
    expect(screen.queryByText("0%") !== null).toBe(percentage);
    expect(screen.getByText(/No official scored results/)).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("keeps saved scores readable while ancillary metadata is delayed or unavailable", async () => {
    const delayed = deferred<ReturnType<typeof unavailable>>();
    mocks.loadManagedAssessments.mockReturnValue(delayed.promise);
    render(<AssessmentResultsListPage assessmentId="9" />);
    expect(await screen.findByText("Score 4 / 5")).toBeInTheDocument();
    expect(screen.getByText("Loading assessment details.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Historical science quiz" })).toBeInTheDocument();
    await act(() => delayed.resolve(unavailable(503)));
    expect(screen.getByText(/Assessment details are unavailable/)).toBeInTheDocument();
    expect(screen.queryByText("Awaiting release")).not.toBeInTheDocument();
    expect(screen.getByText("Score 4 / 5")).toBeInTheDocument();
  });

  it("provides a labeled disclosure for the compact distribution layout", async () => {
    const user = userEvent.setup();
    render(<AssessmentResultsListPage assessmentId="9" />);
    const disclosure = await screen.findByRole("button", { name: "Official score distribution" });
    const chart = document.getElementById(disclosure.getAttribute("aria-controls")!);
    expect(disclosure).toHaveAttribute("aria-expanded", "false");
    expect(chart).toHaveClass("hidden", "lg:block");
    await user.click(disclosure);
    expect(disclosure).toHaveAttribute("aria-expanded", "true");
    expect(chart).not.toHaveClass("hidden");
    expect(disclosure).toHaveFocus();
    await user.click(disclosure);
    expect(disclosure).toHaveAttribute("aria-expanded", "false");
  });

  it.each(["failed", "missing-history", "missing-recipient", "wrong-student", "duplicate"] as const)(
    "omits the participation ratio for an %s assignment read",
    async (scenario) => {
      const responses = {
        failed: unavailable(503), "missing-history": ok([assignment(20, 40, false)]),
        "missing-recipient": ok([assignment(21, 41)]), "wrong-student": ok([assignment(20, 41)]),
        duplicate: ok([assignment(20, 40), assignment(20, 40)]),
      };
      mocks.loadTeacherAssignments.mockResolvedValue(responses[scenario]);
      render(<AssessmentResultsListPage assessmentId="9" />);
      expect(await screen.findByText("Score 4 / 5")).toBeInTheDocument();
      expect(screen.queryByText(/\d+ of \d+ recipients submitted/)).not.toBeInTheDocument();
      const conflict = scenario !== "failed" && scenario !== "duplicate";
      expect(metric(conflict ? "Submitted recipients (loaded)" : "Submitted recipients")).toHaveTextContent("1");
      expect(screen.getByText(conflict ? /records do not currently agree/ : /Assignment recipients could not be loaded/)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Refresh results" }) !== null).toBe(conflict);
      expect(screen.getByRole("link", { name: /View Attempt 1 result/ })).toHaveAttribute(
        "href", "/workspace/assessments/assign/9/results/20?submissionId=30",
      );
    },
  );

  it("qualifies a pre-submission snapshot when later assignment history shows a submission, then refreshes by reading", async () => {
    const user = userEvent.setup();
    const history = deferred<ReturnType<typeof ok<TeacherAssignmentListItem[]>>>();
    const submission = pending({ attempt_number: 1 });
    mocks.loadTeacherResults.mockResolvedValueOnce(ok([])).mockResolvedValueOnce(ok([submission]));
    mocks.loadTeacherAssignments.mockReturnValueOnce(history.promise);

    render(<AssessmentResultsListPage assessmentId="9" />);
    expect(await screen.findByText("Loading assignment recipients.")).toBeInTheDocument();
    expect(screen.queryByText("Results need refreshing.")).not.toBeInTheDocument();
    await act(() => history.resolve(ok([{ ...assignment(20, 40), is_submitted: true }])));

    expect(metric("Submitted recipients (loaded)")).toHaveTextContent("0");
    expect(metric("Submissions awaiting grading (loaded)")).toHaveTextContent("0");
    expect(screen.queryByText("Submitted recipients", { selector: "dt" })).not.toBeInTheDocument();
    expect(screen.queryByText("Submissions awaiting grading", { selector: "dt" })).not.toBeInTheDocument();
    expect(screen.getByText(/Participation percentage is unavailable/)).toBeInTheDocument();
    expect(screen.queryByText("No submitted results yet.")).not.toBeInTheDocument();
    expect(screen.getByText("No submissions in the loaded results.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Refresh results" }));
    expect(await screen.findByText("1 of 1 recipients submitted")).toBeInTheDocument();
    expect(metric("Submitted recipients")).toHaveTextContent("1");
    expect(metric("Submissions awaiting grading")).toHaveTextContent("1");
    expect(screen.getByText("Awaiting teacher review")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Review queue (1)" })).toBeInTheDocument();
    expect(screen.queryByText("Results need refreshing.")).not.toBeInTheDocument();
    for (const load of [mocks.loadTeacherResults, mocks.loadTeacherAssignments]) {
      expect(load.mock.calls.map(([id]) => id)).toEqual([9, 9]);
      expect(load.mock.calls[0][1].aborted).toBe(true);
    }
    expect(mocks.loadManagedAssessments).toHaveBeenCalledTimes(2);
  });

  it("retains saved scores and discoverable pending rows when the loaded collection is incompatible", async () => {
    mocks.loadTeacherResults.mockResolvedValue(ok([pending(), scored({ earned_points: 8, total_points: 8, percentage: 100 })]));
    mocks.loadTeacherAssignments.mockResolvedValue(ok([assignment(21, 41)]));
    render(<AssessmentResultsListPage assessmentId="9" />);
    expect(await screen.findByText("Score 8 / 8")).toBeInTheDocument();
    expect(metric("Official scores (loaded)")).toHaveTextContent("1");
    expect(metric("Submissions awaiting grading (loaded)")).toHaveTextContent("1");
    expect(screen.getByText(/Official finalized scores in the loaded Results snapshot/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Review queue (1 loaded)" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Review Attempt 2 answers/ })).toHaveAttribute(
      "href", "/workspace/assessments/assign/9/results/20?submissionId=31",
    );
  });

  it("keeps the conflict qualified through a persistent mismatch, pending and failed counts, and a later recovery", async () => {
    const user = userEvent.setup();
    const delayed = deferred<ReturnType<typeof unavailable>>();
    mocks.loadTeacherResults.mockResolvedValue(ok([]));
    mocks.loadTeacherAssignments.mockResolvedValue(ok([assignment(20, 40, false)]))
      .mockResolvedValueOnce(ok([assignment(20, 40)]))
      .mockResolvedValueOnce(ok([assignment(20, 40)]))
      .mockReturnValueOnce(delayed.promise);
    render(<AssessmentResultsListPage assessmentId="9" />);
    await user.click(await screen.findByRole("button", { name: "Refresh results" }));
    await user.click(await screen.findByRole("button", { name: "Refresh results" }));
    expect(await screen.findByText(/Checking assignment recipients/)).toBeInTheDocument();
    expect(screen.queryByText("No submitted results yet.")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Refresh results" })).not.toBeInTheDocument();
    await act(() => delayed.resolve(unavailable(503)));
    expect(screen.getByText(/could not be loaded to resolve the earlier mismatch/)).toBeInTheDocument();
    expect(screen.queryByText("No submitted results yet.")).not.toBeInTheDocument();
    expect(mocks.loadTeacherResults).toHaveBeenCalledTimes(3);
    await user.click(screen.getByRole("button", { name: "Refresh results" }));
    expect(await screen.findByText("No submitted results yet.")).toBeInTheDocument();
    expect(metric("Submitted recipients")).toHaveTextContent("0");
    expect(mocks.loadTeacherResults).toHaveBeenCalledTimes(4);
  });

  it("does not retain conflicting records or recovery actions after refresh loses access", async () => {
    const user = userEvent.setup();
    mocks.loadTeacherAssignments.mockResolvedValue(ok([assignment(21, 41)]));
    mocks.loadTeacherResults.mockResolvedValueOnce(ok([scored()])).mockResolvedValueOnce(unavailable(403));
    render(<AssessmentResultsListPage assessmentId="9" />);
    expect(await screen.findByText("Score 4 / 5")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Refresh results" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("available only to teachers");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Refresh results" })).not.toBeInTheDocument();
  });

  it("preserves the grading queue entry and recovers from a failed return refresh", async () => {
    const user = userEvent.setup();
    mocks.loadTeacherResults
      .mockResolvedValueOnce(ok([pending(), scored()]))
      .mockResolvedValueOnce(unavailable(503))
      .mockResolvedValueOnce(ok([scored()]));
    render(<AssessmentResultsListPage assessmentId="9" />);
    await user.click(await screen.findByRole("button", { name: "Review queue (1)" }));
    expect(screen.getByText("Queue for 9")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back to results" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("temporarily unavailable");
    expect(screen.queryByText("Score 4 / 5")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Score 4 / 5")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Review queue/ })).not.toBeInTheDocument();
    expect(mocks.loadTeacherResults).toHaveBeenCalledTimes(3);
  });

  it("suppresses the parent assessment retry while the queue owns the mounted workflow", async () => {
    const user = userEvent.setup();
    mocks.loadTeacherResults.mockResolvedValue(ok([pending(), scored()]));
    mocks.loadTeacherAssignments.mockResolvedValue(unavailable(503));
    render(<AssessmentResultsListPage assessmentId="9" />);
    expect(await screen.findByRole("button", { name: "Retry assessment data" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Review queue (1)" }));
    expect(screen.getByText("Queue for 9")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Retry assessment data" })).not.toBeInTheDocument();
    expect(mocks.loadTeacherResults).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "Back to results" }));
    expect(await screen.findByRole("button", { name: "Retry assessment data" })).toBeEnabled();
    expect(mocks.loadTeacherResults).toHaveBeenCalledTimes(2);
  });

  it.each([401, 403, 404] as const)("does not expose assessment metadata after result status %s", async (status) => {
    mocks.loadTeacherResults.mockResolvedValue(unavailable(status));
    render(<AssessmentResultsListPage assessmentId="9" />);
    const messages = { 401: "session has expired", 403: "available only to teachers", 404: "unavailable or you do not own it" };
    expect(await screen.findByRole("alert")).toHaveTextContent(messages[status]);
    expect(screen.queryByText("Historical science quiz")).not.toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });

  it.each(["", "0", "09", "9.0", "9007199254740992"])("does not request invalid route ID %s", (id) => {
    render(<AssessmentResultsListPage assessmentId={id} />);
    expect(screen.getByRole("alert")).toHaveTextContent("identifier is invalid");
    expect(mocks.loadTeacherResults).not.toHaveBeenCalled();
    expect(mocks.loadTeacherAssignments).not.toHaveBeenCalled();
    expect(mocks.loadManagedAssessments).not.toHaveBeenCalled();
  });

  it.each([
    [scored({ assessment_id: 11 })],
    [scored(), pending({ submission_id: 30 })],
    [scored(), pending({ student_id: 77 })],
    [scored(), pending({ assignment_id: 77 })],
  ])("rejects contradictory results without exposing rows, metrics or context", async (...results) => {
    mocks.loadTeacherResults.mockResolvedValue(ok(results));
    render(<AssessmentResultsListPage assessmentId="9" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("could not be verified");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByText("Historical science quiz")).not.toBeInTheDocument();
    expect(screen.queryByText("Participation and grading")).not.toBeInTheDocument();
  });

  it("rejects late assessment and ancillary reads after A to B to A", async () => {
    const oldResults = deferred<ReturnType<typeof ok<TeacherResultListItem[]>>>();
    const oldMetadata = deferred<ReturnType<typeof ok<ManagedAssessmentListItem[]>>>();
    const oldAssignments = deferred<ReturnType<typeof ok<TeacherAssignmentListItem[]>>>();
    mocks.loadTeacherResults.mockReturnValueOnce(oldResults.promise)
      .mockResolvedValueOnce(ok([scored({ assessment_id: 10, assessment_title: "Assessment B" })]));
    mocks.loadManagedAssessments.mockReturnValueOnce(oldMetadata.promise)
      .mockResolvedValueOnce(ok([metadata({ id: 10, title: "Assessment B" })]));
    mocks.loadTeacherAssignments.mockReturnValueOnce(oldAssignments.promise);

    const view = render(<AssessmentResultsListPage assessmentId="9" />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading results");
    view.rerender(<AssessmentResultsListPage assessmentId="10" />);
    expect(await screen.findByRole("heading", { name: "Assessment B" })).toBeInTheDocument();
    view.rerender(<AssessmentResultsListPage assessmentId="9" />);
    expect(screen.queryByText("Assessment B")).not.toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Historical science quiz" })).toBeInTheDocument();
    await act(() => {
      oldResults.resolve(ok([scored({ student_first_name: "Obsolete", earned_points: 0, percentage: 0 })]));
      oldMetadata.resolve(ok([metadata({ title: "Obsolete title", status: "ARCHIVED" })]));
      oldAssignments.resolve(ok([]));
    });
    expect(screen.queryByText(/Obsolete|Archived results/)).not.toBeInTheDocument();
    expect(metric("Assigned recipients")).toHaveTextContent("1");
    expect(screen.getByText("Score 4 / 5")).toBeInTheDocument();
    expect(mocks.loadTeacherResults.mock.calls[0][1].aborted).toBe(true);
  });

  it("clears result rows and scoped requests immediately on actor change and logout", async () => {
    const auth: AuthContextValue = {
      status: "authenticated", user: MOCK_USERS.TEACHER, sessionError: null, isLoggingOut: false,
      acceptUser: vi.fn(), reloadSession: vi.fn(), logout: vi.fn(),
    };
    const page = (value: AuthContextValue) => (
      <AuthContext.Provider value={value}><AssessmentResultsListPage assessmentId="9" /></AuthContext.Provider>
    );
    const view = render(page(auth));
    expect(await screen.findByText("Score 4 / 5")).toBeInTheDocument();
    const pendingRead = deferred<ReturnType<typeof ok<TeacherResultListItem[]>>>();
    mocks.loadTeacherResults.mockReturnValueOnce(pendingRead.promise);
    view.rerender(page({ ...auth, user: { ...MOCK_USERS.TEACHER, id: 999 } }));
    expect(screen.queryByText("Score 4 / 5")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Loading results");
    view.rerender(page({ ...auth, user: null, status: "unauthenticated" }));
    await act(() => pendingRead.resolve(ok([scored()])));
    expect(screen.getByRole("alert")).toHaveTextContent("Sign in as a Teacher");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(mocks.loadTeacherResults).toHaveBeenCalledTimes(2);
    expect(mocks.loadTeacherResults.mock.calls[1][1].aborted).toBe(true);
  });
});
