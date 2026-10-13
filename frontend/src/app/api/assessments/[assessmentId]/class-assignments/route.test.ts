import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ readAuthCookies: vi.fn(), requestDjango: vi.fn(), replaceRefreshedCookies: vi.fn() }));
vi.mock("@/lib/auth/backend", () => ({ requestDjango: (...args: unknown[]) => mocks.requestDjango(...args) }));
vi.mock("@/lib/auth/cookies", () => ({ readAuthCookies: () => mocks.readAuthCookies(),
  clearAuthCookies: (response: Response) => response,
  replaceRefreshedCookies: (response: Response, ...args: unknown[]) => { mocks.replaceRefreshedCookies(...args); return response; } }));
import * as route from "./route";
const input = { classes: [{ teaching_class_id: 12 }] };
const summary = { assessment_id: 9, roster_reference_date: "2026-10-13", class_assignments_created: 1,
  student_assignments_created: 2, classes: [{ class_assignment_id: 8, teaching_class_id: 12,
    recipient_count: 2, available_from: null, due_at: null }] };
const call = (body: unknown = input, id = "9", origin = "http://localhost:3000") => route.POST(
  new Request("http://localhost:3000/api/assessments/9/class-assignments", {
    method: "POST", headers: { "Content-Type": "application/json", origin }, body: JSON.stringify(body),
  }), { params: Promise.resolve({ assessmentId: id }) });
beforeEach(() => {
  vi.stubEnv("APP_ORIGIN", "http://localhost:3000");
  mocks.requestDjango.mockReset(); mocks.replaceRefreshedCookies.mockReset();
  mocks.readAuthCookies.mockResolvedValue({ access: "access", refresh: "refresh" });
});
describe("class assignment BFF", () => {
  it.each(["2026-10-16T17:00:00+08", "2026-10-16 17:00:00+08:00"])("forwards supported schedule unchanged: %s", async (due_at) => {
    const body = { classes: [{ teaching_class_id: 12, due_at }] };
    const data = { ...summary, classes: [{ ...summary.classes[0], due_at: "2026-10-16T09:00:00Z" }] };
    mocks.requestDjango.mockResolvedValue({ ok: true, status: 201, data });
    const response = await call(body);
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual(data);
    expect(mocks.requestDjango).toHaveBeenCalledExactlyOnceWith("/api/assessments/9/class-assignments/", expect.objectContaining({ method: "POST", body }));
  });
  it("exports only POST and forwards a validated request", async () => {
    expect(Object.keys(route)).toEqual(["POST"]);
    mocks.requestDjango.mockResolvedValue({ ok: true, status: 201, data: summary });
    const response = await call();
    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toEqual(summary);
    expect(mocks.requestDjango).toHaveBeenCalledExactlyOnceWith("/api/assessments/9/class-assignments/", expect.objectContaining({ method: "POST", body: input }));
  });
  it.each(["0", "abc", "9007199254740992", "1.5"])("rejects invalid ID %s", async (id) => {
    expect((await call(input, id)).status).toBe(404); expect(mocks.requestDjango).not.toHaveBeenCalled();
  });
  it("rejects cross-origin and malformed requests before forwarding", async () => {
    expect((await call(input, "9", "https://other.example")).status).toBe(403);
    expect((await call({ ...input, student_id: 1 })).status).toBe(400);
    const response = await route.POST(new Request("http://localhost:3000", { method: "POST",
      headers: { origin: "http://localhost:3000", "Content-Type": "application/json" }, body: "{" }), { params: Promise.resolve({ assessmentId: "9" }) });
    expect(response.status).toBe(400); expect(mocks.requestDjango).not.toHaveBeenCalled();
  });
  it.each([200, 202, 204])("rejects unexpected success status %s", async (status) => {
    mocks.requestDjango.mockResolvedValue({ ok: true, status, data: summary });
    expect((await call()).status).toBe(502);
  });
  it.each([null, { ...summary, assessment_id: 10 }, { ...summary, student_assignments_created: 5 }])("fails closed for malformed upstream success %j", async (data) => {
    mocks.requestDjango.mockResolvedValue({ ok: true, status: 201, data });
    const response = await call(); expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ detail: "SkillTrack returned an invalid response." });
  });
  it.each([
    [400, "class_assignment.invalid_request", "Provide valid classes and timezone-aware schedules."],
    [409, "class_assignment.conflict", "Assignment conflicts with existing records or changed eligibility. Refresh and try again."],
  ])("preserves fixed domain error %s", async (status, code, detail) => {
    mocks.requestDjango.mockResolvedValue({ ok: false, status, data: { code, detail } });
    const response = await call(); expect(response.status).toBe(status); expect(await response.json()).toEqual({ code, detail });
  });
  it.each([400, 409])("rejects arbitrary upstream details for %s", async (status) => {
    mocks.requestDjango.mockResolvedValue({ ok: false, status, data: { code: "class_assignment.conflict", detail: "private" } });
    const response = await call(); expect(response.status).toBe(502); expect(JSON.stringify(await response.json())).not.toContain("private");
  });
  it.each([403, 404, 500, 503])("sanitizes other errors %s", async (status) => {
    mocks.requestDjango.mockResolvedValue({ ok: false, status, data: { detail: "private" } });
    const response = await call(); expect(response.status).toBe(status >= 500 ? 503 : status);
    expect(JSON.stringify(await response.json())).not.toContain("private");
  });
  it("returns 401 without a session", async () => {
    mocks.readAuthCookies.mockResolvedValue({});
    expect((await call()).status).toBe(401); expect(mocks.requestDjango).not.toHaveBeenCalled();
  });
  it("refreshes once and retries the exact validated payload", async () => {
    mocks.requestDjango.mockResolvedValueOnce({ ok: false, status: 401 })
      .mockResolvedValueOnce({ ok: true, status: 200, data: { access: "new-access", refresh: "new-refresh" } })
      .mockResolvedValueOnce({ ok: true, status: 201, data: summary });
    expect((await call()).status).toBe(201);
    expect(mocks.requestDjango).toHaveBeenCalledTimes(3);
    expect(mocks.requestDjango.mock.calls[1][0]).toBe("/api/auth/refresh/");
    for (const index of [0, 2]) expect(mocks.requestDjango.mock.calls[index][1].body).toEqual(input);
    expect(mocks.replaceRefreshedCookies).toHaveBeenCalledTimes(1);
  });
  it("does not loop when refreshed authorization is rejected", async () => {
    mocks.requestDjango.mockResolvedValueOnce({ ok: false, status: 401 })
      .mockResolvedValueOnce({ ok: true, status: 200, data: { access: "new-access" } })
      .mockResolvedValueOnce({ ok: false, status: 401 });
    expect((await call()).status).toBe(401); expect(mocks.requestDjango).toHaveBeenCalledTimes(3);
  });
});
