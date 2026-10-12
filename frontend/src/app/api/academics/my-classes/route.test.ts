import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  readAuthCookies: vi.fn(), requestDjango: vi.fn(), clearAuthCookies: vi.fn(), replaceRefreshedCookies: vi.fn(),
}));
vi.mock("@/lib/auth/backend", () => ({ requestDjango: mocks.requestDjango }));
vi.mock("@/lib/auth/cookies", () => ({
  readAuthCookies: mocks.readAuthCookies,
  clearAuthCookies: mocks.clearAuthCookies,
  replaceRefreshedCookies: mocks.replaceRefreshedCookies,
}));

import * as classesRoute from "@/app/api/academics/my-classes/route";
import * as rosterRoute from "@/app/api/academics/my-classes/[teachingClassId]/roster/route";
import { classesPage, rosterPage } from "@/lib/academics/teacher-my-classes.test-fixtures";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.readAuthCookies.mockResolvedValue({ access: "access-test", refresh: "refresh-test" });
  mocks.clearAuthCookies.mockImplementation((response: Response) => response);
  mocks.replaceRefreshedCookies.mockImplementation((response: Response) => response);
});
const backend = (data: unknown, status = 200) => ({ ok: status < 400, status, data });

describe("Teacher My Classes GET-only BFF integration", () => {
  for (const [name, path, fixture, get] of [
    ["classes", "/api/academics/my-classes/", classesPage,
      (query = "") => classesRoute.GET(new Request(`http://localhost/api/academics/my-classes${query}`))],
    ["roster", "/api/academics/my-classes/18/roster/", rosterPage,
      (query = "") => rosterRoute.GET(new Request(`http://localhost/api/academics/my-classes/18/roster${query}`),
        { params: Promise.resolve({ teachingClassId: "18" }) })],
  ] as const) {
    describe(name, () => {
      it("forwards the exact authorized backend path and strictly parsed page", async () => {
        mocks.requestDjango.mockResolvedValueOnce(backend(fixture));
        const response = await get();
        expect(response.status).toBe(200);
        expect(response.headers.get("Cache-Control")).toBe("no-store");
        expect(await response.json()).toEqual(fixture);
        expect(mocks.requestDjango).toHaveBeenCalledExactlyOnceWith(path, { method: "GET", accessToken: "access-test" });
      });
      it("forwards a valid maximum-size page unchanged", async () => {
        const page = { ...fixture, page: 2, page_size: 50, results: [] };
        mocks.requestDjango.mockResolvedValueOnce(backend(page));
        const response = await get("?page=2&page_size=50");
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual(page);
        expect(mocks.requestDjango).toHaveBeenCalledWith(`${path}?page=2&page_size=50`, { method: "GET", accessToken: "access-test" });
      });
      it.each(["?page=0", "?page_size=51", "?page=1&page=2", "?page_size=25&page_size=50", "?page_size=", "?teacher_id=99&as_of=2026-01-01", "?page=%2B1", "?page=1.5", "?page=9007199254740992"])(
        "preserves query %s for authoritative backend validation", async (query) => {
          mocks.requestDjango.mockResolvedValueOnce(backend({ detail: "Invalid pagination parameters." }, 400));
          const response = await get(query);
          expect(response.status).toBe(400);
          expect(mocks.requestDjango).toHaveBeenCalledWith(`${path}${query}`, { method: "GET", accessToken: "access-test" });
          expect(await response.json()).toEqual({ detail: "Invalid pagination parameters." });
        },
      );
      it.each([403, 404])("preserves safe HTTP %s without backend internals", async (status) => {
        mocks.requestDjango.mockResolvedValueOnce(backend({ detail: "PRIVATE record details" }, status));
        const response = await get();
        expect(response.status).toBe(status);
        expect(response.headers.get("Cache-Control")).toBe("no-store");
        expect(await response.json()).toEqual({ detail: status === 403 ? "Forbidden." : "Not found." });
      });
      it("requires authentication before any backend call", async () => {
        mocks.readAuthCookies.mockResolvedValueOnce({});
        expect((await get()).status).toBe(401);
        expect(mocks.requestDjango).not.toHaveBeenCalled();
      });
      it("refreshes once after 401 and retries the identical query/path", async () => {
        mocks.requestDjango.mockResolvedValueOnce(backend(null, 401))
          .mockResolvedValueOnce(backend({ access: "new-access", refresh: "new-refresh" }))
          .mockResolvedValueOnce(backend(fixture));
        const response = await get("?page=1&page_size=25");
        expect(response.status).toBe(200);
        expect(mocks.requestDjango).toHaveBeenCalledTimes(3);
        expect(mocks.requestDjango).toHaveBeenNthCalledWith(1, `${path}?page=1&page_size=25`, { method: "GET", accessToken: "access-test" });
        expect(mocks.requestDjango).toHaveBeenNthCalledWith(2, "/api/auth/refresh/", { method: "POST", body: { refresh: "refresh-test" } });
        expect(mocks.requestDjango).toHaveBeenNthCalledWith(3, `${path}?page=1&page_size=25`, { method: "GET", accessToken: "new-access" });
        expect(mocks.replaceRefreshedCookies).toHaveBeenCalledWith(response, "new-access", "new-refresh");
      });
      it("does not loop on another 401 after refresh", async () => {
        mocks.requestDjango.mockResolvedValueOnce(backend(null, 401))
          .mockResolvedValueOnce(backend({ access: "new-access" }))
          .mockResolvedValueOnce(backend({ detail: "PRIVATE" }, 401));
        expect((await get()).status).toBe(401);
        expect(mocks.requestDjango).toHaveBeenCalledTimes(3);
        expect(mocks.clearAuthCookies).toHaveBeenCalledOnce();
      });
      it("refreshes a missing access token before requesting the page", async () => {
        mocks.readAuthCookies.mockResolvedValueOnce({ refresh: "refresh-test" });
        mocks.requestDjango.mockResolvedValueOnce(backend({ access: "new-access" }))
          .mockResolvedValueOnce(backend(fixture));
        expect((await get()).status).toBe(200);
        expect(mocks.requestDjango).toHaveBeenCalledTimes(2);
        expect(mocks.requestDjango).toHaveBeenNthCalledWith(2, path, { method: "GET", accessToken: "new-access" });
      });
      it.each([[401, 401], [503, 503], [200, 502]])("handles refresh HTTP %s safely as %s", async (status, expected) => {
        mocks.requestDjango.mockResolvedValueOnce(backend(null, 401))
          .mockResolvedValueOnce(backend({ detail: "PRIVATE refresh failure" }, status));
        const response = await get();
        expect(response.status).toBe(expected);
        expect(mocks.requestDjango).toHaveBeenCalledTimes(2);
        expect(JSON.stringify(await response.json())).not.toContain("PRIVATE");
      });
      it.each([undefined, null, { ...fixture, extra: "PRIVATE" }])("returns safe 502 for malformed successful upstream data %j", async (data) => {
        mocks.requestDjango.mockResolvedValueOnce(backend(data));
        const response = await get();
        expect(response.status).toBe(502);
        expect(await response.json()).toEqual({ detail: "SkillTrack returned an invalid response." });
      });
      it("preserves unavailable-provider behavior without leaking details", async () => {
        mocks.requestDjango.mockResolvedValueOnce(backend({ detail: "PRIVATE server traceback" }, 500));
        const response = await get();
        expect(response.status).toBe(503);
        expect(await response.json()).toEqual({ detail: "SkillTrack is temporarily unavailable. Please try again." });
      });
      it("accepts an authorized empty page", async () => {
        const empty = { ...fixture, total: 0, results: [] };
        mocks.requestDjango.mockResolvedValueOnce(backend(empty));
        expect(await (await get()).json()).toEqual(empty);
      });
    });
  }
  it.each(["0", "-1", "1.5", "1e3", "01", "nope", "9007199254740992", "18/../../enrollments"])("rejects invalid class ID %s before forwarding", async (teachingClassId) => {
    const response = await rosterRoute.GET(new Request("http://localhost/api/academics/my-classes/invalid/roster"),
      { params: Promise.resolve({ teachingClassId }) });
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ detail: "Not found." });
    expect(mocks.requestDjango).not.toHaveBeenCalled();
  });
  it("rejects a mismatched upstream class rather than returning another roster", async () => {
    mocks.requestDjango.mockResolvedValueOnce(backend({ ...rosterPage, teaching_class: { ...rosterPage.teaching_class, id: 19 } }));
    const response = await rosterRoute.GET(new Request("http://localhost/api/academics/my-classes/18/roster"),
      { params: Promise.resolve({ teachingClassId: "18" }) });
    expect(response.status).toBe(502);
  });
  it("exports GET only; unsupported mutations use Next.js method rejection", () => {
    for (const route of [classesRoute, rosterRoute]) {
      expect(Object.keys(route)).toEqual(["GET"]);
    }
  });
});
