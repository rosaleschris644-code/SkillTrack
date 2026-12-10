import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  list: vi.fn(), detail: vi.fn(), review: vi.fn(), suggest: vi.fn(),
  auth: vi.fn(), lifecycle: vi.fn(),
}));
vi.mock("@/components/auth/use-auth", () => ({ useAuth: () => mocks.auth() }));
vi.mock("@/lib/assessments/client", () => ({
  loadAssessment: (...args: unknown[]) => mocks.lifecycle(...args),
  loadTeacherResults: (...args: unknown[]) => mocks.list(...args),
  loadTeacherSubmissionResultDetail: (...args: unknown[]) => mocks.detail(...args),
  reviewPendingStudentAnswer: (...args: unknown[]) => mocks.review(...args),
  requestEssayGradingSuggestion: (...args: unknown[]) => mocks.suggest(...args),
}));

import { TeacherReviewQueue } from "@/components/assessments/teacher-review-queue";
import type { TeacherResultDetail, TeacherResultListItem } from "@/lib/assessments/types";
import { writeGradingDraft, rememberGradingSubmission } from "@/lib/assessments/teacher-grading-drafts";

const detail: TeacherResultDetail = {
  id: 44, assignment_id: 12, assessment_id: 7, assessment_title: "Written responses",
  student_id: 5, student_username: "student", student_first_name: "Student", student_last_name: "One",
  status: "SUBMITTED", submitted_at: "2026-10-10T08:00:00Z", earned_points: 0,
  total_points: 5, percentage: null, skill_breakdown: [], attempt_number: 1,
  is_official: false, grading_pending: true, graded_essays: [],
  pending_answers: [{
    id: 55, question_id: 66, question_prompt: "Name the process.", question_type: "SHORT_ANSWER",
    question_points: 5, text_response: "Student wording", enumeration_response: null,
    accepted_answer_groups: [{ id: 77, position: 1, alternatives: [{ id: 88, text: "Expected wording" }] }],
    rubric_criteria: [], teacher_feedback: "",
  }],
};
const second: TeacherResultDetail = { ...detail, id: 45, attempt_number: 2 };
const finalized: TeacherResultDetail = {
  ...detail, status: "SCORED", earned_points: 5, percentage: 100,
  grading_pending: false, pending_answers: [], is_official: true,
};
function row(result: TeacherResultDetail): TeacherResultListItem {
  return {
    submission_id: result.id, assignment_id: result.assignment_id, assessment_id: 7,
    assessment_title: result.assessment_title, student_id: result.student_id,
    student_username: result.student_username, student_first_name: result.student_first_name,
    student_last_name: result.student_last_name, status: result.status,
    submitted_at: result.submitted_at, earned_points: result.earned_points,
    total_points: result.total_points, percentage: result.percentage,
    attempt_number: result.attempt_number, is_official: result.is_official,
    grading_pending: result.grading_pending,
  };
}
const ok = <T,>(data: T) => ({ ok: true, status: 200, data });
const fail = (status: number) => ({ ok: false, status, error: null });
function deferred<T>() {
  let resolve!: (response: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}
const essay: TeacherResultDetail = {
  ...detail,
  pending_answers: [{
    ...detail.pending_answers[0], question_type: "ESSAY", accepted_answer_groups: [],
    rubric_criteria: [{ id: 91, position: 1, title: "Accuracy", description: "Correct reasoning", max_points: 5 }],
  }],
};

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset());
  sessionStorage.clear();
  mocks.auth.mockReturnValue({ status: "authenticated", user: { id: 9, role: "TEACHER" } });
  mocks.lifecycle.mockResolvedValue(ok({ id: 7, status: "PUBLISHED" }));
  mocks.list.mockResolvedValue(ok([row(detail), row(second)]));
  mocks.detail.mockImplementation((_assessment: number, id: number) => Promise.resolve(ok(id === 44 ? detail : second)));
});

describe("Teacher review queue", () => {
  it("loads only one exact attempt and navigates distinct attempts for the same Student", async () => {
    const user = userEvent.setup();
    render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    expect(await screen.findByText(/Position 1 of 2/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Student One.*Attempt 1/ })).toBeInTheDocument();
    expect(mocks.detail).toHaveBeenCalledTimes(1);
    expect(mocks.detail).toHaveBeenCalledWith(7, 44, expect.any(AbortSignal));
    await user.click(screen.getByRole("button", { name: "Next pending submission" }));
    expect(await screen.findByRole("heading", { name: /Student One.*Attempt 2/ })).toBeInTheDocument();
    expect(mocks.detail).toHaveBeenLastCalledWith(7, 45, expect.any(AbortSignal));
    expect(mocks.review).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Next pending submission" }));
    expect(await screen.findByRole("heading", { name: /Student One.*Attempt 1/ })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Previous pending submission" }));
    expect(await screen.findByRole("heading", { name: /Student One.*Attempt 2/ })).toBeInTheDocument();
    expect(mocks.list).toHaveBeenCalledTimes(1);
  });

  it("searches the loaded queue without navigating and selects exact attempts by keyboard", async () => {
    const user = userEvent.setup();
    render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    const trigger = await screen.findByRole("button", { name: "Open pending submissions" });
    trigger.focus();
    await user.keyboard("{Enter}");
    const dialog = screen.getByRole("dialog", { name: "Pending submissions" });
    const search = within(dialog).getByRole("searchbox", { name: "Search pending submissions" });
    await waitFor(() => expect(search).toHaveFocus());
    expect(within(dialog).getByRole("button", { name: /Attempt 1/ })).toHaveAttribute("aria-current", "true");
    await user.type(search, "Unknown");
    expect(within(dialog).getByText("No submissions match your search.")).toBeVisible();
    expect(mocks.detail).toHaveBeenCalledTimes(1);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(trigger).toHaveFocus());
    await user.keyboard("{Enter}");
    const reopened = within(screen.getByRole("dialog", { name: "Pending submissions" }));
    await user.type(reopened.getByRole("searchbox"), "student attempt 2");
    expect(screen.getByText("1 of 2 pending submissions shown")).toBeVisible();
    await user.tab();
    expect(reopened.getByRole("button", { name: /Student One.*Attempt 2/ })).toHaveFocus();
    await user.keyboard("{Enter}");
    const selectedHeading = await screen.findByRole("heading", { name: /Student One.*Attempt 2/ });
    expect(selectedHeading).toBeVisible();
    await waitFor(() => expect(selectedHeading).toHaveFocus());
    expect(mocks.list).toHaveBeenCalledTimes(1);
    expect(mocks.detail.mock.calls.map(([, id]) => id)).toEqual([44, 45]);
  });

  it.each(["expanded", "collapsed"])("restores dialog focus to the visible %s desktop control", async (presentation) => {
    const user = userEvent.setup();
    render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    const trigger = await screen.findByRole("button", { name: "Open pending submissions" });
    const collapse = screen.getByRole("button", { name: "Collapse submission navigator" });
    if (presentation === "collapsed") await user.click(collapse);
    const desktopControl = presentation === "collapsed"
      ? screen.getByRole("button", { name: "Open submission navigator" })
      : collapse;
    const visibleRect = new DOMRect(0, 0, 44, 44);
    const triggerRects = vi.spyOn(trigger, "getClientRects");
    const desktopRects = vi.spyOn(desktopControl, "getClientRects");
    triggerRects.mockReturnValue(Object.assign([visibleRect], { item: () => visibleRect }));
    try {
      trigger.focus();
      await user.keyboard("{Enter}");
      const dialog = screen.getByRole("dialog", { name: "Pending submissions" });
      await waitFor(() => expect(within(dialog).getByRole("searchbox")).toHaveFocus());
      triggerRects.mockReturnValue(Object.assign([], { item: () => null }));
      desktopRects.mockReturnValue(Object.assign([visibleRect], { item: () => visibleRect }));
      await user.keyboard("{Escape}");
      await waitFor(() => expect(desktopControl).toHaveFocus());
      await user.tab();
      const queue = screen.getByRole("region", { name: "Teacher review queue" });
      expect(queue.contains(document.activeElement)).toBe(true);
      expect(screen.getByRole("heading", { name: /Student One.*Attempt 1/ })).toBeVisible();
      expect(mocks.detail).toHaveBeenCalledTimes(1);
      expect(mocks.list).toHaveBeenCalledTimes(1);
      expect(mocks.review).not.toHaveBeenCalled();
    } finally {
      triggerRects.mockRestore();
      desktopRects.mockRestore();
    }
  });

  it("leaves the active draft intact when selecting its own entry or cancelling navigation", async () => {
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    mocks.detail.mockImplementation((_assessment, id) => Promise.resolve(ok(id === 44 ? essay : second)));
    render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    await user.type(await screen.findByRole("spinbutton"), "4");
    await user.click(screen.getByRole("button", { name: "Open pending submissions" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: /Attempt 1.*Current submission/ }));
    expect(confirm).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Previous pending submission" }));
    await user.click(screen.getByRole("button", { name: "Open pending submissions" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: /Attempt 2/ }));
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("dialog")).toBeVisible();
    await user.keyboard("{Escape}");
    expect(screen.getByRole("spinbutton")).toHaveValue(4);
    expect(mocks.detail).toHaveBeenCalledTimes(1);
    confirm.mockRestore();
  });

  it("keeps desktop selection, search, and the mounted Essay confirmation when the navigator is collapsed", async () => {
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    mocks.detail.mockImplementation((_assessment, id) => Promise.resolve(ok(id === 44 ? essay : second)));
    render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    const navigator = await screen.findByRole("complementary", { name: "Pending submissions" });
    const sidebar = within(navigator);
    await user.type(sidebar.getByRole("searchbox"), "student");
    expect(sidebar.getByText("2 of 2 pending submissions shown")).toBeVisible();
    expect(sidebar.getByRole("button", { name: /Attempt 1.*Current submission/ })).toHaveAttribute("aria-current", "true");
    await user.type(await screen.findByRole("spinbutton"), "4");
    await user.type(screen.getByRole("textbox", { name: "Teacher feedback" }), "Retain this draft.");
    await user.click(screen.getByRole("button", { name: "Review final grade" }));
    const gradingConfirmation = screen.getByRole("button", { name: "Confirm final grade" });
    await user.click(sidebar.getByRole("button", { name: /Attempt 2/ }));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(sidebar.getByRole("button", { name: /Attempt 1.*Current submission/ })).toHaveAttribute("aria-current", "true");
    await user.click(sidebar.getByRole("button", { name: "Collapse submission navigator" }));
    const expand = screen.getByRole("button", { name: "Open submission navigator" });
    expect(expand).toHaveFocus();
    expect(navigator).not.toBeVisible();
    expect(screen.getByRole("button", { name: "Confirm final grade" })).toBe(gradingConfirmation);
    await user.click(expand);
    expect(sidebar.getByRole("button", { name: "Collapse submission navigator" })).toHaveFocus();
    expect(sidebar.getByRole("searchbox")).toHaveValue("student");
    expect(screen.getByRole("button", { name: "Confirm final grade" })).toBe(gradingConfirmation);
    expect(screen.getByText("Retain this draft.")).toBeVisible();
    expect(mocks.detail).toHaveBeenCalledTimes(1);
    expect(mocks.list).toHaveBeenCalledTimes(1);
    expect(mocks.review).not.toHaveBeenCalled();
    expect(confirm).toHaveBeenCalledTimes(1);
    confirm.mockReturnValue(true);
    await user.click(sidebar.getByRole("button", { name: /Attempt 2/ }));
    expect(await screen.findByRole("heading", { name: /Attempt 2/ })).toBeVisible();
    expect(sidebar.getByRole("button", { name: /Attempt 2.*Current submission/ })).toHaveAttribute("aria-current", "true");
    expect(sessionStorage.getItem("skilltrack:teacher-grading:v1:9:7:44:55")).toBeNull();
    confirm.mockRestore();
  });

  it("preserves the intended exact attempt on a temporary detail failure", async () => {
    const user = userEvent.setup();
    mocks.detail.mockResolvedValueOnce(ok(detail)).mockResolvedValueOnce(fail(503));
    render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    await screen.findByText("Student wording");
    await user.click(screen.getByRole("button", { name: "Next pending submission" }));
    await screen.findByRole("alert");
    expect(screen.queryByText("Student wording")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry selected submission" }));
    expect(await screen.findByRole("heading", { name: /Attempt 2/ })).toBeVisible();
    expect(mocks.detail.mock.calls.map(([, id]) => id)).toEqual([44, 45, 45]);
    expect(mocks.list).toHaveBeenCalledTimes(1);
  });

  it("rejects a late exact detail after a newer deliberate selection", async () => {
    const user = userEvent.setup();
    const slow = deferred<ReturnType<typeof ok<TeacherResultDetail>>>();
    mocks.detail.mockResolvedValueOnce(ok(detail)).mockReturnValueOnce(slow.promise);
    render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    await screen.findByText("Student wording");
    await user.click(screen.getByRole("button", { name: "Next pending submission" }));
    expect(screen.queryByText("Student wording")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Open pending submissions" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: /Attempt 1/ }));
    await screen.findByRole("heading", { name: /Attempt 1/ });
    await act(async () => slow.resolve(ok(second)));
    expect(screen.queryByRole("heading", { name: /Attempt 2/ })).not.toBeInTheDocument();
    expect(mocks.detail.mock.calls[1][2].aborted).toBe(true);
  });

  it.each([
    { rows: undefined },
    { rows: [row(detail), row(detail)] },
    { rows: [{ ...row(detail), assessment_id: 8 }] },
    { rows: [row(detail), { ...row(second), student_id: 19 }] },
    { rows: [row(detail), { ...row(second), assignment_id: 99 }] },
  ])("rejects inconsistent or empty-body list success %# before accepting a count", async ({ rows }) => {
    mocks.list.mockResolvedValue(ok(rows));
    render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("could not be verified");
    expect(screen.getByText("Pending count unavailable")).toBeVisible();
    expect(screen.queryByText("No submissions are awaiting Teacher review.")).not.toBeInTheDocument();
    expect(mocks.detail).not.toHaveBeenCalled();
  });

  it("qualifies a failed refresh and refreshes workload without discarding mounted edits", async () => {
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const arriving = { ...row(second), submission_id: 46, assignment_id: 13, student_id: 6 };
    mocks.detail.mockResolvedValue(ok(essay));
    mocks.list.mockResolvedValueOnce(ok([row(detail)])).mockResolvedValueOnce(fail(503))
      .mockResolvedValueOnce(ok([arriving, row(detail)]));
    render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    await user.type(await screen.findByRole("spinbutton"), "4");
    await user.click(screen.getByRole("button", { name: "Refresh queue" }));
    expect(await screen.findByText("Loaded pending submissions: 1")).toBeVisible();
    expect(screen.getByRole("alert")).toHaveTextContent("Previously loaded counts may be outdated.");
    expect(screen.queryByText(/Position/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Refresh queue" }));
    expect(await screen.findByText("2 submissions awaiting review")).toBeVisible();
    expect(screen.getByText(/Position 2 of 2/)).toBeVisible();
    expect(screen.getByRole("spinbutton")).toHaveValue(4);
    expect(mocks.detail).toHaveBeenCalledTimes(1);
    expect(confirm).not.toHaveBeenCalled();
    confirm.mockRestore();
  });

  it("rechecks the selected exact detail when it is missing from a manual list and never fabricates a position", async () => {
    const user = userEvent.setup();
    mocks.list.mockResolvedValueOnce(ok([row(detail), row(second)])).mockResolvedValue(ok([row(second)]));
    mocks.detail.mockResolvedValueOnce(ok(essay)).mockResolvedValueOnce(fail(503)).mockResolvedValueOnce(ok(essay));
    render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    await user.type(await screen.findByRole("spinbutton"), "4");
    await user.click(screen.getByRole("button", { name: "Refresh queue" }));
    expect(await screen.findByRole("button", { name: "Retry selected submission" })).toBeVisible();
    expect(screen.getByText(/Queue needs refreshing/)).toBeVisible();
    expect(screen.queryByText(/Position/)).not.toBeInTheDocument();
    expect(screen.getByRole("spinbutton")).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Retry selected submission" }));
    await waitFor(() => expect(screen.getByRole("spinbutton")).toBeEnabled());
    expect(screen.getByRole("spinbutton")).toHaveValue(4);
    expect(mocks.detail.mock.calls.map(([, id]) => id)).toEqual([44, 44, 44]);
    expect(mocks.review).not.toHaveBeenCalled();
  });

  it("keeps completed evidence and one session credit when the list still reports pending", async () => {
    const user = userEvent.setup();
    mocks.review.mockResolvedValue(ok(finalized));
    render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    await user.click(await screen.findByRole("button", { name: "Accept as correct" }));
    await user.click(screen.getByRole("button", { name: "Confirm decision" }));
    expect(await screen.findByText(/Queue needs refreshing/)).toBeVisible();
    expect(screen.getByText("1 completed this session")).toBeVisible();
    expect(screen.queryByText(/Position/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Accept as correct" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Refresh queue" }));
    await waitFor(() => expect(mocks.list).toHaveBeenCalledTimes(3));
    expect(screen.getByText("1 completed this session")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Next pending submission" }));
    expect(await screen.findByRole("heading", { name: /Attempt 2/ })).toBeVisible();
    expect(screen.getByText("1 completed this session")).toBeVisible();
    expect(mocks.review).toHaveBeenCalledTimes(1);
  });

  it("ignores a superseded post-save list and preserves the newer selection", async () => {
    const user = userEvent.setup();
    const slow = deferred<ReturnType<typeof ok<TeacherResultListItem[]>>>();
    mocks.list.mockResolvedValueOnce(ok([row(detail), row(second)])).mockReturnValueOnce(slow.promise);
    mocks.review.mockResolvedValue(ok(finalized));
    render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    await user.click(await screen.findByRole("button", { name: "Accept as correct" }));
    await user.click(screen.getByRole("button", { name: "Confirm decision" }));
    await user.click(screen.getByRole("button", { name: "Next pending submission" }));
    expect(await screen.findByRole("heading", { name: /Attempt 2/ })).toBeVisible();
    await act(async () => slow.resolve(ok([])));
    expect(screen.getByText(/Position 1 of 1/)).toBeVisible();
    expect(mocks.list.mock.calls[1][1].aborted).toBe(true);
  });

  it("removes a finalized submission from the count without automatically grading or opening the next", async () => {
    const user = userEvent.setup();
    mocks.review.mockResolvedValue(ok(finalized));
    render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    await screen.findByText("Student wording");
    await user.click(screen.getByRole("button", { name: "Accept as correct" }));
    expect(mocks.review).not.toHaveBeenCalled();
    mocks.list.mockResolvedValue(ok([row(finalized), row(second)]));
    await user.click(screen.getByRole("button", { name: "Confirm decision" }));
    expect(await screen.findByText(/1 submission awaiting review/)).toBeInTheDocument();
    expect(screen.getByText(/Grading completed/)).toBeInTheDocument();
    expect(mocks.review).toHaveBeenCalledTimes(1);
    expect(mocks.review).toHaveBeenCalledWith(7, 44, 55, { decision: "accept" }, expect.any(AbortSignal));
    expect(mocks.detail).toHaveBeenCalledTimes(1);
  });

  it("keeps partially graded submissions pending and preserves other answers", async () => {
    const user = userEvent.setup();
    const remaining = { ...detail.pending_answers[0], id: 56, question_id: 67, question_prompt: "Second response" };
    mocks.detail.mockResolvedValue(ok({ ...detail, pending_answers: [detail.pending_answers[0], remaining] }));
    mocks.review.mockResolvedValue(ok({ ...detail, pending_answers: [remaining] }));
    render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    await screen.findByText("Second response");
    await user.click(screen.getAllByRole("button", { name: "Mark incorrect" })[0]);
    await user.click(screen.getByRole("button", { name: "Confirm decision" }));
    await waitFor(() => expect(screen.queryByText("Name the process.")).not.toBeInTheDocument());
    expect(screen.getByText("Second response")).toBeInTheDocument();
    expect(screen.getByText(/2 submissions awaiting review/)).toBeInTheDocument();
    expect(mocks.review).toHaveBeenCalledWith(7, 44, 55, { decision: "reject" }, expect.any(AbortSignal));
  });

  it("recovers a grading conflict by explicitly refreshing authoritative state", async () => {
    const user = userEvent.setup();
    mocks.review.mockResolvedValue({ ok: false, status: 409, error: null });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    await screen.findByText("Student wording");
    await user.click(screen.getByRole("button", { name: "Accept as correct" }));
    await user.click(screen.getByRole("button", { name: "Confirm decision" }));
    expect(await screen.findByText("Grading status needs confirmation")).toBeVisible();
    expect(screen.getByRole("button", { name: "Refresh queue" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Next pending submission" }));
    expect(confirm).toHaveBeenCalledExactlyOnceWith("Leave this submission before the saved grading result is checked?");
    expect(mocks.detail).toHaveBeenCalledTimes(1);
    const check = deferred<ReturnType<typeof ok<TeacherResultDetail>>>();
    mocks.detail.mockReturnValueOnce(check.promise);
    await user.click(screen.getByRole("button", { name: "Check saved result" }));
    expect(screen.getByRole("button", { name: "Next pending submission" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Back to results" })).toBeDisabled();
    await act(async () => check.resolve(ok(finalized)));
    expect(await screen.findByText("This submission no longer requires review.")).toBeVisible();
    expect(screen.queryByRole("heading", { name: /Attempt 2/ })).not.toBeInTheDocument();
    expect(screen.getByText("0 completed this session")).toBeVisible();
    expect(mocks.detail).toHaveBeenLastCalledWith(7, 44, expect.any(AbortSignal));
    expect(mocks.review).toHaveBeenCalledTimes(1);
    confirm.mockRestore();
  });

  it("requires confirmation to discard unsaved Essay edits and preserves cancelled edits", async () => {
    const user = userEvent.setup();
    mocks.detail.mockImplementation((_assessment: number, id: number) => Promise.resolve(ok(id === 44 ? essay : second)));
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    await screen.findByText("Score each rubric criterion");
    await user.type(screen.getByRole("spinbutton"), "4");
    await user.type(screen.getByRole("textbox", { name: "Teacher feedback" }), "Good work");
    await user.click(screen.getByRole("button", { name: "Next pending submission" }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("Discard unsaved grading edits"));
    expect(screen.getByRole("textbox", { name: "Teacher feedback" })).toHaveValue("Good work");
    expect(mocks.detail).toHaveBeenCalledTimes(1);
    confirm.mockReturnValue(true);
    await user.click(screen.getByRole("button", { name: "Next pending submission" }));
    expect(await screen.findByRole("heading", { name: /Attempt 2/ })).toBeInTheDocument();
    expect(mocks.review).not.toHaveBeenCalled();
    confirm.mockRestore();
  });

  it("guards applied AI suggestions without finalizing them", async () => {
    const user = userEvent.setup();
    mocks.detail.mockResolvedValue(ok(essay));
    mocks.suggest.mockResolvedValue(ok({ criterion_suggestions: [{ criterion_id: 91, points_awarded: 4, justification: "Advisory" }], overall_feedback: "Suggestion", suggested_total: 4 }));
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const exit = vi.fn();
    render(<TeacherReviewQueue assessmentId={7} onExit={exit} />);
    await screen.findByText("Score each rubric criterion");
    if (!screen.getByText("Optional AI grading suggestion").closest("details")?.open) await user.click(screen.getByText("Optional AI grading suggestion"));
    await user.click(screen.getByRole("button", { name: "Suggest with AI" }));
    await user.click(await screen.findByRole("button", { name: "Apply suggestions" }));
    await user.click(screen.getByRole("button", { name: "Back to results" }));
    expect(confirm).toHaveBeenCalled();
    expect(exit).not.toHaveBeenCalled();
    expect(mocks.review).not.toHaveBeenCalled();
    confirm.mockRestore();
  });

  it("reuses Enumeration grading with explicit confirmation", async () => {
    const user = userEvent.setup();
    mocks.detail.mockResolvedValue(ok({ ...detail, pending_answers: [{
      ...detail.pending_answers[0], question_type: "ENUMERATION", text_response: null,
      enumeration_response: ["First item", "Second item"],
    }] }));
    mocks.review.mockResolvedValue(ok(finalized));
    render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    expect(await screen.findByText("First item")).toBeInTheDocument();
    expect(screen.getByText("Second item")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Accept as correct" }));
    expect(mocks.review).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Confirm decision" }));
    await waitFor(() => expect(mocks.review).toHaveBeenCalledTimes(1));
  });

  it("reuses rubric grading and requires the final Teacher confirmation", async () => {
    const user = userEvent.setup();
    mocks.detail.mockResolvedValue(ok(essay));
    mocks.review.mockResolvedValue(ok(finalized));
    render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    await screen.findByText("Score each rubric criterion");
    await user.type(screen.getByRole("spinbutton"), "4");
    await user.type(screen.getByRole("textbox", { name: "Teacher feedback" }), "Final feedback");
    await user.click(screen.getByRole("button", { name: "Review final grade" }));
    expect(mocks.review).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Confirm final grade" }));
    await waitFor(() => expect(mocks.review).toHaveBeenCalledWith(7, 44, 55, {
      rubric_scores: [{ criterion_id: 91, points_awarded: 4 }], feedback: "Final feedback",
    }, expect.any(AbortSignal)));
    expect(mocks.suggest).not.toHaveBeenCalled();
  });

  it("preserves grading edits after a failed request and blocks navigation during dispatch", async () => {
    const user = userEvent.setup();
    let resolve!: (value: unknown) => void;
    mocks.review.mockImplementation(() => new Promise((done) => { resolve = done; }));
    mocks.detail.mockResolvedValue(ok(essay));
    const exit = vi.fn();
    render(<TeacherReviewQueue assessmentId={7} onExit={exit} />);
    await screen.findByText("Score each rubric criterion");
    await user.type(screen.getByRole("spinbutton"), "4");
    await user.click(screen.getByRole("button", { name: "Review final grade" }));
    await user.click(screen.getByRole("button", { name: "Confirm final grade" }));
    expect(screen.getByRole("button", { name: "Next pending submission" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Back to results" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Confirm final grade" }));
    expect(mocks.review).toHaveBeenCalledTimes(1);
    resolve({ ok: false, status: 503, error: null });
    expect(await screen.findByText("Grading status needs confirmation")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Check saved result" }));
    expect(await screen.findByText(/still lists this answer/)).toBeVisible();
    expect(screen.getByRole("spinbutton")).toHaveValue(4);
    expect(exit).not.toHaveBeenCalled();
  });

  it("guards app links, browser refresh, and supported history navigation with unsaved edits", async () => {
    const user = userEvent.setup();
    const navigation = new EventTarget();
    Object.defineProperty(window, "navigation", { value: navigation, configurable: true });
    mocks.detail.mockResolvedValue(ok(essay));
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<><a href="/workspace">Other page</a><TeacherReviewQueue assessmentId={7} onExit={vi.fn()} /></>);
    await screen.findByText("Score each rubric criterion");
    await user.type(screen.getByRole("spinbutton"), "4");
    await user.click(screen.getByRole("link", { name: "Other page" }));
    expect(confirm).toHaveBeenCalled();
    const unload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
    const traversal = new Event("navigate", { cancelable: true });
    Object.defineProperty(traversal, "navigationType", { value: "traverse" });
    navigation.dispatchEvent(traversal);
    expect(traversal.defaultPrevented).toBe(true);
    confirm.mockRestore();
    Reflect.deleteProperty(window, "navigation");
  });

  it("does not discard drafts for clicks that open away from the current tab", async () => {
    const user = userEvent.setup();
    mocks.detail.mockResolvedValue(ok(essay));
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    await screen.findByText("Score each rubric criterion");
    await user.type(screen.getByRole("spinbutton"), "4");
    const key = "skilltrack:teacher-grading:v1:9:7:44:55";
    const link = document.createElement("a");
    link.href = "#another-page";
    document.body.append(link);

    for (const init of [
      { ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { button: 1 },
    ]) {
      const event = new MouseEvent("click", { bubbles: true, cancelable: true, ...init });
      link.dispatchEvent(event);
      expect(sessionStorage.getItem(key)).not.toBeNull();
    }
    link.target = "_blank";
    link.click();
    link.target = "";
    link.download = "grading.txt";
    link.click();

    expect(confirm).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(key)).not.toBeNull();
    link.remove();
    confirm.mockRestore();
  });

  it("handles a stale queue item already fully graded", async () => {
    mocks.detail.mockResolvedValue(ok(finalized));
    render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    expect(await screen.findByText(/This submission no longer requires review/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Accept as correct" })).not.toBeInTheDocument();
    expect(screen.getByText("Loaded pending submissions: 1")).toBeInTheDocument();
  });

  it("does not fetch full details when no authoritative pending submissions exist", async () => {
    mocks.list.mockResolvedValue(ok([row(finalized)]));
    render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    expect(await screen.findByText("No submissions are awaiting Teacher review.")).toBeInTheDocument();
    expect(mocks.detail).not.toHaveBeenCalled();
  });

  it.each([401, 403, 404, 503])("shows safe queue failure for HTTP %s", async (status) => {
    mocks.list.mockResolvedValue({ ok: false, status, error: { detail: "private backend error" } });
    render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    expect(await screen.findByRole("alert")).not.toHaveTextContent("private backend error");
    expect(mocks.detail).not.toHaveBeenCalled();
  });

  it("rejects mismatched assignment identity", async () => {
    mocks.detail.mockResolvedValue(ok({ ...detail, assignment_id: 99 }));
    render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("does not match");
    expect(screen.queryByText("Student wording")).not.toBeInTheDocument();
  });

  it("refreshes after a network failure without exposing raw errors", async () => {
    const user = userEvent.setup();
    mocks.list.mockRejectedValueOnce(new Error("private transport details"));
    render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("could not refresh");
    expect(screen.queryByText("private transport details")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Refresh queue" }));
    expect(await screen.findByText("Student wording")).toBeInTheDocument();
  });

  it("handles an unavailable selected submission without rendering its answers", async () => {
    mocks.detail.mockResolvedValue({ ok: false, status: 404, error: null });
    render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("submission is unavailable");
    expect(screen.queryByText("Student wording")).not.toBeInTheDocument();
  });

  it("clears selected evidence when a later queue read establishes access loss", async () => {
    const user = userEvent.setup();
    mocks.list.mockResolvedValueOnce(ok([row(detail), row(second)])).mockResolvedValueOnce(fail(403));
    render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    await screen.findByText("Student wording");
    await user.click(screen.getByRole("button", { name: "Refresh queue" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Only authorized teachers and administrators");
    expect(screen.queryByText("Student wording")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open pending submissions" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back to results" })).toBeEnabled();
  });

  it("aborts requests when leaving the queue", async () => {
    mocks.list.mockImplementation(() => new Promise(() => {}));
    const { unmount } = render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    expect(screen.getByText("Loading review queue.")).toBeInTheDocument();
    const signal = mocks.list.mock.calls[0][1] as AbortSignal;
    unmount();
    expect(signal.aborted).toBe(true);
  });

  it("recovers the selected Attempt and Essay edits after remount without Navigation API", async () => {
    const user = userEvent.setup();
    Reflect.deleteProperty(window, "navigation");
    const retakeEssay = { ...essay, id: 45, attempt_number: 2 as const, pending_answers: [{ ...essay.pending_answers[0], id: 57 }] };
    mocks.detail.mockImplementation((_assessment: number, id: number) => Promise.resolve(ok(id === 45 ? retakeEssay : essay)));
    const { unmount } = render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    await screen.findByText("Score each rubric criterion");
    await user.click(screen.getByRole("button", { name: "Next pending submission" }));
    await screen.findByRole("heading", { name: /Attempt 2/ });
    await user.type(screen.getByRole("spinbutton"), "4");
    await user.type(screen.getByRole("textbox", { name: "Teacher feedback" }), "Teacher draft feedback");
    unmount();
    render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    await screen.findByRole("heading", { name: /Attempt 2/ });
    expect(screen.getByRole("spinbutton")).toHaveValue(4);
    expect(screen.getByRole("textbox", { name: "Teacher feedback" })).toHaveValue("Teacher draft feedback");
    expect(screen.getByText(/Unsaved grading edits restored/)).toBeInTheDocument();
    expect(mocks.detail).toHaveBeenLastCalledWith(7, 45, expect.any(AbortSignal));
    expect(mocks.review).not.toHaveBeenCalled();
    expect(mocks.suggest).not.toHaveBeenCalled();
  });

  it("explicit discard clears the exact submission draft and prompts only once", async () => {
    const user = userEvent.setup();
    mocks.detail.mockResolvedValue(ok(essay));
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const exit = vi.fn();
    const { unmount } = render(<TeacherReviewQueue assessmentId={7} onExit={exit} />);
    await screen.findByText("Score each rubric criterion");
    await user.type(screen.getByRole("spinbutton"), "4");
    await user.click(screen.getByRole("button", { name: "Back to results" }));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem("skilltrack:teacher-grading:v1:9:7:44:55")).toBeNull();
    expect(exit).toHaveBeenCalledTimes(1);
    unmount();
    render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    await screen.findByText("Score each rubric criterion");
    expect(screen.getByRole("spinbutton")).toHaveValue(null);
    confirm.mockRestore();
  });

  it("keeps failed grading drafts and clears them only after server confirmation", async () => {
    const user = userEvent.setup();
    const key = "skilltrack:teacher-grading:v1:9:7:44:55";
    mocks.detail.mockResolvedValue(ok(essay));
    mocks.review.mockResolvedValueOnce({ ok: false, status: 503, error: null }).mockResolvedValueOnce(ok(finalized));
    const { unmount } = render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    await screen.findByText("Score each rubric criterion");
    await user.type(screen.getByRole("spinbutton"), "4");
    await user.click(screen.getByRole("button", { name: "Review final grade" }));
    await user.click(screen.getByRole("button", { name: "Confirm final grade" }));
    await screen.findByText("Grading status needs confirmation");
    expect(sessionStorage.getItem(key)).not.toBeNull();
    unmount();
    render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    await screen.findByText(/Unsaved grading edits restored/);
    expect(screen.getByRole("spinbutton")).toHaveValue(4);
    await user.click(screen.getByRole("button", { name: "Review final grade" }));
    await user.click(screen.getByRole("button", { name: "Confirm final grade" }));
    await screen.findByText(/Grading completed/);
    expect(sessionStorage.getItem(key)).toBeNull();
  });

  it("never restores stored edits for an already-finalized answer", async () => {
    writeGradingDraft({ teacherId: 9, assessmentId: 7, submissionId: 44 }, 55, { scores: { 91: "4" }, feedback: "Stale" });
    mocks.detail.mockResolvedValue(ok(finalized));
    render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    await screen.findByText(/This submission no longer requires review/);
    expect(sessionStorage.getItem("skilltrack:teacher-grading:v1:9:7:44:55")).toBeNull();
    expect(screen.queryByText(/Unsaved grading edits restored/)).not.toBeInTheDocument();
    expect(mocks.review).not.toHaveBeenCalled();
  });

  it("does not restore another Teacher's draft or selected submission", async () => {
    const scope = { teacherId: 10, assessmentId: 7, submissionId: 45 };
    writeGradingDraft(scope, 55, { scores: { 91: "4" }, feedback: "Other Teacher" });
    rememberGradingSubmission(scope);
    mocks.detail.mockResolvedValue(ok(essay));
    render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    await screen.findByText("Score each rubric criterion");
    expect(mocks.detail).toHaveBeenCalledWith(7, 44, expect.any(AbortSignal));
    expect(screen.getByRole("textbox", { name: "Teacher feedback" })).toHaveValue("");
    expect(screen.queryByText(/Unsaved grading edits restored/)).not.toBeInTheDocument();
  });

  it("provides single-item messaging and Refresh without self-navigation", async () => {
    mocks.list.mockResolvedValue(ok([row(detail)]));
    render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    await screen.findByText("Student wording");
    expect(screen.getByText(/only submission awaiting review/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next pending submission" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Refresh queue" })).toBeEnabled();
    expect(mocks.detail).toHaveBeenCalledTimes(1);
  });

  it("uses singular wording for one pending submission", async () => {
    mocks.list.mockResolvedValue(ok([row(detail)]));
    render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    await screen.findByText("Student wording");
    const countStatus = screen.getAllByRole("status")[0];
    expect(countStatus).toHaveTextContent("1 submission awaiting review");
    expect(countStatus).not.toHaveTextContent("1 submissions awaiting review");
  });

  it("shows queue completion after the only submission is finalized", async () => {
    const user = userEvent.setup();
    mocks.list.mockResolvedValue(ok([row(detail)]));
    mocks.review.mockResolvedValue(ok(finalized));
    render(<TeacherReviewQueue assessmentId={7} onExit={vi.fn()} />);
    await screen.findByText("Student wording");
    mocks.list.mockResolvedValue(ok([row(finalized)]));
    await user.click(screen.getByRole("button", { name: "Accept as correct" }));
    await user.click(screen.getByRole("button", { name: "Confirm decision" }));
    expect(await screen.findByText(/No other submissions are awaiting review/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next pending submission" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Refresh queue" })).toBeEnabled();
  });
});
