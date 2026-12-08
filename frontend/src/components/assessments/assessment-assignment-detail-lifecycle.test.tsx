import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadTeacherClassRoster: vi.fn(),
  loadAssignableAssessments: vi.fn(),
  loadTeacherAssignments: vi.fn(),
  assignStudentToAssessment: vi.fn(),
  grantAssessmentRetake: vi.fn(),
  loadTeacherMyClasses: vi.fn(),
}));

vi.mock("@/lib/academics/client", () => ({
  loadTeacherMyClasses: (...args: unknown[]) => mocks.loadTeacherMyClasses(...args),
  loadTeacherClassRoster: (...args: unknown[]) => mocks.loadTeacherClassRoster(...args),
}));
vi.mock("@/lib/assessments/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/assessments/client")>();
  return {
    ...actual,
    loadAssignableAssessments: (...args: unknown[]) =>
      mocks.loadAssignableAssessments(...args),
    loadTeacherAssignments: (...args: unknown[]) =>
      mocks.loadTeacherAssignments(...args),
    assignStudentToAssessment: (...args: unknown[]) =>
      mocks.assignStudentToAssessment(...args),
    grantAssessmentRetake: (...args: unknown[]) =>
      mocks.grantAssessmentRetake(...args),
  };
});

import { AssessmentAssignmentDetailPage } from "@/components/assessments/assessment-assignment-detail-page";

const assignment = {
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

const teacherClass = { id: 12, section: { name: "Rizal" }, subject: { name: "Science" },
  grade_level: { name: "Grade 7" }, teacher_assignment: { status: "CURRENT" }, roster_available: true };

function roster(results: { id: number; username: string; first_name: string; last_name: string }[]) {
  return { ok: true, status: 200, data: { page: 1, page_size: 25, total: results.length, teaching_class: teacherClass, results } };
}

async function openStudentPicker() {
  fireEvent.click(await screen.findByRole("button", { name: "Assign Students" }));
  fireEvent.click(screen.getByRole("button", { name: "By student" }));
  const option = await screen.findByRole("option", { name: /Rizal/ });
  fireEvent.change(screen.getByLabelText("Teaching class"), { target: { value: (option as HTMLOptionElement).value } });
  return screen.findByLabelText("Student");
}

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset());
  mocks.loadTeacherMyClasses.mockResolvedValue({ ok: true, status: 200, data: { as_of: "2026-10-13", page: 1, page_size: 50, total: 1, results: [teacherClass] } });
  mocks.loadTeacherAssignments.mockResolvedValue({
    ok: true,
    status: 200,
    data: [assignment],
  });
  mocks.loadTeacherClassRoster.mockResolvedValue(roster([]));
  mocks.assignStudentToAssessment.mockResolvedValue({
    ok: true,
    status: 201,
    data: assignment,
  });
  mocks.grantAssessmentRetake.mockResolvedValue({
    ok: true,
    status: 200,
    data: {
      id: 41,
      assignment_id: assignment.id,
      attempt_number: 2,
      status: "READY",
      granted_at: "2026-10-03T08:00:00Z",
    },
  });
});

describe("AssessmentAssignmentDetailPage lifecycle controls", () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([true, false])("sends the real individual assignment request with a schedule: %s", async (scheduled) => {
    const actual = await vi.importActual<typeof import("@/lib/assessments/client")>("@/lib/assessments/client");
    mocks.assignStudentToAssessment.mockImplementationOnce(actual.assignStudentToAssessment);
    mocks.loadAssignableAssessments.mockResolvedValue({ ok: true, status: 200, data: [
      { id: 7, title: "Scheduled quiz", subject: "Science", assigned_student_count: 0 },
    ] });
    mocks.loadTeacherAssignments.mockResolvedValue({ ok: true, status: 200, data: [] });
    mocks.loadTeacherClassRoster.mockResolvedValue(roster([{ id: 31, username: "student-one", first_name: "Student", last_name: "One" }]));
    const opens = new Date(2026, 10, 15, 9).toISOString();
    const deadline = new Date(2026, 10, 16, 9).toISOString();
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ ...assignment,
      available_from: scheduled ? opens : null, due_at: scheduled ? deadline : null,
    }, { status: 201 }));
    const user = userEvent.setup();
    render(<AssessmentAssignmentDetailPage assessmentId="7" />);
    await user.selectOptions(await openStudentPicker(), "31");
    if (scheduled) {
      fireEvent.change(screen.getByLabelText("Opens at (optional)"), { target: { value: "2026-11-15T09:00" } });
      fireEvent.change(screen.getByLabelText("Deadline (optional)"), { target: { value: "2026-11-16T09:00" } });
    }
    await user.click(screen.getByRole("button", { name: "Assign student" }));
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe("/api/assessments/7/assignments");
    expect(options?.method).toBe("POST");
    expect(JSON.parse(options?.body as string)).toEqual({ student_id: 31,
      ...(scheduled ? { available_from: opens, due_at: deadline } : {}),
    });
    // Run with TZ=Asia/Manila to verify the production QA timezone explicitly.
    if (process.env.TZ === "Asia/Manila") expect(new Date(2026, 10, 15, 9).getTimezoneOffset()).toBe(-480);
    if (scheduled && new Date(2026, 10, 15, 9).getTimezoneOffset() === -480) {
      expect(opens).toBe("2026-11-15T01:00:00.000Z");
      expect(deadline).toBe("2026-11-16T01:00:00.000Z");
    }
  });
  it("keeps Unassign available for a published assessment", async () => {
    mocks.loadAssignableAssessments.mockResolvedValue({
      ok: true,
      status: 200,
      data: [
        {
          id: 7,
          title: "Published quiz",
          subject: "Science",
          assigned_student_count: 1,
        },
      ],
    });

    render(<AssessmentAssignmentDetailPage assessmentId="7" />);

    expect(
      await screen.findByRole("button", { name: "Unassign Student One" }),
    ).toBeEnabled();
    expect(
      screen.getByRole("link", { name: "Back to assessments" }),
    ).toHaveAttribute("href", "/workspace/assessments");
  });

  it("preserves closed assignments without exposing Unassign", async () => {
    mocks.loadAssignableAssessments.mockResolvedValue({
      ok: true,
      status: 200,
      data: [],
    });

    render(<AssessmentAssignmentDetailPage assessmentId="7" />);

    expect(await screen.findByText("Student One")).toBeInTheDocument();
    expect(
      screen.getByText(/assignment management is read-only for this assessment/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /unassign/i })).not.toBeInTheDocument();
    expect(
      screen.getByText(/^Read-only$/),
    ).toBeInTheDocument();
  });

  it("preserves student and schedule values after a failed assignment", async () => {
    const user = userEvent.setup();
    mocks.loadAssignableAssessments.mockResolvedValue({
      ok: true,
      status: 200,
      data: [
        {
          id: 7,
          title: "Published quiz",
          subject: "Science",
          assigned_student_count: 1,
        },
      ],
    });
    mocks.loadTeacherClassRoster.mockResolvedValue(roster([{ id: 32, username: "student-two", first_name: "Student", last_name: "Two" }]));
    mocks.assignStudentToAssessment.mockResolvedValueOnce({
      ok: false,
      status: 503,
      error: null,
    });

    render(<AssessmentAssignmentDetailPage assessmentId="7" />);

    const studentSelect = await openStudentPicker();
    const opensAt = screen.getByLabelText("Opens at (optional)");
    const deadline = screen.getByLabelText("Deadline (optional)");
    await user.selectOptions(studentSelect, "32");
    fireEvent.change(opensAt, { target: { value: "2026-10-02T09:15" } });
    fireEvent.change(deadline, { target: { value: "2026-10-03T16:30" } });
    await user.click(screen.getByRole("button", { name: "Assign student" }));

    expect(
      await screen.findByText(
        "The server outcome could not be confirmed.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Assign student" })).toBeDisabled();
    expect(studentSelect).toHaveValue("32");
    expect(opensAt).toHaveValue("2026-10-02T09:15");
    expect(deadline).toHaveValue("2026-10-03T16:30");
  });

  it.each([true, false])("preserves the individual schedule and requires a new explicit choice after a duplicate (scheduled: %s)", async (scheduled) => {
    const actual = await vi.importActual<typeof import("@/lib/assessments/client")>("@/lib/assessments/client");
    mocks.assignStudentToAssessment.mockImplementation(actual.assignStudentToAssessment);
    mocks.loadAssignableAssessments.mockResolvedValue({ ok: true, status: 200, data: [{ id: 7, title: "Quiz", subject: "Science", assigned_student_count: 1 }] });
    mocks.loadTeacherClassRoster.mockResolvedValue(roster([
      { id: 32, username: "duplicate", first_name: "Duplicate", last_name: "Learner" },
      { id: 33, username: "replacement", first_name: "Replacement", last_name: "Learner" },
    ]));
    const duplicate = { ...assignment, id: 22, student_id: 32 };
    const schedule = scheduled ? { available_from: new Date(2027, 0, 10, 9).toISOString(), due_at: new Date(2027, 0, 11, 16).toISOString(), allow_late_submissions: true } : {};
    const saved = { ...assignment, id: 23, student_id: 33, ...schedule };
    mocks.loadTeacherAssignments.mockResolvedValueOnce({ ok: true, status: 200, data: [assignment] })
      .mockResolvedValueOnce({ ok: true, status: 200, data: [assignment, duplicate] })
      .mockResolvedValueOnce({ ok: true, status: 200, data: [assignment, duplicate, saved] });
    const request = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json({ code: "assignment.already_exists", detail: "This student is already assigned to this assessment." }, { status: 409 }))
      .mockResolvedValueOnce(Response.json(saved, { status: 201 }));
    render(<AssessmentAssignmentDetailPage assessmentId="7" />);
    fireEvent.change(await openStudentPicker(), { target: { value: "32" } });
    if (scheduled) {
      fireEvent.change(screen.getByLabelText("Opens at (optional)"), { target: { value: "2027-01-10T09:00" } });
      fireEvent.change(screen.getByLabelText("Deadline (optional)"), { target: { value: "2027-01-11T16:00" } });
      fireEvent.click(screen.getByRole("checkbox", { name: "Allow Late Submissions" }));
    }
    fireEvent.click(screen.getByRole("button", { name: "Assign student" }));
    await screen.findByText("1 selectable on this roster page · 1 already assigned");
    expect(await screen.findByLabelText("Student")).toHaveValue("");
    expect(screen.queryByRole("option", { name: /Duplicate Learner/ })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Opens at (optional)")).toHaveValue(scheduled ? "2027-01-10T09:00" : "");
    expect(screen.getByLabelText("Deadline (optional)")).toHaveValue(scheduled ? "2027-01-11T16:00" : "");
    expect(request).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByLabelText("Student"), { target: { value: "33" } });
    fireEvent.click(screen.getByRole("button", { name: "Assign student" }));
    expect(await screen.findByText("Student assigned.")).toBeInTheDocument();
    expect(request.mock.calls.map(([, options]) => JSON.parse(String(options?.body)))).toEqual([
      { student_id: 32, ...schedule }, { student_id: 33, ...schedule },
    ]);
  });

  it("holds an unrelated 201 receipt and reconciles by reading only", async () => {
    mocks.loadAssignableAssessments.mockResolvedValue({ ok: true, status: 200, data: [
      { id: 7, title: "Published quiz", subject: "Science", assigned_student_count: 1 },
    ] });
    mocks.loadTeacherClassRoster.mockResolvedValue(roster([{ id: 32, username: "student-two", first_name: "Student", last_name: "Two" }]));
    mocks.assignStudentToAssessment.mockResolvedValueOnce({ ok: true, status: 201, data: { ...assignment, id: 40 } });
    render(<AssessmentAssignmentDetailPage assessmentId="7" />);
    fireEvent.change(await openStudentPicker(), { target: { value: "32" } });
    fireEvent.click(screen.getByRole("button", { name: "Assign student" }));
    expect(await screen.findByText("The server outcome could not be confirmed.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Assign student" })).toBeDisabled();
    expect(screen.queryByText("Student assigned.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Check saved assignments" }));
    expect(await screen.findByText("Saved records refreshed. Review them before attempting another change.")).toBeInTheDocument();
    expect(mocks.loadTeacherAssignments).toHaveBeenCalledTimes(2);
    expect(mocks.assignStudentToAssessment).toHaveBeenCalledTimes(1);
  });

  it("rejects an older assignment read after an assessment A to B to A transition", async () => {
    let old!: (result: unknown) => void;
    mocks.loadTeacherAssignments.mockImplementationOnce(() => new Promise((resolve) => { old = resolve; }))
      .mockResolvedValueOnce({ ok: true, status: 200, data: [{ ...assignment, student_first_name: "Middle" }] })
      .mockResolvedValueOnce({ ok: true, status: 200, data: [{ ...assignment, student_first_name: "Current" }] });
    mocks.loadAssignableAssessments.mockResolvedValue({ ok: true, status: 200, data: [] });
    const view = render(<AssessmentAssignmentDetailPage assessmentId="7" />);
    const signal = mocks.loadTeacherAssignments.mock.calls[0][1] as AbortSignal;
    view.rerender(<AssessmentAssignmentDetailPage assessmentId="8" />);
    expect(await screen.findByText("Middle One")).toBeInTheDocument();
    view.rerender(<AssessmentAssignmentDetailPage assessmentId="7" />);
    expect(await screen.findByText("Current One")).toBeInTheDocument();
    await act(async () => old({ ok: true, status: 200, data: [{ ...assignment, student_first_name: "Stale" }] }));
    expect(signal.aborted).toBe(true);
    expect(screen.queryByText("Stale One")).not.toBeInTheDocument();
  });

  it("resets student and schedule values only after confirmed success", async () => {
    const user = userEvent.setup();
    mocks.loadAssignableAssessments.mockResolvedValue({
      ok: true,
      status: 200,
      data: [
        {
          id: 7,
          title: "Published quiz",
          subject: "Science",
          assigned_student_count: 1,
        },
      ],
    });
    mocks.loadTeacherClassRoster.mockResolvedValue(roster([{ id: 32, username: "student-two", first_name: "Student", last_name: "Two" }]));

    const saved = { ...assignment, id: 22, student_id: 32, student_last_name: "Two", student_username: "student-two",
      available_from: new Date(2026, 9, 2, 9, 15).toISOString(), due_at: new Date(2026, 9, 3, 16, 30).toISOString() };
    mocks.assignStudentToAssessment.mockResolvedValueOnce({ ok: true, status: 201, data: saved });
    mocks.loadTeacherAssignments.mockResolvedValueOnce({ ok: true, status: 200, data: [assignment] })
      .mockResolvedValue({ ok: true, status: 200, data: [assignment, saved] });
    render(<AssessmentAssignmentDetailPage assessmentId="7" />);

    await user.selectOptions(await openStudentPicker(), "32");
    fireEvent.change(screen.getByLabelText("Opens at (optional)"), {
      target: { value: "2026-10-02T09:15" },
    });
    fireEvent.change(screen.getByLabelText("Deadline (optional)"), {
      target: { value: "2026-10-03T16:30" },
    });
    await user.click(screen.getByRole("button", { name: "Assign student" }));

    expect(await screen.findByText("Student assigned.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("Student Two")).toBeInTheDocument();
    expect(mocks.assignStudentToAssessment).toHaveBeenCalledWith(
      7,
      {
        student_id: 32,
        available_from: new Date(2026, 9, 2, 9, 15).toISOString(),
        due_at: new Date(2026, 9, 3, 16, 30).toISOString(),
      },
      expect.any(AbortSignal),
    );
  });

  it("confirms one retake, prevents duplicate dispatch, and reloads authoritatively", async () => {
    const user = userEvent.setup();
    const eligible = {
      ...assignment,
      is_submitted: true,
      has_submission_history: true,
      current_attempt_status: "COMPLETED",
      can_grant_retake: true,
    };
    const granted = {
      ...eligible,
      is_submitted: false,
      current_attempt_number: 2,
      current_attempt_status: "READY",
      can_grant_retake: false,
    };
    mocks.loadTeacherAssignments
      .mockResolvedValueOnce({ ok: true, status: 200, data: [eligible] })
      .mockResolvedValueOnce({ ok: true, status: 200, data: [granted] });
    mocks.loadAssignableAssessments.mockResolvedValue({
      ok: true,
      status: 200,
      data: [
        {
          id: 7,
          title: "Published quiz",
          subject: "Science",
          assigned_student_count: 1,
        },
      ],
    });

    render(<AssessmentAssignmentDetailPage assessmentId="7" />);

    await user.click(
      await screen.findByRole("button", {
        name: "Grant retake to Student One",
      }),
    );
    const confirm = screen.getByRole("button", { name: "Confirm retake" });
    await user.dblClick(confirm);

    expect(mocks.grantAssessmentRetake).toHaveBeenCalledTimes(1);
    expect(mocks.grantAssessmentRetake).toHaveBeenCalledWith(
      7,
      assignment.id,
      expect.any(AbortSignal),
    );
    expect(await screen.findByText("Retake granted.")).toBeInTheDocument();
    expect(mocks.loadTeacherAssignments).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Retake ready")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /grant retake/i })).not.toBeInTheDocument();
  });
});
