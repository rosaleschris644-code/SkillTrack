import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ readAuthCookies: vi.fn(), requestDjango: vi.fn(),
  clearAuthCookies: vi.fn(), replaceRefreshedCookies: vi.fn() }));
vi.mock("@/lib/auth/backend", () => ({ requestDjango: mocks.requestDjango }));
vi.mock("@/lib/auth/cookies", () => ({ readAuthCookies: mocks.readAuthCookies,
  clearAuthCookies: mocks.clearAuthCookies, replaceRefreshedCookies: mocks.replaceRefreshedCookies }));
import * as route from "./route";

const context = { id: 8, assessment: { id: 9, title: "Assessment", status: "ARCHIVED" }, teaching_class_id: 12,
  academic_year: { id: 1, name: "Year" }, section: { id: 2, name: "Section" }, grade_level: { id: 3, name: "Grade" },
  subject: { id: 4, name: "Subject" }, roster_reference_date: "2026-10-14", created_at: "2026-10-14T00:00:00Z" };
const performance = { as_of: "2026-10-14", context, assigned_recipients: 1, submitted_recipients: 1,
  eligible_scored_recipients: 1, has_eligible_results: true,
  skill_performance: [{ skill_id: 1, skill_name: "Arithmetic", earned: 3, possible: 5, percentage: 60, level: "Developing" }] };
const backend = (data: unknown, status = 200) => ({ ok: status < 400, status, data });
const get = (contextId = "8", search = "") => route.GET(new Request(`http://localhost/api/assessments/class-analytics/contexts/${contextId}/performance${search}`),
  { params: Promise.resolve({ contextId }) });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.readAuthCookies.mockResolvedValue({ access: "test-access", refresh: "test-refresh" });
  mocks.clearAuthCookies.mockImplementation((response: Response) => response);
  mocks.replaceRefreshedCookies.mockImplementation((response: Response) => response);
});

describe("class skill performance BFF", () => {
  it("returns the exact selected context from a canonical trailing-slash Django URL", async () => {
    mocks.requestDjango.mockResolvedValueOnce(backend(performance));
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual(performance);
    expect(mocks.requestDjango).toHaveBeenCalledExactlyOnceWith("/api/assessments/class-analytics/contexts/8/performance/",
      { method: "GET", body: undefined, accessToken: "test-access" });
  });
  it.each(["0", "-1", "1.5", "1e3", "08", "nope", "9007199254740992", "8/../../results"])(
    "rejects malformed context ID %s before Django", async (id) => {
      const response = await get(id);
      expect(response.status).toBe(404);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(await response.json()).toEqual({ detail: "Not found." });
      expect(mocks.requestDjango).not.toHaveBeenCalled();
    },
  );
  it("forwards unexpected query parameters rather than silently removing them", async () => {
    const error = { code: "class_analytics.invalid_request", detail: "Provide a teaching class and valid pagination parameters." };
    mocks.requestDjango.mockResolvedValueOnce(backend(error, 400));
    const response = await get("8", "?extra=1&extra=2");
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual(error);
    expect(mocks.requestDjango).toHaveBeenCalledExactlyOnceWith("/api/assessments/class-analytics/contexts/8/performance/?extra=1&extra=2",
      { method: "GET", body: undefined, accessToken: "test-access" });
  });
  it.each([201, 202, 204])("rejects unexpected success HTTP %s", async (status) => {
    mocks.requestDjango.mockResolvedValueOnce(backend(performance, status));
    expect((await get()).status).toBe(502);
  });
  it.each([null, { ...performance, context: { ...context, id: 9 } }, { ...performance, answers: ["private"] }])(
    "fails closed on malformed or mismatched success %j", async (data) => {
      mocks.requestDjango.mockResolvedValueOnce(backend(data));
      const response = await get();
      expect(response.status).toBe(502);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(await response.json()).toEqual({ detail: "SkillTrack returned an invalid response." });
    },
  );
  it("does not truncate a 2001-skill response", async () => {
    const value = { ...performance, skill_performance: Array.from({ length: 2001 }, (_, i) => ({ ...performance.skill_performance[0], skill_id: i + 1 })) };
    mocks.requestDjango.mockResolvedValueOnce(backend(value));
    expect(await (await get()).json()).toEqual(value);
  });
  it.each([
    [400, "class_analytics.invalid_request", "Provide a teaching class and valid pagination parameters."],
    [409, "class_analytics.changed", "Class performance changed while loading. Please try again."],
    [413, "class_analytics.limit_exceeded", "This context exceeds the reporting limit of 2,000 retained recipients."],
  ] as const)("preserves exact HTTP %s errors but rejects private or extra fields", async (status, code, detail) => {
    mocks.requestDjango.mockResolvedValueOnce(backend({ code, detail }, status));
    const response = await get();
    expect(response.status).toBe(status);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ code, detail });
    for (const data of [{ code, detail: "private query" }, { code, detail, token: "private" }, { code: "unknown", detail }]) {
      mocks.requestDjango.mockResolvedValueOnce(backend(data, status));
      const invalid = await get();
      expect(invalid.status).toBe(502);
      expect(await invalid.json()).toEqual({ detail: "SkillTrack returned an invalid response." });
    }
  });
  it.each([403, 404])("returns generic HTTP %s without academic details", async (status) => {
    mocks.requestDjango.mockResolvedValueOnce(backend({ detail: "private learner" }, status));
    const response = await get();
    expect(response.status).toBe(status);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ detail: status === 403 ? "Forbidden." : "Not found." });
  });
  it("requires a session and does not contact Django anonymously", async () => {
    mocks.readAuthCookies.mockResolvedValueOnce({});
    const response = await get();
    expect(response.status).toBe(401);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(mocks.requestDjango).not.toHaveBeenCalled();
  });
  it("refreshes once and retries the same context without exposing tokens", async () => {
    mocks.requestDjango.mockResolvedValueOnce(backend(null, 401))
      .mockResolvedValueOnce(backend({ access: "new-access", refresh: "new-refresh" }))
      .mockResolvedValueOnce(backend(performance));
    const response = await get();
    expect(response.status).toBe(200);
    expect(mocks.requestDjango).toHaveBeenCalledTimes(3);
    expect(mocks.requestDjango).toHaveBeenNthCalledWith(3, "/api/assessments/class-analytics/contexts/8/performance/",
      { method: "GET", body: undefined, accessToken: "new-access" });
    expect(mocks.replaceRefreshedCookies).toHaveBeenCalledWith(response, "new-access", "new-refresh");
    expect(JSON.stringify(await response.json())).not.toContain("new-access");
  });
  it("does not loop when refreshed credentials are rejected", async () => {
    mocks.requestDjango.mockResolvedValueOnce(backend(null, 401)).mockResolvedValueOnce(backend({ access: "new-access" }))
      .mockResolvedValueOnce(backend({ detail: "private" }, 401));
    expect((await get()).status).toBe(401);
    expect(mocks.requestDjango).toHaveBeenCalledTimes(3);
    expect(mocks.clearAuthCookies).toHaveBeenCalledOnce();
  });
  it.each([backend({ detail: "private server" }, 500), { ...backend(null, 503), failure: "network" }])(
    "returns no-store safe 503 for server/network failure", async (data) => {
      mocks.requestDjango.mockResolvedValueOnce(data);
      const response = await get();
      expect(response.status).toBe(503);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(await response.json()).toEqual({ detail: "SkillTrack is temporarily unavailable. Please try again." });
    },
  );
  it("exports GET only; other methods use Next.js rejection", () => expect(Object.keys(route)).toEqual(["GET"]));
});
