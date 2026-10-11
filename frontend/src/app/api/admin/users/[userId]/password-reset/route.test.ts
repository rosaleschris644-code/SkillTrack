import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ readAuthCookies: vi.fn(), requestDjango: vi.fn() }));
vi.mock("@/lib/auth/backend", () => ({ requestDjango: (...args: unknown[]) => mocks.requestDjango(...args) }));
vi.mock("@/lib/auth/cookies", () => ({
  clearAuthCookies: (response: Response) => response,
  readAuthCookies: () => mocks.readAuthCookies(),
  replaceRefreshedCookies: (response: Response) => response,
}));

import * as route from "@/app/api/admin/users/[userId]/password-reset/route";

function post(body: unknown = {}, origin?: string) {
  return new Request("http://localhost/api/admin/users/17/password-reset", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(origin ? { Origin: origin } : {}) },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  mocks.readAuthCookies.mockResolvedValue({ access: "admin-token", refresh: undefined });
  mocks.requestDjango.mockReset();
});

describe("Admin password reset BFF", () => {
  it("forwards empty request with Admin session and strictly parses expiry", async () => {
    const data = { expires_at: "2026-10-11T12:00:00+08:00" };
    mocks.requestDjango.mockResolvedValueOnce({ ok: true, status: 201, data });
    const response = await route.POST(post(), { params: Promise.resolve({ userId: "17" }) });
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual(data);
    expect(mocks.requestDjango).toHaveBeenCalledWith("/api/auth/admin/users/17/password-reset/", {
      method: "POST", body: {}, accessToken: "admin-token",
    });
  });

  it("rejects invalid IDs, nonempty bodies, and cross-origin requests locally", async () => {
    expect((await route.POST(post(), { params: Promise.resolve({ userId: "0" }) })).status).toBe(404);
    expect((await route.POST(post({ token: "x" }), { params: Promise.resolve({ userId: "17" }) })).status).toBe(400);
    expect((await route.POST(post({}, "https://evil.example"), { params: Promise.resolve({ userId: "17" }) })).status).toBe(403);
    expect(mocks.requestDjango).not.toHaveBeenCalled();
  });

  it("rejects malformed upstream success", async () => {
    mocks.requestDjango.mockResolvedValueOnce({ ok: true, status: 201, data: { expires_at: "invalid", token: "secret" } });
    const response = await route.POST(post(), { params: Promise.resolve({ userId: "17" }) });
    expect(response.status).toBe(502);
    expect(JSON.stringify(await response.json())).not.toContain("secret");
  });
});
