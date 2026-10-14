import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ readAuthCookies: vi.fn(), requestDjango: vi.fn(),
  clearAuthCookies: vi.fn(), replaceRefreshedCookies: vi.fn() }));
vi.mock("@/lib/auth/backend", () => ({ requestDjango: mocks.requestDjango }));
vi.mock("@/lib/auth/cookies", () => ({ readAuthCookies: mocks.readAuthCookies,
  clearAuthCookies: mocks.clearAuthCookies, replaceRefreshedCookies: mocks.replaceRefreshedCookies }));
import * as route from "./route";

const context = { id: 8, assessment: { id: 9, title: "Assessment", status: "PUBLISHED" }, teaching_class_id: 12,
  academic_year: { id: 1, name: "Year" }, section: { id: 2, name: "Section" }, grade_level: { id: 3, name: "Grade" },
  subject: { id: 4, name: "Subject" }, roster_reference_date: "2026-10-14", created_at: "2026-10-14T00:00:00Z" };
const page = { as_of: "2026-10-14", page: 1, page_size: 25, total: 1, results: [context] };
const backend = (data: unknown, status = 200) => ({ ok: status < 400, status, data });
const get = (search = "?teaching_class_id=12") => route.GET(new Request(`http://localhost/api/assessments/class-analytics/contexts${search}`));
const invalid = { code: "class_analytics.invalid_request", detail: "Provide a teaching class and valid pagination parameters." };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.readAuthCookies.mockResolvedValue({ access: "test-access", refresh: "test-refresh" });
  mocks.clearAuthCookies.mockImplementation((response: Response) => response);
  mocks.replaceRefreshedCookies.mockImplementation((response: Response) => response);
});

describe("class analytics contexts BFF", () => {
  it("forwards the exact authenticated Django URL and parsed metadata with no-store", async () => {
    mocks.requestDjango.mockResolvedValueOnce(backend(page));
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual(page);
    expect(mocks.requestDjango).toHaveBeenCalledExactlyOnceWith("/api/assessments/class-analytics/contexts/?teaching_class_id=12",
      { method: "GET", body: undefined, accessToken: "test-access" });
  });
  it("accepts maximum pagination, empty later pages and backend-compatible leading-zero selectors", async () => {
    const value = { ...page, page: 9, page_size: 50, results: [] };
    mocks.requestDjango.mockResolvedValueOnce(backend(value));
    expect(await (await get("?teaching_class_id=0012&page=9&page_size=50")).json()).toEqual(value);
  });
  it.each(["", "?teaching_class_id=", "?teaching_class_id=12&teaching_class_id=12",
    "?teaching_class_id=12&page=1&page=2", "?teaching_class_id=12&page_size=51", "?teaching_class_id=12&page=0",
    "?teaching_class_id=12&teacher_id=99", "?teaching_class_id=%2B12"])("preserves invalid raw query %s for Django", async (search) => {
    mocks.requestDjango.mockResolvedValueOnce(backend(invalid, 400));
    const response = await get(search);
    expect(response.status).toBe(400);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual(invalid);
    expect(mocks.requestDjango).toHaveBeenCalledExactlyOnceWith(`/api/assessments/class-analytics/contexts/${search}`,
      { method: "GET", body: undefined, accessToken: "test-access" });
  });
  it.each([201, 202, 204])("rejects non-200 success %s", async (status) => {
    mocks.requestDjango.mockResolvedValueOnce(backend(page, status));
    expect((await get()).status).toBe(502);
  });
  it.each([null, { ...page, token: "private" }, { ...page, results: [{ ...context, teaching_class_id: 13 }] }])(
    "rejects malformed/mismatched upstream success %j", async (data) => {
      mocks.requestDjango.mockResolvedValueOnce(backend(data));
      const response = await get();
      expect(response.status).toBe(502);
      expect(await response.json()).toEqual({ detail: "SkillTrack returned an invalid response." });
    },
  );
  it("rejects an upstream success when the required class selector is absent or duplicated", async () => {
    for (const search of ["", "?teaching_class_id=12&teaching_class_id=12"]) {
      mocks.requestDjango.mockResolvedValueOnce(backend(page));
      expect((await get(search)).status).toBe(502);
    }
  });
  it("rejects JSON __proto__ inherited-code errors with safe 502", async () => {
    const malicious = JSON.parse('{"__proto__":{"code":"class_analytics.changed"},"detail":"Class performance changed while loading. Please try again.","extra":true}');
    expect(Object.prototype.hasOwnProperty.call(malicious, "__proto__")).toBe(true);
    mocks.requestDjango.mockResolvedValueOnce(backend(malicious, 409));
    const response = await get();
    expect(response.status).toBe(502);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ detail: "SkillTrack returned an invalid response." });
    mocks.requestDjango.mockResolvedValueOnce(backend({ code: "class_analytics.changed",
      detail: "Class performance changed while loading. Please try again." }, 409));
    const valid = await get();
    expect(valid.status).toBe(409);
    expect(await valid.json()).toEqual({ code: "class_analytics.changed",
      detail: "Class performance changed while loading. Please try again." });
  });
  it.each([
    [400, invalid],
    [409, { code: "class_analytics.changed", detail: "Class performance changed while loading. Please try again." }],
    [413, { code: "class_analytics.limit_exceeded", detail: "This context exceeds the reporting limit of 2,000 retained recipients." }],
  ] as const)("preserves only fixed HTTP %s domain errors", async (status, error) => {
    mocks.requestDjango.mockResolvedValueOnce(backend(error, status));
    const response = await get();
    expect(response.status).toBe(status);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual(error);
    mocks.requestDjango.mockResolvedValueOnce(backend({ ...error, detail: "private database details" }, status));
    const malformed = await get();
    expect(malformed.status).toBe(502);
    expect(await malformed.json()).toEqual({ detail: "SkillTrack returned an invalid response." });
  });
  it.each([403, 404])("preserves generic HTTP %s without private upstream details", async (status) => {
    mocks.requestDjango.mockResolvedValueOnce(backend({ detail: "private identity" }, status));
    const response = await get();
    expect(response.status).toBe(status);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ detail: status === 403 ? "Forbidden." : "Not found." });
  });
  it("requires a session before contacting Django", async () => {
    mocks.readAuthCookies.mockResolvedValueOnce({});
    const response = await get();
    expect(response.status).toBe(401);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(mocks.requestDjango).not.toHaveBeenCalled();
  });
  it("refreshes once after 401, retries identical query, and replaces cookies", async () => {
    mocks.requestDjango.mockResolvedValueOnce(backend(null, 401))
      .mockResolvedValueOnce(backend({ access: "new-access", refresh: "new-refresh" }))
      .mockResolvedValueOnce(backend(page));
    const response = await get();
    expect(response.status).toBe(200);
    expect(mocks.requestDjango).toHaveBeenCalledTimes(3);
    expect(mocks.requestDjango).toHaveBeenNthCalledWith(2, "/api/auth/refresh/", { method: "POST", body: { refresh: "test-refresh" } });
    expect(mocks.requestDjango).toHaveBeenNthCalledWith(3, "/api/assessments/class-analytics/contexts/?teaching_class_id=12",
      { method: "GET", body: undefined, accessToken: "new-access" });
    expect(mocks.replaceRefreshedCookies).toHaveBeenCalledWith(response, "new-access", "new-refresh");
    expect(JSON.stringify(await response.json())).not.toContain("new-access");
  });
  it("refreshes missing access and clears cookies on another 401 without looping", async () => {
    mocks.readAuthCookies.mockResolvedValueOnce({ refresh: "test-refresh" });
    mocks.requestDjango.mockResolvedValueOnce(backend({ access: "new-access" })).mockResolvedValueOnce(backend(null, 401));
    expect((await get()).status).toBe(401);
    expect(mocks.requestDjango).toHaveBeenCalledTimes(2);
    expect(mocks.clearAuthCookies).toHaveBeenCalledOnce();
  });
  it.each([[401, 401], [503, 503], [200, 502]])("handles refresh HTTP %s safely as %s", async (status, expected) => {
    mocks.requestDjango.mockResolvedValueOnce(backend(null, 401)).mockResolvedValueOnce(backend({ detail: "private refresh failure" }, status));
    const response = await get();
    expect(response.status).toBe(expected);
    expect(mocks.requestDjango).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(await response.json())).not.toContain("private");
  });
  it.each([backend({ detail: "private server" }, 500), { ...backend(null, 503), failure: "network" }])(
    "returns safe no-store 503 on upstream unavailability", async (data) => {
      mocks.requestDjango.mockResolvedValueOnce(data);
      const response = await get();
      expect(response.status).toBe(503);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(await response.json()).toEqual({ detail: "SkillTrack is temporarily unavailable. Please try again." });
    },
  );
  it("exports GET only; other methods use Next.js rejection", () => expect(Object.keys(route)).toEqual(["GET"]));
});
