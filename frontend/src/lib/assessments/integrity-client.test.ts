import { afterEach, describe, expect, it, vi } from "vitest";
import {
  loadStudentIntegrityPolicy, loadTeacherIntegrityPolicy, loadTeacherIntegritySummary,
  recordStudentIntegritySignal, updateTeacherIntegrityPolicy,
} from "./integrity-client";

const eventId = "4fa31f33-7748-4afc-b84c-19c619223565";
const input = { attempt_id: 18, event_id: eventId, event_type: "PAGE_HIDDEN" } as const;
const policy = { tracking_enabled: true, attempt_id: 18, event_type: "PAGE_HIDDEN", max_events: 200,
  recorded_count: 0, limit_reached: false, recording_allowed: true, unavailable_reason: null };
const receipt = { created: true, event_id: eventId, event_type: "PAGE_HIDDEN", recorded_at: "2026-10-17T00:00:00Z",
  recorded_count: 1, max_events: 200, limit_reached: false };
const summary = { tracking_enabled: true, recorded_count: 0, max_events: 200, limit_reached: false, events: [] };
const cases = [
  { name: "teacher policy GET", run: (signal?: AbortSignal) => loadTeacherIntegrityPolicy(8, signal),
    path: "/api/assessments/8/integrity-policy", method: "GET", value: { tracking_enabled: true }, status: 200, body: undefined },
  { name: "teacher policy PATCH", run: (signal?: AbortSignal) => updateTeacherIntegrityPolicy(8, { tracking_enabled: true }, signal),
    path: "/api/assessments/8/integrity-policy", method: "PATCH", value: { tracking_enabled: true }, status: 200, body: { tracking_enabled: true } },
  { name: "student policy GET", run: (signal?: AbortSignal) => loadStudentIntegrityPolicy(9, signal),
    path: "/api/assessments/assigned/9/integrity", method: "GET", value: policy, status: 200, body: undefined },
  { name: "student event POST", run: (signal?: AbortSignal) => recordStudentIntegritySignal(9, input, signal),
    path: "/api/assessments/assigned/9/integrity", method: "POST", value: receipt, status: 201, body: input },
  { name: "teacher exact submission GET", run: (signal?: AbortSignal) => loadTeacherIntegritySummary(8, 10, signal),
    path: "/api/assessments/8/submissions/10/integrity", method: "GET", value: summary, status: 200, body: undefined },
];
afterEach(() => vi.unstubAllGlobals());

describe.each(cases)("integrity client $name", ({ run, path, method, value, status, body }) => {
  it("uses one same-origin no-store request with the caller's cancellation signal", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json(value, { status }));
    vi.stubGlobal("fetch", fetch);
    const signal = new AbortController().signal;
    expect(await run(signal)).toEqual({ ok: true, status, data: value });
    expect(fetch).toHaveBeenCalledExactlyOnceWith(path, { method, credentials: "same-origin", cache: "no-store", signal,
      ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
  });
  it.each([401, 403, 404, 429, 503])("preserves failure HTTP %s without private error text", async (status) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ detail: "private" }, { status })));
    expect(await run()).toEqual({ ok: false, status, error: null });
  });
  it("fails closed on invalid JSON, unexpected success statuses and extra fields", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response("not JSON", { status: 200 }))
      .mockResolvedValueOnce(Response.json(value, { status: 202 }))
      .mockResolvedValueOnce(Response.json({ ...value, answers: ["private"] }, { status })));
    for (let i = 0; i < 3; i++) expect(await run()).toEqual({ ok: false, status: 502, error: null });
  });
  it("does not retry a network failure or swallow fetch/body cancellation", async () => {
    const abort = new DOMException("Aborted", "AbortError");
    const fetch = vi.fn().mockRejectedValueOnce(new TypeError("private network error"))
      .mockRejectedValueOnce(abort).mockResolvedValueOnce({ ok: true, status: 200, json: vi.fn().mockRejectedValue(abort) });
    vi.stubGlobal("fetch", fetch);
    expect(await run()).toEqual({ ok: false, status: 503, error: null });
    expect(fetch).toHaveBeenCalledTimes(1);
    await expect(run()).rejects.toBe(abort);
    await expect(run()).rejects.toBe(abort);
  });
  it("does not fetch when already cancelled", async () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    const controller = new AbortController(); controller.abort();
    await expect(run(controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(fetch).not.toHaveBeenCalled();
  });
  it("preserves the fixed eligibility error rather than inventing success", async () => {
    const error = { code: "submission.already_submitted", detail: "This assessment attempt has already been submitted." };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(error, { status: 409 })));
    expect(await run()).toEqual({ ok: false, status: 409, error });
  });
});

describe("integrity client identity and request validation", () => {
  it.each([0, -1, 1.1, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])("rejects unsafe resource ID %s without fetching", async (id) => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    for (const run of [() => loadTeacherIntegrityPolicy(id), () => loadStudentIntegrityPolicy(id),
      () => updateTeacherIntegrityPolicy(id, { tracking_enabled: true }), () => recordStudentIntegritySignal(id, input),
      () => loadTeacherIntegritySummary(id, 10), () => loadTeacherIntegritySummary(8, id)]) {
      expect(await run()).toEqual({ ok: false, status: 404, error: null });
    }
    expect(fetch).not.toHaveBeenCalled();
  });
  it.each([{ ...input, attempt_id: true }, { ...input, event_id: "bad" }, { ...input, recorded_at: "private" },
    { event_id: eventId, event_type: "PAGE_HIDDEN" }])("never infers an Attempt or sends malformed input %j", async (body) => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    expect(await recordStudentIntegritySignal(9, body as never)).toEqual({ ok: false, status: 400, error: null });
    expect(fetch).not.toHaveBeenCalled();
  });
  it.each([{ tracking_enabled: "true" }, { tracking_enabled: true, status: "PUBLISHED" }, {}])(
    "rejects unsafe policy input %j", async (body) => {
      const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
      expect(await updateTeacherIntegrityPolicy(8, body as never)).toEqual({ ok: false, status: 400, error: null });
      expect(fetch).not.toHaveBeenCalled();
    });
  it("preserves one caller UUID across explicit retries and accepts an idempotent capped receipt", async () => {
    const duplicate = { ...receipt, created: false, recorded_count: 200, limit_reached: true };
    const fetch = vi.fn().mockResolvedValueOnce(Response.json(receipt, { status: 201 }))
      .mockResolvedValueOnce(Response.json(duplicate));
    vi.stubGlobal("fetch", fetch);
    expect((await recordStudentIntegritySignal(9, input)).ok).toBe(true);
    expect(await recordStudentIntegritySignal(9, input)).toEqual({ ok: true, status: 200, data: duplicate });
    for (const [, options] of fetch.mock.calls) expect(JSON.parse(options.body)).toEqual(input);
  });
  it.each([
    [{ ...receipt, event_id: "00000000-0000-0000-0000-000000000000" }, 201],
    [receipt, 200], [{ ...receipt, created: false }, 201],
  ] as const)("rejects mismatched identity or receipt/status correlation", async (body, status) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(body, { status })));
    expect(await recordStudentIntegritySignal(9, input)).toEqual({ ok: false, status: 502, error: null });
  });
});
