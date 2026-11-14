import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadStudentPicker: vi.fn(),
  loadAssignableAssessments: vi.fn(),
  loadTeacherAssignments: vi.fn(),
  assignStudentToAssessment: vi.fn(),
  grantAssessmentRetake: vi.fn(),
  loadTeacherMyClasses: vi.fn(),
}));

vi.mock("@/lib/accounts/client", () => ({
  loadStudentPicker: (...args: unknown[]) => mocks.loadStudentPicker(...args),
}));
vi.mock("@/lib/academics/client", () => ({ loadTeacherMyClasses: (...args: unknown[]) => mocks.loadTeacherMyClasses(...args) }));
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

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset());
  mocks.loadTeacherMyClasses.mockResolvedValue({ ok: true, status: 200, data: { as_of: "2026-10-13", page: 1, page_size: 50, total: 0, results: [] } });
  mocks.loadTeacherAssignments.mockResolvedValue({
    ok: true,
    status: 200,
    data: [assignment],
  });
  mocks.loadStudentPicker.mockResolvedValue({ ok: true, status: 200, data: [] });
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
    mocks.loadStudentPicker.mockResolvedValue({ ok: true, status: 200, data: [
      { id: 31, username: "student-one", first_name: "Student", last_name: "One" },
    ] });
    const opens = new Date(2026, 10, 15, 9).toISOString();
    const deadline = new Date(2026, 10, 16, 9).toISOString();
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ ...assignment,
      available_from: scheduled ? opens : null, due_at: scheduled ? deadline : null,
    }, { status: 201 }));
    const user = userEvent.setup();
    render(<AssessmentAssignmentDetailPage assessmentId="7" />);
    await user.selectOptions(await screen.findByLabelText("Student"), "31");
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
      screen.getByText(/preserved while assignment management is read-only/i),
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
    mocks.loadStudentPicker.mockResolvedValue({
      ok: true,
      status: 200,
      data: [
        {
          id: 32,
          username: "student-two",
          first_name: "Student",
          last_name: "Two",
        },
      ],
    });
    mocks.assignStudentToAssessment.mockResolvedValueOnce({
      ok: false,
      status: 503,
      error: null,
    });

    render(<AssessmentAssignmentDetailPage assessmentId="7" />);

    const studentSelect = await screen.findByLabelText("Student");
    const opensAt = screen.getByLabelText("Opens at (optional)");
    const deadline = screen.getByLabelText("Deadline (optional)");
    await user.selectOptions(studentSelect, "32");
    fireEvent.change(opensAt, { target: { value: "2026-10-02T09:15" } });
    fireEvent.change(deadline, { target: { value: "2026-10-03T16:30" } });
    await user.click(screen.getByRole("button", { name: "Assign student" }));

    expect(
      await screen.findByText(
        "SkillTrack is temporarily unavailable. Please try again.",
      ),
    ).toBeInTheDocument();
    expect(studentSelect).toHaveValue("32");
    expect(opensAt).toHaveValue("2026-10-02T09:15");
    expect(deadline).toHaveValue("2026-10-03T16:30");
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
    mocks.loadStudentPicker.mockResolvedValue({
      ok: true,
      status: 200,
      data: [
        {
          id: 32,
          username: "student-two",
          first_name: "Student",
          last_name: "Two",
        },
      ],
    });

    render(<AssessmentAssignmentDetailPage assessmentId="7" />);

    await user.selectOptions(await screen.findByLabelText("Student"), "32");
    fireEvent.change(screen.getByLabelText("Opens at (optional)"), {
      target: { value: "2026-10-02T09:15" },
    });
    fireEvent.change(screen.getByLabelText("Deadline (optional)"), {
      target: { value: "2026-10-03T16:30" },
    });
    await user.click(screen.getByRole("button", { name: "Assign student" }));

    expect(await screen.findByText("Student assigned.")).toBeInTheDocument();
    expect(screen.getByLabelText("Student")).toHaveValue("");
    expect(screen.getByLabelText("Opens at (optional)")).toHaveValue("");
    expect(screen.getByLabelText("Deadline (optional)")).toHaveValue("");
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
