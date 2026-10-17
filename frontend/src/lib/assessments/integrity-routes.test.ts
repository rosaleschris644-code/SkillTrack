import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ readAuthCookies: vi.fn(), requestDjango: vi.fn(),
  clearAuthCookies: vi.fn(), replaceRefreshedCookies: vi.fn() }));
vi.mock("@/lib/auth/backend", () => ({ requestDjango: mocks.requestDjango }));
vi.mock("@/lib/auth/cookies", () => ({ readAuthCookies: mocks.readAuthCookies,
  clearAuthCookies: mocks.clearAuthCookies, replaceRefreshedCookies: mocks.replaceRefreshedCookies }));

import * as teacher from "@/app/api/assessments/[assessmentId]/integrity-policy/route";
import * as student from "@/app/api/assessments/assigned/[assignmentId]/integrity/route";
import * as summary from "@/app/api/assessments/[assessmentId]/submissions/[submissionId]/integrity/route";
import { INTEGRITY_ERRORS } from "./integrity";

const eventId = "4fa31f33-7748-4afc-b84c-19c619223565";
const input = { attempt_id: 18, event_id: eventId, event_type: "PAGE_HIDDEN" };
const policy = { tracking_enabled: true, attempt_id: 18, event_type: "PAGE_HIDDEN", max_events: 200,
  recorded_count: 0, limit_reached: false, recording_allowed: true, unavailable_reason: null };
const receipt = { created: true, event_id: eventId, event_type: "PAGE_HIDDEN", recorded_at: "2026-10-17T00:00:00Z",
  recorded_count: 1, max_events: 200, limit_reached: false };
const backend = (data: unknown, status = 200) => ({ ok: status < 400, status, data });
const teacherContext = (id = "8") => ({ params: Promise.resolve({ assessmentId: id }) });
const studentContext = (id = "9") => ({ params: Promise.resolve({ assignmentId: id }) });
const summaryContext = (assessment = "8", submission = "10") => ({ params: Promise.resolve({ assessmentId: assessment, submissionId: submission }) });
const cases = [
  { name: "Teacher policy GET", method: "GET", path: "/api/assessments/8/integrity-policy/", value: { tracking_enabled: true },
    status: 200, body: undefined, run: (request: Request) => teacher.GET(request, teacherContext()) },
  { name: "Teacher policy PATCH", method: "PATCH", path: "/api/assessments/8/integrity-policy/", value: { tracking_enabled: true },
    status: 200, body: { tracking_enabled: true }, run: (request: Request) => teacher.PATCH(request, teacherContext()) },
  { name: "Student policy GET", method: "GET", path: "/api/assessments/assigned/9/integrity/", value: policy,
    status: 200, body: undefined, run: (request: Request) => student.GET(request, studentContext()) },
  { name: "Student event POST", method: "POST", path: "/api/assessments/assigned/9/integrity/", value: receipt,
    status: 201, body: input, run: (request: Request) => student.POST(request, studentContext()) },
  { name: "Teacher summary GET", method: "GET", path: "/api/assessments/8/submissions/10/integrity/",
    value: { tracking_enabled: true, recorded_count: 0, max_events: 200, limit_reached: false, events: [] },
    status: 200, body: undefined, run: (request: Request) => summary.GET(request, summaryContext()) },
];
function request(method = "GET", body?: unknown, search = "", origin = "http://localhost:3000") {
  return new Request(`http://localhost:3000/api/integrity${search}`, { method,
    headers: { "Content-Type": "application/json", Origin: origin },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("APP_ORIGIN", "http://localhost:3000");
  mocks.readAuthCookies.mockResolvedValue({ access: "server-access", refresh: "server-refresh" });
  mocks.clearAuthCookies.mockImplementation((response: Response) => response);
  mocks.replaceRefreshedCookies.mockImplementation((response: Response) => response);
});
afterEach(() => vi.unstubAllEnvs());

describe.each(cases)("integrity BFF $name", ({ method, path, value, status, body, run }) => {
  it("uses the existing authenticated boundary and exact backend path, with no-store", async () => {
    mocks.requestDjango.mockResolvedValueOnce(backend(value, status));
    const response = await run(request(method, body));
    expect(response.status).toBe(status);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual(value);
    expect(mocks.requestDjango).toHaveBeenCalledExactlyOnceWith(path, { method, body, accessToken: "server-access" });
  });
  it("requires a session and never forwards caller-supplied credentials", async () => {
    mocks.readAuthCookies.mockResolvedValueOnce({});
    const anonymous = await run(request(method, body));
    expect(anonymous.status).toBe(401);
    expect(anonymous.headers.get("Cache-Control")).toBe("no-store");
    expect(mocks.requestDjango).not.toHaveBeenCalled();
    mocks.requestDjango.mockResolvedValueOnce(backend(value, status));
    const forged = request(method, body); forged.headers.set("Authorization", "Bearer caller-forged");
    expect((await run(forged)).status).toBe(status);
    expect(mocks.requestDjango).toHaveBeenLastCalledWith(path, { method, body, accessToken: "server-access" });
  });
  it("refreshes once, replaying the same path/body/UUID without exposing tokens", async () => {
    mocks.requestDjango.mockResolvedValueOnce(backend(null, 401))
      .mockResolvedValueOnce(backend({ access: "rotated-access", refresh: "rotated-refresh" }))
      .mockResolvedValueOnce(backend(value, status));
    const response = await run(request(method, body));
    expect(response.status).toBe(status);
    expect(mocks.requestDjango).toHaveBeenCalledTimes(3);
    expect(mocks.requestDjango).toHaveBeenNthCalledWith(3, path, { method, body, accessToken: "rotated-access" });
    expect(mocks.replaceRefreshedCookies).toHaveBeenCalledWith(expect.any(Response), "rotated-access", "rotated-refresh");
    expect(JSON.stringify(await response.json())).not.toContain("rotated");
  });
  it("does not loop after refreshed credentials are rejected", async () => {
    mocks.requestDjango.mockResolvedValueOnce(backend(null, 401)).mockResolvedValueOnce(backend({ access: "rotated" }))
      .mockResolvedValueOnce(backend({ detail: "private" }, 401));
    expect((await run(request(method, body))).status).toBe(401);
    expect(mocks.requestDjango).toHaveBeenCalledTimes(3);
    expect(mocks.clearAuthCookies).toHaveBeenCalledOnce();
  });
  it.each([403, 404])("preserves role/ownership HTTP %s without private data", async (code) => {
    mocks.requestDjango.mockResolvedValueOnce(backend({ detail: "private student or assessment" }, code));
    const response = await run(request(method, body));
    expect(response.status).toBe(code);
    expect(await response.json()).toEqual({ detail: code === 403 ? "Forbidden." : "Not found." });
  });
  it.each([null, {}, { private: "not allowed" }])("rejects malformed upstream success %j", async (data) => {
    mocks.requestDjango.mockResolvedValueOnce(backend(data, status));
    const response = await run(request(method, body));
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ detail: "SkillTrack returned an invalid response." });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });
  it.each([202, 204])("rejects unexpected HTTP %s success", async (code) => {
    mocks.requestDjango.mockResolvedValueOnce(backend(value, code));
    expect((await run(request(method, body))).status).toBe(502);
  });
  it.each(["?attempt_id=99", "?student_id=1&student_id=2"])("rejects unsupported query %s rather than dropping it", async (search) => {
    const response = await run(request(method, body, search));
    expect(response.status).toBe(400);
    expect(mocks.requestDjango).not.toHaveBeenCalled();
  });
  it.each([500, 503])("normalizes HTTP %s outage safely", async (code) => {
    mocks.requestDjango.mockResolvedValueOnce(backend({ detail: "private DB failure" }, code));
    const response = await run(request(method, body));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ detail: "SkillTrack is temporarily unavailable. Please try again." });
  });
  it("normalizes network failures without reporting a successful telemetry write", async () => {
    mocks.requestDjango.mockResolvedValueOnce({ ...backend(null, 503), failure: "network" });
    expect((await run(request(method, body))).status).toBe(503);
    expect(mocks.requestDjango).toHaveBeenCalledTimes(1);
  });
});

describe("integrity BFF validation and error contracts", () => {
  it.each(["0", "-1", "true", "1.5", "01", "1e3", "9007199254740992", "8/../9"])("rejects malformed ID %s", async (id) => {
    expect((await teacher.GET(request(), teacherContext(id))).status).toBe(404);
    expect((await teacher.PATCH(request("PATCH", {}), teacherContext(id))).status).toBe(404);
    expect((await student.GET(request(), studentContext(id))).status).toBe(404);
    expect((await student.POST(request("POST", input), studentContext(id))).status).toBe(404);
    expect((await summary.GET(request(), summaryContext(id))).status).toBe(404);
    expect((await summary.GET(request(), summaryContext("8", id))).status).toBe(404);
    expect(mocks.requestDjango).not.toHaveBeenCalled();
  });
  it.each(["https://other.example", "null", "http://localhost:3000/extra"])("rejects mutation origin %s", async (origin) => {
    expect((await teacher.PATCH(request("PATCH", { tracking_enabled: true }, "", origin), teacherContext())).status).toBe(403);
    expect((await student.POST(request("POST", input, "", origin), studentContext())).status).toBe(403);
    expect(mocks.requestDjango).not.toHaveBeenCalled();
  });
  it("rejects cross-site mutation without Origin using the established fetch-site guard", async () => {
    const req = request("POST", input); req.headers.delete("Origin"); req.headers.set("sec-fetch-site", "cross-site");
    expect((await student.POST(req, studentContext())).status).toBe(403);
    expect(mocks.requestDjango).not.toHaveBeenCalled();
  });
  it.each([{}, [], null, { tracking_enabled: "true" }, { tracking_enabled: true, student_id: 22 }])(
    "rejects malformed policy write %j", async (body) => {
      expect((await teacher.PATCH(request("PATCH", body), teacherContext())).status).toBe(400);
      expect(mocks.requestDjango).not.toHaveBeenCalled();
    });
  it.each([{ ...input, attempt_id: true }, { ...input, attempt_id: 0 }, { ...input, event_id: [] },
    { ...input, event_type: "BLUR" }, { ...input, recorded_at: "private" }, { event_id: eventId, event_type: "PAGE_HIDDEN" }])(
    "rejects malformed telemetry %j without guessing Attempt identity", async (body) => {
      expect((await student.POST(request("POST", body), studentContext())).status).toBe(400);
      expect(mocks.requestDjango).not.toHaveBeenCalled();
    });
  it("rejects malformed JSON, non-JSON and oversized bodies before authentication forwarding", async () => {
    for (const req of [new Request("http://localhost:3000/api/integrity", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{broken" }),
      new Request("http://localhost:3000/api/integrity", { method: "POST", body: JSON.stringify(input) })]) {
      expect((await student.POST(req, studentContext())).status).toBe(400);
    }
    const response = await student.POST(request("POST", { ...input, extra: "x".repeat(2000) }), studentContext());
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ code: "integrity.payload_too_large", detail: INTEGRITY_ERRORS["integrity.payload_too_large"][1] });
    expect(mocks.requestDjango).not.toHaveBeenCalled();
  });
  it.each(Object.entries(INTEGRITY_ERRORS))("passes only allowlisted status and detail for %s", async (code, [status, detail]) => {
    mocks.requestDjango.mockResolvedValueOnce(backend({ code, detail }, status));
    const response = await student.POST(request("POST", input), studentContext());
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ code, detail });
  });
  it("bounds chunked bodies and cancels the reader without contacting Django", async () => {
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) { controller.enqueue(new Uint8Array(600).fill(32)); },
      cancel() { cancelled = true; },
    });
    const req = new Request("http://localhost:3000/api/integrity", {
      method: "POST", headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
      body: stream, duplex: "half",
    } as RequestInit);
    expect((await student.POST(req, studentContext())).status).toBe(413);
    expect(cancelled).toBe(true);
    expect(mocks.requestDjango).not.toHaveBeenCalled();
  });
  it("accepts uppercase UUID requests and correlates the canonical backend receipt", async () => {
    const body = { ...input, event_id: eventId.toUpperCase() };
    mocks.requestDjango.mockResolvedValueOnce(backend(receipt, 201));
    expect((await student.POST(request("POST", body), studentContext())).status).toBe(201);
    expect(mocks.requestDjango).toHaveBeenCalledExactlyOnceWith("/api/assessments/assigned/9/integrity/",
      { method: "POST", body, accessToken: "server-access" });
  });
  it("preserves rotated HttpOnly cookies even when receipt/status correlation fails", async () => {
    mocks.requestDjango.mockResolvedValueOnce(backend(null, 401))
      .mockResolvedValueOnce(backend({ access: "rotated-access", refresh: "rotated-refresh" }))
      .mockResolvedValueOnce(backend(receipt, 200));
    mocks.replaceRefreshedCookies.mockImplementation((response: Response) => {
      response.headers.append("Set-Cookie", "test-access=rotated; HttpOnly; Secure");
      return response;
    });
    const response = await student.POST(request("POST", input), studentContext());
    expect(response.status).toBe(502);
    expect(response.headers.get("Set-Cookie")).toContain("HttpOnly");
    expect(await response.json()).toEqual({ detail: "SkillTrack returned an invalid response." });
  });
  it.each([400, 409, 413])("rejects private or inherited error fields at HTTP %s", async (status) => {
    for (const data of [{ code: "integrity.attempt_mismatch", detail: "private SQL" },
      JSON.parse('{"__proto__":{"code":"integrity.attempt_mismatch"},"detail":"The assessment attempt has changed.","extra":true}')]) {
      mocks.requestDjango.mockResolvedValueOnce(backend(data, status));
      const response = await student.POST(request("POST", input), studentContext());
      expect(response.status).toBe(502);
      expect(await response.json()).toEqual({ detail: "SkillTrack returned an invalid response." });
    }
  });
  it("normalizes DRF's dynamic throttle message without exposing upstream text", async () => {
    mocks.requestDjango.mockResolvedValueOnce(backend({ detail: "Request was throttled. Expected available in 60 seconds." }, 429));
    const response = await student.POST(request("POST", input), studentContext());
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ detail: "Too many requests. Please try again shortly." });
  });
  it("accepts idempotent duplicate-at-cap receipts", async () => {
    const duplicate = { ...receipt, created: false, recorded_count: 200, limit_reached: true };
    mocks.requestDjango.mockResolvedValueOnce(backend(duplicate));
    const response = await student.POST(request("POST", input), studentContext());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(duplicate);
  });
  it.each([[{ ...receipt, event_id: "00000000-0000-0000-0000-000000000000" }, 201], [receipt, 200],
    [{ ...receipt, created: false }, 201]] as const)("rejects mismatched UUID or create/status correlation", async (data, status) => {
    mocks.requestDjango.mockResolvedValueOnce(backend(data, status));
    const response = await student.POST(request("POST", input), studentContext());
    expect(response.status).toBe(502);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });
  it("exports only the permitted methods; Next.js handles unsupported methods", () => {
    expect(Object.keys(teacher).sort()).toEqual(["GET", "PATCH"]);
    expect(Object.keys(student).sort()).toEqual(["GET", "POST"]);
    expect(Object.keys(summary)).toEqual(["GET"]);
  });
});
