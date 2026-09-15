import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  readAuthCookies: vi.fn(),
  requestDjango: vi.fn(),
}));

vi.mock("@/lib/auth/backend", () => ({
  requestDjango: (...args: unknown[]) => mocks.requestDjango(...args),
}));

vi.mock("@/lib/auth/cookies", () => ({
  clearAuthCookies: (response: Response) => response,
  readAuthCookies: () => mocks.readAuthCookies(),
  replaceRefreshedCookies: (response: Response) => response,
}));

import * as setupTokenRoute from "@/app/api/admin/users/[userId]/setup-token/route";

const ISSUE_RECORD = {
  token: "one-time-setup-token",
  expires_at: "2026-09-16T08:30:00Z",
} as const;

function postRequest(body: unknown = {}) {
  return new Request("http://localhost/api/admin/users/17/setup-token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  mocks.readAuthCookies.mockReset();
  mocks.requestDjango.mockReset();
  mocks.readAuthCookies.mockResolvedValue({
    access: "admin-access-token",
    refresh: undefined,
  });
});

describe("POST /api/admin/users/[userId]/setup-token", () => {
  it("forwards the exact authenticated Django path with an empty body", async () => {
    mocks.requestDjango.mockResolvedValueOnce({
      ok: true,
      status: 201,
      data: { ...ISSUE_RECORD, username: "not-returned" },
    });

    const response = await setupTokenRoute.POST(postRequest({}), {
      params: Promise.resolve({ userId: "17" }),
    });

    expect(mocks.requestDjango).toHaveBeenCalledWith(
      "/api/auth/admin/users/17/setup-token/",
      {
        method: "POST",
        body: {},
        accessToken: "admin-access-token",
      },
    );
    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toEqual(ISSUE_RECORD);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it.each([
    { ignored: "x" },
    { purpose: "ACCOUNT_SETUP" },
  ])("rejects a non-empty object locally", async (body) => {
    const response = await setupTokenRoute.POST(postRequest(body), {
      params: Promise.resolve({ userId: "17" }),
    });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      non_field_errors: ["This request has unknown fields."],
    });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(mocks.readAuthCookies).not.toHaveBeenCalled();
    expect(mocks.requestDjango).not.toHaveBeenCalled();
  });

  it.each(["0", "-1", "bad", "9007199254740992"])(
    "returns a local generic 404 for invalid id %s",
    async (userId) => {
      const response = await setupTokenRoute.POST(postRequest(), {
        params: Promise.resolve({ userId }),
      });

      expect(response.status).toBe(404);
      await expect(response.json()).resolves.toEqual({ detail: "Not found." });
      expect(mocks.requestDjango).not.toHaveBeenCalled();
    },
  );

  it("requires a JSON object body before contacting Django", async () => {
    const response = await setupTokenRoute.POST(
      new Request("http://localhost/api/admin/users/17/setup-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "[]",
      }),
      { params: Promise.resolve({ userId: "17" }) },
    );

    expect(response.status).toBe(400);
    expect(mocks.requestDjango).not.toHaveBeenCalled();
  });

  it("passes through a safe backend 400 validation body", async () => {
    mocks.requestDjango.mockResolvedValueOnce({
      ok: false,
      status: 400,
      data: { non_field_errors: ["The account is not eligible."] },
    });

    const response = await setupTokenRoute.POST(postRequest(), {
      params: Promise.resolve({ userId: "17" }) },
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      non_field_errors: ["The account is not eligible."],
    });
  });

  it("keeps backend 404 and 5xx responses generic", async () => {
    mocks.requestDjango
      .mockResolvedValueOnce({ ok: false, status: 404, data: { detail: "x" } })
      .mockResolvedValueOnce({ ok: false, status: 500, data: { detail: "x" } });

    const notFound = await setupTokenRoute.POST(postRequest(), {
      params: Promise.resolve({ userId: "17" }) },
    );
    const unavailable = await setupTokenRoute.POST(postRequest(), {
      params: Promise.resolve({ userId: "17" }) },
    );

    expect(notFound.status).toBe(404);
    await expect(notFound.json()).resolves.toEqual({ detail: "Not found." });
    expect(unavailable.status).toBe(503);
    await expect(unavailable.json()).resolves.toEqual({
      detail: "SkillTrack is temporarily unavailable. Please try again.",
    });
  });

  it("retains the shared auth refresh flow", async () => {
    mocks.readAuthCookies.mockResolvedValueOnce({
      access: undefined,
      refresh: "refresh-token",
    });
    mocks.requestDjango
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: { access: "new-access-token" },
      })
      .mockResolvedValueOnce({ ok: true, status: 201, data: ISSUE_RECORD });

    const response = await setupTokenRoute.POST(postRequest(), {
      params: Promise.resolve({ userId: "17" }) },
    );

    expect(response.status).toBe(201);
    expect(mocks.requestDjango).toHaveBeenNthCalledWith(
      1,
      "/api/auth/refresh/",
      { method: "POST", body: { refresh: "refresh-token" } },
    );
    expect(mocks.requestDjango).toHaveBeenNthCalledWith(
      2,
      "/api/auth/admin/users/17/setup-token/",
      { method: "POST", body: {}, accessToken: "new-access-token" },
    );
  });

  it("exports POST only", () => {
    expect((setupTokenRoute as Record<string, unknown>).GET).toBeUndefined();
    expect((setupTokenRoute as Record<string, unknown>).PUT).toBeUndefined();
    expect((setupTokenRoute as Record<string, unknown>).PATCH).toBeUndefined();
    expect((setupTokenRoute as Record<string, unknown>).DELETE).toBeUndefined();
  });
});
