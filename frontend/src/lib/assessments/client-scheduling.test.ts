import { afterEach, describe, expect, it, vi } from "vitest";

import {
  assignStudentToAssessment,
  finalizeExpiredStudentAssessment,
  grantAssessmentRetake,
  loadAssignedAssessmentDetail,
  loadAssignedAssessments,
  loadStudentAssessmentTiming,
  startStudentAssessment,
  submitAssignedAssessment,
} from "@/lib/assessments/client";

const teacherAssignment = {
  id: 4,
  student_id: 12,
  student_username: "learner",
  student_first_name: "Learn",
  student_last_name: "Er",
  available_from: null,
  due_at: null,
  assigned_at: "2026-09-21T00:00:00Z",
  is_submitted: false,
  has_submission_history: false,
  current_attempt_number: 1,
  current_attempt_status: "READY",
  can_grant_retake: false,
};

afterEach(() => vi.unstubAllGlobals());

describe("assessment scheduling client contracts", () => {
  it("keeps unscheduled creation backward-compatible", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json(teacherAssignment));
    vi.stubGlobal("fetch", fetchMock);
    const signal = new AbortController().signal;

    await expect(
      assignStudentToAssessment(8, { student_id: 12 }, signal),
    ).resolves.toEqual({
      ok: true,
      status: 200,
      data: teacherAssignment,
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/assessments/8/assignments",
      expect.objectContaining({
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        signal,
        body: JSON.stringify({ student_id: 12 }),
      }),
    );
  });

  it("loads a strict authoritative timing snapshot and starts with no client timing values", async () => {
    const timing = {
      status: "ACTIVE",
      availability_code: null,
      available_from: null,
      due_at: "2026-10-01T09:00:00Z",
      started_at: "2026-10-01T08:00:00Z",
      expires_at: "2026-10-01T08:20:00Z",
      effective_cutoff: "2026-10-01T08:20:00Z",
      server_now: "2026-10-01T08:00:00Z",
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json(timing))
      .mockResolvedValueOnce(Response.json(timing));
    vi.stubGlobal("fetch", fetchMock);
    const signal = new AbortController().signal;

    await expect(loadStudentAssessmentTiming(4, signal)).resolves.toEqual({ ok: true, status: 200, data: timing });
    await expect(startStudentAssessment(4, signal)).resolves.toEqual({ ok: true, status: 200, data: timing });
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/assessments/assigned/4/start",
      expect.objectContaining({
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        signal,
        body: "{}",
      }),
    );
  });

  it("finalizes expiry with no client answers and strict timeout errors", async () => {
    const receipt = {
      assignment_id: 4,
      submitted_at: "2026-10-01T08:20:00Z",
      result_available: false,
      grading_pending: false,
    };
    const early = {
      code: "assignment.not_expired",
      detail: "This timed assessment has not expired yet.",
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json(receipt))
      .mockResolvedValueOnce(Response.json(early, { status: 409 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      finalizeExpiredStudentAssessment(4, new AbortController().signal),
    ).resolves.toMatchObject({ ok: true, data: receipt });
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/assessments/assigned/4/finalize-expired",
      expect.objectContaining({ method: "POST", body: "{}" }),
    );
    await expect(
      finalizeExpiredStudentAssessment(4, new AbortController().signal),
    ).resolves.toEqual({ ok: false, status: 409, error: early });
  });

  it.each([
    [400, { code: "assignment.not_timed", detail: "This assessment does not require a timed start." }],
    [403, { code: "assignment.not_started", detail: "Start this assessment before answering." }],
  ] as const)("preserves only the exact timeout finalization error for HTTP %s", async (status, error) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(error, { status })));

    await expect(
      finalizeExpiredStudentAssessment(4, new AbortController().signal),
    ).resolves.toEqual({ ok: false, status, error });
  });

  it("rejects malformed timeout finalization errors without forwarding their detail", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json(
          { code: "assignment.not_expired", detail: "Private upstream detail." },
          { status: 409 },
        ),
      ),
    );

    await expect(
      finalizeExpiredStudentAssessment(4, new AbortController().signal),
    ).resolves.toEqual({ ok: false, status: 409, error: null });
  });

  it("turns malformed timing success payloads into a safe client failure", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ status: "ACTIVE" })));
    await expect(loadStudentAssessmentTiming(4, new AbortController().signal)).resolves.toEqual({ ok: false, status: 502, error: null });
  });

  it("serializes optional scheduling values without changing other fields", async () => {
    const scheduled = {
      available_from: "2026-09-26T09:00:00+08:00",
      due_at: null,
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValue(Response.json({ ...teacherAssignment, ...scheduled }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      assignStudentToAssessment(
        8,
        { student_id: 12, ...scheduled },
        new AbortController().signal,
      ),
    ).resolves.toMatchObject({ ok: true, data: scheduled });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toEqual({
      student_id: 12,
      ...scheduled,
    });
  });

  it("rejects malformed scheduling metadata in assignment lists", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json([
          {
            id: 4,
            assessment_id: 8,
            assessment_title: "Quiz",
            assessment_status: "PUBLISHED",
            available_from: "2026-02-30T09:00:00Z",
            due_at: null,
            assigned_at: "2026-09-21T00:00:00Z",
            is_submitted: false,
          },
        ]),
      ),
    );

    await expect(
      loadAssignedAssessments(new AbortController().signal),
    ).resolves.toEqual({
      ok: false,
      status: 502,
      fieldErrors: {},
      nonFieldError: null,
    });
  });

  it.each([
    ["assignment.not_open", "This assessment is not available yet."],
    [
      "assignment.deadline_passed",
      "The deadline for this assessment has passed.",
    ],
  ])("preserves known detail scheduling error %s", async (code, detail) => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json({ code, detail }, { status: 403 })),
    );

    await expect(
      loadAssignedAssessmentDetail(4, new AbortController().signal),
    ).resolves.toEqual({
      ok: false,
      status: 403,
      error: { code, detail },
    });
  });

  it("keeps unrelated detail and submission 403 responses generic", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json(
          { code: "permission.denied", detail: "private policy" },
          { status: 403 },
        ),
      )
      .mockResolvedValueOnce(
        Response.json(
          { code: "permission.denied", detail: "private policy" },
          { status: 403 },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      loadAssignedAssessmentDetail(4, new AbortController().signal),
    ).resolves.toEqual({ ok: false, status: 403, error: null });
    await expect(
      submitAssignedAssessment(4, [], new AbortController().signal),
    ).resolves.toEqual({ ok: false, status: 403, error: null });
  });

  it("preserves existing safe failure statuses and duplicate conflict", async () => {
    const duplicate = {
      code: "submission.already_submitted",
      detail: "This assessment has already been submitted.",
    };
    const fetchMock = vi.fn();
    for (const status of [401, 404, 503]) {
      fetchMock.mockResolvedValueOnce(
        Response.json({ detail: "Safe message." }, { status }),
      );
    }
    fetchMock.mockResolvedValueOnce(Response.json(duplicate, { status: 409 }));
    vi.stubGlobal("fetch", fetchMock);

    for (const status of [401, 404, 503]) {
      await expect(
        submitAssignedAssessment(4, [], new AbortController().signal),
      ).resolves.toEqual({ ok: false, status, error: null });
    }
    await expect(
      submitAssignedAssessment(4, [], new AbortController().signal),
    ).resolves.toEqual({
      ok: false,
      status: 409,
      error: duplicate,
    });
  });
});

describe("retake grant client contract", () => {
  it("posts an exact empty body and parses Attempt 2", async () => {
    const granted = {
      id: 9,
      assignment_id: 4,
      attempt_number: 2,
      status: "READY",
      granted_at: "2026-10-03T08:00:00Z",
    };
    const fetchMock = vi.fn().mockResolvedValue(Response.json(granted));
    vi.stubGlobal("fetch", fetchMock);
    const signal = new AbortController().signal;

    await expect(grantAssessmentRetake(8, 4, signal)).resolves.toEqual({
      ok: true,
      status: 200,
      data: granted,
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/assessments/8/assignments/4/grant-retake",
      expect.objectContaining({
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        signal,
        body: "{}",
      }),
    );
  });

  it("rejects malformed success and preserves a bounded conflict", async () => {
    const conflict = {
      code: "assignment.retake_invalid_transition",
      detail:
        "A retake can be granted only for a published assessment after the current attempt is completed or expired.",
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ attempt_number: 2 }))
      .mockResolvedValueOnce(Response.json(conflict, { status: 409 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      grantAssessmentRetake(8, 4, new AbortController().signal),
    ).resolves.toEqual({ ok: false, status: 502, error: null });
    await expect(
      grantAssessmentRetake(8, 4, new AbortController().signal),
    ).resolves.toEqual({ ok: false, status: 409, error: conflict });
  });
});
