import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  cookies: vi.fn(),
  django: vi.fn(),
  replaceCookies: vi.fn(),
  clearCookies: vi.fn(),
}));
vi.mock("@/lib/auth/cookies", () => ({ readAuthCookies: mocks.cookies,
  replaceRefreshedCookies: mocks.replaceCookies, clearAuthCookies: mocks.clearCookies }));
vi.mock("@/lib/auth/backend", () => ({ requestDjango: mocks.django }));
import * as route from "./route";

const data = { status: "ONLINE", checked_at: "2026-12-11T14:00:00Z", valid_for_seconds: 120 };

beforeEach(() => {
  mocks.cookies.mockReset().mockResolvedValue({ access: "fictional-access" });
  mocks.django.mockReset();
  mocks.replaceCookies.mockReset();
  mocks.clearCookies.mockReset();
});

afterEach(() => vi.unstubAllGlobals());

describe("Teacher availability BFF", () => {
  it("forwards only the dedicated read and valid no-store metadata", async () => {
    mocks.django.mockResolvedValue({ ok: true, status: 200, data });
    const response = await route.GET();
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual(data);
    expect(mocks.django).toHaveBeenCalledExactlyOnceWith("/api/system/ai-availability/", {
      method: "GET", accessToken: "fictional-access", acceptsJsonMediaType: expect.any(Function),
    });
    expect(Object.keys(route)).toEqual(["GET"]);
  });

  it("requires authentication and preserves role denial", async () => {
    mocks.cookies.mockResolvedValueOnce({});
    expect((await route.GET()).status).toBe(401);
    expect(mocks.django).not.toHaveBeenCalled();
    mocks.django.mockResolvedValue({ ok: false, status: 403 });
    expect((await route.GET()).status).toBe(403);
  });

  it("leaves renewal to the session owner when only a refresh credential exists", async () => {
    mocks.cookies.mockResolvedValue({ refresh: "fictional-refresh" });
    const response = await route.GET();
    expect(response.status).toBe(401);
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(mocks.django).not.toHaveBeenCalled();
  });

  it("keeps consecutive expired-access reads passive even with a usable refresh credential", async () => {
    mocks.cookies.mockResolvedValue({ access: "fictional-expired", refresh: "fictional-refresh" });
    mocks.django.mockResolvedValue({ ok: false, status: 401, data: { detail: "fictional diagnostic" } });
    const responses = await Promise.all([route.GET(), route.GET()]);
    for (const response of responses) {
      expect(response.status).toBe(401);
      expect(response.headers.getSetCookie()).toEqual([]);
      expect(response.headers.get("cache-control")).toBe("no-store");
    }
    expect(mocks.django.mock.calls).toEqual(Array.from({ length: 2 }, () => [
      "/api/system/ai-availability/",
      { method: "GET", accessToken: "fictional-expired", acceptsJsonMediaType: expect.any(Function) },
    ]));
    expect(mocks.replaceCookies).not.toHaveBeenCalled();
    expect(mocks.clearCookies).not.toHaveBeenCalled();
  });

  it.each([[400, 502], [401, 401], [403, 403], [404, 404], [429, 429], [500, 503], [503, 503]])(
    "constructs a generic response for upstream %s", async (upstream, expected) => {
      mocks.django.mockResolvedValue({ ok: false, status: upstream, data: { detail: "fictional diagnostic" } });
      const response = await route.GET();
      expect(response.status).toBe(expected);
      expect(response.headers.getSetCookie()).toEqual([]);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(await response.text()).not.toContain("fictional diagnostic");
    },
  );

  it("constructs a generic unavailable response when the transport fails", async () => {
    mocks.django.mockResolvedValue({ ok: false, status: 503, data: null, failure: "network" });
    const response = await route.GET();
    expect(response.status).toBe(503);
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({ detail: "AI service status is temporarily unavailable." });
  });

  it.each([[201, data], [200, null], [200, { ...data, providers: ["fictional"] }]])(
    "rejects non-contract success %s with safe wording", async (status, payload) => {
      mocks.django.mockResolvedValue({ ok: true, status, data: payload });
      const response = await route.GET();
      expect(response.status).toBe(502);
      expect(response.headers.getSetCookie()).toEqual([]);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(await response.text()).not.toContain("fictional");
    },
  );
});

describe("availability media type at the real Django response boundary", () => {
  const cases = [
    ["application/json", 200],
    ["application/json; charset=utf-8", 200],
    ["Application/JSON; Charset=UTF-8", 200],
    ["application/vnd.skilltrack.availability+json", 200],
    ['application/vnd.skilltrack.availability+json; profile="a,b;c"; charset="utf-8"', 200],
    ["application/jsonp", 502],
    ['text/plain; note="application/json"', 502],
    ["text/plain", 502],
    ["text/html", 502],
    [null, 502],
    ["application/", 502],
    ["application/+json", 502],
    ["application/vendor+json-report", 502],
    ["application/json, application/json", 502],
    ["application/json; charset=", 502],
  ] as const;

  it.each(cases)("returns the expected status for %s", async (contentType, expected) => {
    const { requestDjango } = await vi.importActual<typeof import("@/lib/auth/backend")>("@/lib/auth/backend");
    mocks.django.mockImplementation(requestDjango);
    const upstream = new Response(new TextEncoder().encode(JSON.stringify(data)), {
      headers: {
        ...(contentType === null ? {} : { "Content-Type": contentType }),
        "Set-Cookie": "fictional=upstream",
        "X-Fictional-Diagnostic": "fixture diagnostic marker",
      },
    });
    const decode = vi.spyOn(upstream, "json");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(upstream));

    const response = await route.GET();

    expect(response.status).toBe(expected);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(response.headers.has("x-fictional-diagnostic")).toBe(false);
    if (expected === 200) {
      expect(decode).toHaveBeenCalledOnce();
      await expect(response.json()).resolves.toEqual(data);
    } else {
      expect(decode).not.toHaveBeenCalled();
      await expect(response.json()).resolves.toEqual({ detail: "AI service status returned an invalid response." });
    }
  });
});
