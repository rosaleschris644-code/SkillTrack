import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  loadParentDashboardSummary,
  approveParentReportRequest,
  createParentReportRequest,
  downloadParentReportPdf,
  loadLinkedStudents,
  loadParentReportRequestDetail,
  loadReportableResults,
  loadTeacherParentReportRequestDetail,
  loadTeacherParentReportRequests,
  rejectParentReportRequest,
} from "@/lib/parent-portal/client";

const mockFetch = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", mockFetch);
});

afterEach(() => {
  mockFetch.mockReset();
  vi.unstubAllGlobals();
});

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const STUDENT = {
  id: 2,
  username: "student.user",
  first_name: "Sam",
  last_name: "Student",
};

describe("loadParentDashboardSummary", () => {
  const empty = { verified_learners_total: 0, pending_requests_total: 0, approved_reports_total: 0,
    verified_learners: [], pending_requests: [], recent_approved_reports: [] };

  it("loads the strict same-origin summary with no-store and an optional signal", async () => {
    mockFetch.mockImplementation(() => Promise.resolve(jsonResponse(200, empty)));
    const controller = new AbortController();
    await expect(loadParentDashboardSummary(controller.signal)).resolves.toEqual({ ok: true, status: 200, data: empty });
    expect(mockFetch).toHaveBeenCalledExactlyOnceWith("/api/parent/dashboard-summary", {
      method: "GET", credentials: "same-origin", cache: "no-store", signal: controller.signal,
    });
    await expect(loadParentDashboardSummary()).resolves.toEqual({ ok: true, status: 200, data: empty });
    expect(mockFetch.mock.calls[1][1].signal).toBeUndefined();
  });

  it("does not resolve until the request completes", async () => {
    let resolve!: (response: Response) => void;
    mockFetch.mockReturnValue(new Promise<Response>((done) => { resolve = done; }));
    const settled = vi.fn();
    const request = loadParentDashboardSummary().then(settled);
    await Promise.resolve();
    expect(settled).not.toHaveBeenCalled();
    resolve(jsonResponse(200, empty));
    await request;
    expect(settled).toHaveBeenCalledWith({ ok: true, status: 200, data: empty });
  });

  it.each([401, 403, 503])("preserves safe HTTP %s failures", async (status) => {
    mockFetch.mockResolvedValue(jsonResponse(status, { detail: "PRIVATE upstream detail" }));
    await expect(loadParentDashboardSummary()).resolves.toEqual({ ok: false, status, error: null });
  });

  it.each([{}, { ...empty, scores: [100] }, { ...empty, pending_requests_total: -1 }])("fails closed on malformed success", async (data) => {
    mockFetch.mockResolvedValue(jsonResponse(200, data));
    await expect(loadParentDashboardSummary()).resolves.toEqual({ ok: false, status: 502, error: null });
  });

  it("handles invalid JSON without partial data", async () => {
    mockFetch.mockResolvedValue(new Response("invalid json", { status: 200 }));
    await expect(loadParentDashboardSummary()).resolves.toEqual({ ok: false, status: 502, error: null });
  });

  it("preserves the established network-rejection contract", async () => {
    mockFetch.mockRejectedValue(new TypeError("Network unavailable"));
    await expect(loadParentDashboardSummary()).rejects.toThrow("Network unavailable");
  });

  it("forwards cancellation and rejects without additional requests", async () => {
    mockFetch.mockImplementation((_url, options: RequestInit) => new Promise((_resolve, reject) => {
      options.signal!.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
    }));
    const controller = new AbortController();
    const request = loadParentDashboardSummary(controller.signal);
    const rejection = expect(request).rejects.toMatchObject({ name: "AbortError" });
    controller.abort();
    await rejection;
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});

describe("loadLinkedStudents", () => {
  it("requests the linked-students route with the AbortSignal", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, [STUDENT]));
    const controller = new AbortController();

    const result = await loadLinkedStudents(controller.signal);

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, options] = mockFetch.mock.calls[0];
    expect(url).toBe("/api/parent/linked-students");
    expect(options.signal).toBe(controller.signal);
    expect(result).toEqual({ ok: true, status: 200, data: [STUDENT] });
  });
});

describe("loadReportableResults", () => {
  it("requests the reportable-results route", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, []));

    await loadReportableResults(new AbortController().signal);

    const [url] = mockFetch.mock.calls[0];
    expect(url).toBe("/api/parent/reportable-results");
  });
});

describe("createParentReportRequest", () => {
  it("posts the submission_id and parses the created summary", async () => {
    const created = {
      id: 1,
      status: "PENDING",
      submission_id: 17,
      assessment_id: 5,
      assessment_title: "Fractions Quiz",
      submitted_at: "2026-01-01T00:00:00Z",
      created_at: "2026-01-02T00:00:00Z",
      reviewed_at: null,
    };
    mockFetch.mockResolvedValueOnce(jsonResponse(201, created));

    const result = await createParentReportRequest(
      17,
      new AbortController().signal,
    );

    const [url, options] = mockFetch.mock.calls[0];
    expect(url).toBe("/api/parent/requests");
    expect(options.method).toBe("POST");
    expect(JSON.parse(options.body)).toEqual({ submission_id: 17 });
    expect(result).toEqual({ ok: true, status: 201, data: created });
  });

  it("surfaces a structured 409 conflict error", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(409, {
        code: "parent_report_request.already_exists",
        detail: "A report request already exists for this result.",
      }),
    );

    const result = await createParentReportRequest(
      17,
      new AbortController().signal,
    );

    expect(result).toEqual({
      ok: false,
      status: 409,
      error: {
        code: "parent_report_request.already_exists",
        detail: "A report request already exists for this result.",
      },
    });
  });
});

describe("loadParentReportRequestDetail", () => {
  it("requests the detail route by id", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(200, {
        id: 1,
        status: "PENDING",
        submission_id: 17,
        assessment_id: 5,
        assessment_title: "Fractions Quiz",
        submitted_at: "2026-01-01T00:00:00Z",
        created_at: "2026-01-02T00:00:00Z",
        reviewed_at: null,
        report: null,
      }),
    );

    await loadParentReportRequestDetail(1, new AbortController().signal);

    const [url] = mockFetch.mock.calls[0];
    expect(url).toBe("/api/parent/requests/1");
  });
});

describe("downloadParentReportPdf", () => {
  it("requests the same-origin PDF endpoint without caching", async () => {
    mockFetch.mockResolvedValueOnce(
      new Response("%PDF-1.7", {
        status: 200,
        headers: { "Content-Type": "application/pdf" },
      }),
    );
    const controller = new AbortController();

    const result = await downloadParentReportPdf(41, controller.signal);

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, options] = mockFetch.mock.calls[0];
    expect(url).toBe("/api/parent/requests/41/pdf");
    expect(options).toEqual({
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      signal: controller.signal,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(await result.data.text()).toBe("%PDF-1.7");
    }
  });

  it("returns only the safe failure status without reading the response body", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(404, {
        token: "must-not-reach-the-component",
        detail: "private upstream detail",
      }),
    );

    const result = await downloadParentReportPdf(
      41,
      new AbortController().signal,
    );

    expect(result).toEqual({ ok: false, status: 404 });
  });
});

describe("loadTeacherParentReportRequests", () => {
  it("requests the teacher list route", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, []));

    await loadTeacherParentReportRequests(new AbortController().signal);

    const [url] = mockFetch.mock.calls[0];
    expect(url).toBe("/api/parent/teacher/requests");
  });
});

describe("loadTeacherParentReportRequestDetail", () => {
  it("requests the teacher detail route by id", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(200, {
        id: 1,
        status: "PENDING",
        parent: { id: 4, username: "p", first_name: "P", last_name: "L" },
        student: STUDENT,
        submission_id: 17,
        assessment_id: 5,
        assessment_title: "Fractions Quiz",
        submitted_at: "2026-01-01T00:00:00Z",
        created_at: "2026-01-02T00:00:00Z",
        reviewed_at: null,
      }),
    );

    await loadTeacherParentReportRequestDetail(
      1,
      new AbortController().signal,
    );

    const [url] = mockFetch.mock.calls[0];
    expect(url).toBe("/api/parent/teacher/requests/1");
  });
});

describe("approveParentReportRequest", () => {
  it("posts to the approve route", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(200, {
        id: 1,
        status: "APPROVED",
        parent: { id: 4, username: "p", first_name: "P", last_name: "L" },
        student: STUDENT,
        submission_id: 17,
        assessment_id: 5,
        assessment_title: "Fractions Quiz",
        submitted_at: "2026-01-01T00:00:00Z",
        created_at: "2026-01-02T00:00:00Z",
        reviewed_at: "2026-01-03T00:00:00Z",
      }),
    );

    const result = await approveParentReportRequest(
      1,
      new AbortController().signal,
    );

    const [url, options] = mockFetch.mock.calls[0];
    expect(url).toBe("/api/parent/teacher/requests/1/approve");
    expect(options.method).toBe("POST");
    expect(result.ok).toBe(true);
  });
});

describe("rejectParentReportRequest", () => {
  it("posts to the reject route and surfaces a 409 for a completed request", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(409, {
        code: "parent_report_request.invalid_transition",
        detail: "This request has already been reviewed.",
      }),
    );

    const result = await rejectParentReportRequest(
      1,
      new AbortController().signal,
    );

    const [url, options] = mockFetch.mock.calls[0];
    expect(url).toBe("/api/parent/teacher/requests/1/reject");
    expect(options.method).toBe("POST");
    expect(result).toEqual({
      ok: false,
      status: 409,
      error: {
        code: "parent_report_request.invalid_transition",
        detail: "This request has already been reviewed.",
      },
    });
  });
});
