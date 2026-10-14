import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ readAuthCookies: vi.fn(), requestDjango: vi.fn(),
  clearAuthCookies: vi.fn(), replaceRefreshedCookies: vi.fn() }));
vi.mock("@/lib/auth/backend", () => ({ requestDjango: mocks.requestDjango }));
vi.mock("@/lib/auth/cookies", () => ({ readAuthCookies: mocks.readAuthCookies,
  clearAuthCookies: mocks.clearAuthCookies, replaceRefreshedCookies: mocks.replaceRefreshedCookies }));
import * as route from "./route";

const context = { id: 8, assessment: { id: 9, title: "Arithmetic", status: "ARCHIVED" }, teaching_class_id: 12,
  academic_year: { id: 1, name: "Year" }, section: { id: 2, name: "Section" }, grade_level: { id: 3, name: "Grade" },
  subject: { id: 4, name: "Subject" }, roster_reference_date: "2026-10-14", created_at: "2026-10-14T00:00:00Z" };
const item = { context, assigned_recipients: 2, submitted_recipients: 1, eligible_scored_recipients: 1,
  skill_state: "AVAILABLE", skill_performance: { earned: 3, possible: 5, percentage: 60, level: "Developing" } };
const page = { as_of: "2026-10-15T08:30:00.123456+08:00", page: 1, page_size: 25, total: 1, skill_id: 7,
  calculation_mode: "RETROSPECTIVE_CURRENT_RESULTS", ordering: "CREATED_AT_ASC_ID_ASC", results: [item] };
const backend = (data: unknown, status = 200) => ({ ok: status < 400, status, data });
const defaultSearch = "?teaching_class_id=12&skill_id=7";
const get = (search = defaultSearch) => route.GET(new Request(`http://localhost/api/assessments/class-analytics/history${search}`));
const invalid = { code: "class_analytics.invalid_request", detail: "Provide a teaching class and valid pagination parameters." };
const invalidResponse = { detail: "SkillTrack returned an invalid response." };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.readAuthCookies.mockResolvedValue({ access: "test-access", refresh: "test-refresh" });
  mocks.clearAuthCookies.mockImplementation((response: Response) => response);
  mocks.replaceRefreshedCookies.mockImplementation((response: Response) => response);
});

describe("teacher class skill history BFF", () => {
  it("forwards authenticated canonical Django URL and returns strict data with no-store", async () => {
    mocks.requestDjango.mockResolvedValueOnce(backend(page));
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual(page);
    expect(mocks.requestDjango).toHaveBeenCalledExactlyOnceWith(`/api/assessments/class-analytics/history/${defaultSearch}`,
      { method: "GET", body: undefined, accessToken: "test-access" });
  });
  it("accepts leading zeros and maximum pagination, preserving raw order/encoding", async () => {
    const search = "?skill_id=%30%30%37&teaching_class_id=0012&page=9&page_size=50";
    const data = { ...page, page: 9, page_size: 50, results: [] };
    mocks.requestDjango.mockResolvedValueOnce(backend(data));
    expect(await (await get(search)).json()).toEqual(data);
    expect(mocks.requestDjango).toHaveBeenCalledExactlyOnceWith(`/api/assessments/class-analytics/history/${search}`,
      { method: "GET", body: undefined, accessToken: "test-access" });
  });
  it.each(["", "?teaching_class_id=12", "?skill_id=7", "?teaching_class_id=12&skill_id=7&skill_id=7",
    "?teaching_class_id=12&teaching_class_id=12&skill_id=7", "?teaching_class_id=12&skill_id=0",
    "?teaching_class_id=12&skill_id=%2B7", "?teaching_class_id=12&skill_id=9007199254740992",
    "?teaching_class_id=12&skill_id=00000000000000007", "?teaching_class_id=12&skill_id=7&page=1&page=2",
    "?teaching_class_id=12&skill_id=7&page_size=51", "?teaching_class_id=12&skill_id=7&extra=1&extra=2"])(
    "preserves invalid complete raw query %s for Django's fixed 400", async (search) => {
      mocks.requestDjango.mockResolvedValueOnce(backend(invalid, 400));
      const response = await get(search);
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual(invalid);
      expect(mocks.requestDjango).toHaveBeenCalledExactlyOnceWith(`/api/assessments/class-analytics/history/${search}`,
        { method: "GET", body: undefined, accessToken: "test-access" });
    },
  );
  it.each(["", "?teaching_class_id=12", "?skill_id=7", "?teaching_class_id=12&skill_id=7&skill_id=7",
    "?teaching_class_id=12&skill_id=0", "?teaching_class_id=12&skill_id=9007199254740992",
    "?teaching_class_id=12&skill_id=00000000000000007"])("fails closed on unbound HTTP 200 for %s", async (search) => {
    mocks.requestDjango.mockResolvedValueOnce(backend(page));
    const response = await get(search);
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual(invalidResponse);
  });
  it.each(["NO_ELIGIBLE_RESULTS", "SKILL_NOT_COVERED", "PERFORMANCE_UNAVAILABLE", "AVAILABLE"])("preserves %s without inventing scores", async (skill_state) => {
    const row = { ...item, skill_state, eligible_scored_recipients: skill_state === "NO_ELIGIBLE_RESULTS" ? 0 : 1,
      skill_performance: skill_state === "AVAILABLE" ? item.skill_performance : null };
    const data = { ...page, results: [row] };
    mocks.requestDjango.mockResolvedValueOnce(backend(data));
    const response = await get();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(data);
  });
  it.each([null, { ...page, skill_id: 8 }, { ...page, as_of: "2026-10-14" }, { ...page, as_of: "2026-10-14T00:00:00" },
    { ...page, calculation_mode: "FROZEN" }, { ...page, ordering: "LATEST_FIRST" }, { ...page, student: "private" },
    { ...page, results: [{ ...item, context: { ...context, teaching_class_id: 13 } }] },
    { ...page, results: [{ ...item, answers: ["private"] }] },
    { ...page, results: [{ ...item, context: { ...context, assessment: { ...context.assessment, correct_answer: "private" } } }] }])(
    "rejects malformed/private/unbound response %j", async (data) => {
      mocks.requestDjango.mockResolvedValueOnce(backend(data));
      const response = await get();
      expect(response.status).toBe(502);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(await response.json()).toEqual(invalidResponse);
    },
  );
  it.each([201, 202, 204])("rejects unexpected success HTTP %s", async (status) => {
    mocks.requestDjango.mockResolvedValueOnce(backend(page, status));
    expect((await get()).status).toBe(502);
  });
  it.each([
    [400, invalid],
    [409, { code: "class_analytics.changed", detail: "Class performance changed while loading. Please try again." }],
    [413, { code: "class_analytics.limit_exceeded", detail: "This context exceeds the reporting limit of 2,000 retained recipients." }],
  ] as const)("passes only exact fixed HTTP %s errors", async (status, error) => {
    mocks.requestDjango.mockResolvedValueOnce(backend(error, status));
    const response = await get();
    expect(response.status).toBe(status);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual(error);
    for (const data of [{ ...error, detail: "private database details" }, { ...error, token: "private" },
      { ...error, extra: true }, { ...error, code: "unknown" }]) {
      mocks.requestDjango.mockResolvedValueOnce(backend(data, status));
      const invalid = await get();
      expect(invalid.status).toBe(502);
      expect(await invalid.json()).toEqual(invalidResponse);
    }
  });
  it("rejects JSON prototype pollution/inherited-code patterns", async () => {
    const malicious = JSON.parse('{"__proto__":{"code":"class_analytics.changed"},"detail":"Class performance changed while loading. Please try again.","extra":true}');
    mocks.requestDjango.mockResolvedValueOnce(backend(malicious, 409));
    const response = await get();
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual(invalidResponse);
  });
  it("rejects extra own __proto__ even with valid own code/detail", async () => {
    const malicious = JSON.parse('{"code":"class_analytics.changed","detail":"Class performance changed while loading. Please try again.","__proto__":{"extra":true}}');
    expect(Object.keys(malicious)).toEqual(["code", "detail", "__proto__"]);
    mocks.requestDjango.mockResolvedValueOnce(backend(malicious, 409));
    const response = await get();
    expect(response.status).toBe(502);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual(invalidResponse);
  });
  it.each([403, 404])("preserves generic HTTP %s without identity details", async (status) => {
    mocks.requestDjango.mockResolvedValueOnce(backend({ detail: "private learner" }, status));
    const response = await get();
    expect(response.status).toBe(status);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ detail: status === 403 ? "Forbidden." : "Not found." });
  });
  it("requires session without anonymous upstream request", async () => {
    mocks.readAuthCookies.mockResolvedValueOnce({});
    const response = await get();
    expect(response.status).toBe(401);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ detail: "Authentication required." });
    expect(mocks.requestDjango).not.toHaveBeenCalled();
  });
  it("refreshes once and retries the identical raw query without exposing tokens", async () => {
    const search = "?skill_id=007&teaching_class_id=0012&page=2";
    mocks.requestDjango.mockResolvedValueOnce(backend(null, 401))
      .mockResolvedValueOnce(backend({ access: "new-access", refresh: "new-refresh" })).mockResolvedValueOnce(backend(page));
    const response = await get(search);
    expect(response.status).toBe(200);
    expect(mocks.requestDjango).toHaveBeenCalledTimes(3);
    expect(mocks.requestDjango).toHaveBeenNthCalledWith(2, "/api/auth/refresh/", { method: "POST", body: { refresh: "test-refresh" } });
    expect(mocks.requestDjango).toHaveBeenNthCalledWith(3, `/api/assessments/class-analytics/history/${search}`,
      { method: "GET", body: undefined, accessToken: "new-access" });
    expect(mocks.replaceRefreshedCookies).toHaveBeenCalledWith(response, "new-access", "new-refresh");
    expect(await response.json()).toEqual(page);
  });
  it("refreshes missing access and rejects repeated 401 without looping", async () => {
    mocks.readAuthCookies.mockResolvedValueOnce({ refresh: "test-refresh" });
    mocks.requestDjango.mockResolvedValueOnce(backend({ access: "new-access" })).mockResolvedValueOnce(backend(null, 401));
    expect((await get()).status).toBe(401);
    expect(mocks.requestDjango).toHaveBeenCalledTimes(2);
    expect(mocks.clearAuthCookies).toHaveBeenCalledOnce();
  });
  it.each([[401, 401], [403, 401], [503, 503], [200, 502]])("handles refresh HTTP %s as safe %s", async (status, expected) => {
    mocks.requestDjango.mockResolvedValueOnce(backend(null, 401)).mockResolvedValueOnce(backend({ detail: "private refresh" }, status));
    const response = await get();
    expect(response.status).toBe(expected);
    expect(mocks.requestDjango).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(await response.json())).not.toContain("private");
  });
  it.each([backend({ detail: "private server" }, 500), { ...backend(null, 503), failure: "network" }])("returns safe unavailable response", async (data) => {
    mocks.requestDjango.mockResolvedValueOnce(data);
    const response = await get();
    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ detail: "SkillTrack is temporarily unavailable. Please try again." });
  });
  it("exports GET only, with other methods rejected by Next.js", () => expect(Object.keys(route)).toEqual(["GET"]));
});
