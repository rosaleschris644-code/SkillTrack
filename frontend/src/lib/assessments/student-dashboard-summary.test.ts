import { afterEach, describe, expect, it, vi } from "vitest";

import { loadStudentDashboardSummary } from "@/lib/assessments/client";
import { parseStudentDashboardSummary } from "@/lib/assessments/types";
import {
  boundedStudentDashboardSummary,
  emptyStudentDashboardSummary,
  validStudentDashboardSummary,
} from "@/lib/assessments/student-dashboard-summary.test-fixtures";

const unsafe = Number.MAX_SAFE_INTEGER + 1;
const invalidNumbers = [-1, 1.5, "1", true, null, NaN, Infinity, unsafe];

describe("Student dashboard summary parser", () => {
  it("accepts the complete and empty exact backend contracts", () => {
    for (const data of [validStudentDashboardSummary(), emptyStudentDashboardSummary()]) {
      expect(parseStudentDashboardSummary(data)).toEqual(data);
    }
  });

  it("accepts all documented array and sample maximums without imposing sorting", () => {
    const data = boundedStudentDashboardSummary();
    expect(parseStudentDashboardSummary(data)).toEqual(data);
  });

  it("accepts one observation with an empty trend and no tagged skills", () => {
    const data = validStudentDashboardSummary();
    data.results_sampled = 1;
    data.recent_results = data.recent_results.slice(0, 1);
    data.performance_trend = [];
    data.skill_progress = [];
    expect(parseStudentDashboardSummary(data)).toEqual(data);
  });

  it("allows submitted-but-withheld work and expired retake reconciliation without inferring release", () => {
    const data = validStudentDashboardSummary();
    data.results_sampled = 0;
    data.recent_results = [];
    data.performance_trend = [];
    data.skill_progress = [];
    data.assignments_total = data.submitted_total = 1;
    data.not_submitted_total = 0;
    data.upcoming_assessments = [];
    data.next_assessment = {
      ...data.next_assessment!, action: "FINALIZE_EXPIRED", attempt_number: 2,
      duration_minutes: 10, due_at: "2026-10-01T08:00:00Z",
      effective_cutoff: "2026-10-01T08:00:00Z",
    };
    expect(parseStudentDashboardSummary(data)).toEqual(data);
  });

  it.each(["START", "CONTINUE", "FINALIZE_EXPIRED"])("accepts next action %s", (action) => {
    const data = validStudentDashboardSummary();
    expect(parseStudentDashboardSummary({
      ...data, next_assessment: { ...data.next_assessment, action },
    })).not.toBeNull();
  });

  it("accepts nullable schedules, null next, and duration bounds", () => {
    const data = validStudentDashboardSummary();
    data.next_assessment = null;
    data.upcoming_assessments[0] = {
      ...data.upcoming_assessments[0], available_from: null,
      due_at: null, effective_cutoff: null, duration_minutes: null,
    };
    expect(parseStudentDashboardSummary(data)).toEqual(data);
    for (const duration of [1, 600]) {
      data.upcoming_assessments[0].duration_minutes = duration;
      expect(parseStudentDashboardSummary(data)).not.toBeNull();
    }
  });

  it.each([null, undefined, [], true, 42, "summary"])("rejects a non-object root: %s", (value) => {
    expect(parseStudentDashboardSummary(value)).toBeNull();
  });

  it.each(Object.keys(emptyStudentDashboardSummary()))("rejects missing root key %s", (key) => {
    const data = { ...validStudentDashboardSummary() } as Record<string, unknown>;
    delete data[key];
    expect(parseStudentDashboardSummary(data)).toBeNull();
  });

  it("rejects extra root or nested keys, including private data", () => {
    const data = validStudentDashboardSummary();
    expect(parseStudentDashboardSummary({ ...data, answer_key: "private" })).toBeNull();
    for (const field of ["upcoming_assessments", "recent_results", "performance_trend", "skill_progress"] as const) {
      expect(parseStudentDashboardSummary({
        ...data, [field]: [{ ...data[field][0], private_data: "private" }, ...data[field].slice(1)],
      })).toBeNull();
    }
    expect(parseStudentDashboardSummary({
      ...data, next_assessment: { ...data.next_assessment, answer_key: "private" },
    })).toBeNull();
  });

  it.each(["next_assessment", "upcoming_assessments", "recent_results", "performance_trend", "skill_progress"] as const)(
    "rejects every missing item field in %s", (field) => {
      const data = validStudentDashboardSummary();
      const item = field === "next_assessment" ? data[field]! : data[field][0];
      for (const key of Object.keys(item)) {
        const malformed = { ...item } as Record<string, unknown>;
        delete malformed[key];
        expect(parseStudentDashboardSummary({
          ...data, [field]: field === "next_assessment" ? malformed : [malformed, ...data[field].slice(1)],
        })).toBeNull();
      }
    },
  );

  it.each(["assignments_total", "submitted_total", "not_submitted_total", "results_sampled"])(
    "rejects invalid numeric values for %s", (field) => {
      for (const value of invalidNumbers) {
        expect(parseStudentDashboardSummary({ ...emptyStudentDashboardSummary(), [field]: value })).toBeNull();
      }
    },
  );

  it("checks count consistency without unsafe addition", () => {
    const data = emptyStudentDashboardSummary();
    expect(parseStudentDashboardSummary({ ...data, submitted_total: 1 })).toBeNull();
    expect(parseStudentDashboardSummary({ ...data, assignments_total: 2, not_submitted_total: 1 })).toBeNull();
    expect(parseStudentDashboardSummary({
      ...data, assignments_total: Number.MAX_SAFE_INTEGER, not_submitted_total: Number.MAX_SAFE_INTEGER,
    })).not.toBeNull();
  });

  it.each(["assignment_id", "assessment_id", "attempt_number", "duration_minutes"])(
    "rejects invalid assessment integer %s", (field) => {
      const data = validStudentDashboardSummary();
      for (const value of [...invalidNumbers.filter((item) => item !== null), 0]) {
        expect(parseStudentDashboardSummary({
          ...data, next_assessment: { ...data.next_assessment, [field]: value },
        })).toBeNull();
      }
    },
  );

  it.each([
    ["attempt_number", 3], ["duration_minutes", 601], ["action", "RESTART"],
    ["action", null], ["action", true], ["assessment_title", null],
  ])("rejects assessment %s=%s", (field, value) => {
    const data = validStudentDashboardSummary();
    expect(parseStudentDashboardSummary({
      ...data, next_assessment: { ...data.next_assessment, [field as string]: value },
    })).toBeNull();
  });

  it("enforces action contexts without deriving timing rules", () => {
    const data = validStudentDashboardSummary();
    expect(parseStudentDashboardSummary({
      ...data, next_assessment: { ...data.next_assessment, action: "UPCOMING" },
    })).toBeNull();
    expect(parseStudentDashboardSummary({
      ...data, upcoming_assessments: [{ ...data.upcoming_assessments[0], action: "START" }],
    })).toBeNull();
  });

  it.each([
    "invalid", "2026-02-30T08:00:00Z", "2026-13-01T08:00:00Z",
    "2026-10-12T25:00:00Z", "2026-10-12T08:00:00", "2026-10-12T08:00:00+99:00",
  ])("rejects invalid ISO timestamp %s at each timestamp boundary", (date) => {
    const data = validStudentDashboardSummary();
    expect(parseStudentDashboardSummary({ ...data, server_now: date })).toBeNull();
    for (const field of ["available_from", "due_at", "effective_cutoff"]) {
      expect(parseStudentDashboardSummary({
        ...data, next_assessment: { ...data.next_assessment, [field]: date },
      })).toBeNull();
      expect(parseStudentDashboardSummary({
        ...data, upcoming_assessments: [{ ...data.upcoming_assessments[0], [field]: date }],
      })).toBeNull();
    }
    for (const field of ["recent_results", "performance_trend"] as const) {
      expect(parseStudentDashboardSummary({
        ...data, [field]: data[field].map((item) => ({ ...item, submitted_at: date })),
      })).toBeNull();
    }
  });

  it.each(["submission_id", "assignment_id", "assessment_id", "earned_points", "total_points", "percentage"])(
    "rejects invalid result numeric field %s", (field) => {
      const data = validStudentDashboardSummary();
      for (const value of invalidNumbers) {
        for (const list of ["recent_results", "performance_trend"] as const) {
          expect(parseStudentDashboardSummary({
            ...data, [list]: data[list].map((item) => ({ ...item, [field]: value })),
          })).toBeNull();
        }
      }
    },
  );

  it.each([
    ["submission_id", 0], ["assignment_id", 0], ["assessment_id", 0],
    ["total_points", 0], ["earned_points", 3], ["percentage", 101],
    ["submitted_at", null], ["assessment_title", {}],
  ])("rejects result bound/type %s=%s", (field, value) => {
    const data = validStudentDashboardSummary();
    expect(parseStudentDashboardSummary({
      ...data, recent_results: data.recent_results.map((item) => ({ ...item, [field as string]: value })),
    })).toBeNull();
  });

  it.each(["skill_id", "earned", "possible", "percentage"])("rejects invalid skill numeric %s", (field) => {
    const data = validStudentDashboardSummary();
    for (const value of invalidNumbers) {
      expect(parseStudentDashboardSummary({
        ...data, skill_progress: [{ ...data.skill_progress[0], [field]: value }],
      })).toBeNull();
    }
  });

  it.each([
    ["skill_id", 0], ["earned", 5], ["percentage", 101],
    ["level", "Unknown"], ["skill_name", false],
  ])("rejects skill bound/type %s=%s", (field, value) => {
    const data = validStudentDashboardSummary();
    expect(parseStudentDashboardSummary({
      ...data, skill_progress: [{ ...data.skill_progress[0], [field as string]: value }],
    })).toBeNull();
  });

  it("preserves zero-point skill semantics and backend-authoritative rounded percentages", () => {
    const data = validStudentDashboardSummary();
    data.skill_progress[0] = {
      ...data.skill_progress[0], earned: 0, possible: 0, percentage: 0, level: "Needs Improvement",
    };
    expect(parseStudentDashboardSummary(data)).toEqual(data);
    data.skill_progress[0].percentage = 1;
    expect(parseStudentDashboardSummary(data)).toBeNull();
  });

  it.each(["upcoming_assessments", "recent_results", "performance_trend", "skill_progress"] as const)(
    "rejects invalid arrays, over-limit arrays, and duplicate identities in %s", (field) => {
      const data = boundedStudentDashboardSummary();
      const extra = { ...data[field][0] } as Record<string, unknown>;
      if (field === "skill_progress") extra.skill_id = 9001;
      else {
        extra.assignment_id = 9001;
        if (field !== "upcoming_assessments") extra.submission_id = 9001;
      }
      for (const value of [null, {}, true, "items", [null], [...data[field], extra]]) {
        expect(parseStudentDashboardSummary({ ...data, [field]: value })).toBeNull();
      }
      const valid = validStudentDashboardSummary();
      expect(parseStudentDashboardSummary({
        ...valid, [field]: [valid[field][0], valid[field][0]],
      })).toBeNull();
    },
  );

  it("rejects inconsistent result sample, preview, and trend lengths", () => {
    const data = validStudentDashboardSummary();
    for (const patch of [
      { results_sampled: 21 }, { results_sampled: 0 }, { results_sampled: 1 },
      { recent_results: [] }, { performance_trend: [] },
    ]) expect(parseStudentDashboardSummary({ ...data, ...patch })).toBeNull();
    const empty = emptyStudentDashboardSummary();
    expect(parseStudentDashboardSummary({ ...empty, skill_progress: data.skill_progress })).toBeNull();
  });

  it("rejects multiple results for one assignment within each result list", () => {
    const data = validStudentDashboardSummary();
    for (const field of ["recent_results", "performance_trend"] as const) {
      expect(parseStudentDashboardSummary({
        ...data, [field]: data[field].map((item) => ({ ...item, assignment_id: 1 })),
      })).toBeNull();
    }
  });
});

afterEach(() => vi.unstubAllGlobals());

describe("Student dashboard summary client", () => {
  it.each([validStudentDashboardSummary(), emptyStudentDashboardSummary()])(
    "uses the same-origin GET with no-store and the supplied AbortSignal", async (data) => {
      const fetchMock = vi.fn().mockResolvedValue(Response.json(data));
      vi.stubGlobal("fetch", fetchMock);
      const signal = new AbortController().signal;
      await expect(loadStudentDashboardSummary(signal)).resolves.toEqual({ ok: true, status: 200, data });
      expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
        "/api/assessments/student-dashboard-summary",
        { method: "GET", credentials: "same-origin", cache: "no-store", signal },
      );
    },
  );

  it.each([401, 403, 503])("preserves HTTP %s using existing error conventions", async (status) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ detail: "Safe error." }, { status })));
    await expect(loadStudentDashboardSummary(new AbortController().signal)).resolves.toMatchObject({ ok: false, status });
  });

  it.each([
    () => Response.json({ ...validStudentDashboardSummary(), private_data: "private" }),
    () => new Response("invalid JSON", { status: 200 }),
  ])("rejects a malformed success without returning partial data", async (response) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response()));
    await expect(loadStudentDashboardSummary(new AbortController().signal)).resolves.toEqual({
      ok: false, status: 502, fieldErrors: {}, nonFieldError: null,
    });
  });

  it("propagates cancellation without another request", async () => {
    const controller = new AbortController();
    controller.abort();
    const reason = new DOMException("Aborted", "AbortError");
    const fetchMock = vi.fn().mockRejectedValue(reason);
    vi.stubGlobal("fetch", fetchMock);
    await expect(loadStudentDashboardSummary(controller.signal)).rejects.toBe(reason);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1].signal).toBe(controller.signal);
  });
});
