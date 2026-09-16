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

import * as emailRoute from "@/app/api/admin/users/[userId]/email/route";

const ADMIN_USER = {
  id: 17,
  username: "teacher-one",
  role: "TEACHER",
  is_active: true,
  first_name: "Terry",
  last_name: "Teacher",
  email: "teacher@example.com",
} as const;

function patchRequest(
  body: unknown,
  headers: Record<string, string> = {},
): Request {
  return new Request("http://localhost/api/admin/users/17/email", {
    method: "PATCH",
    headers: { "Content-Type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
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

describe("PATCH /api/admin/users/[userId]/email", () => {
  it.each(["teacher@example.com", ""])(
    "forwards the exact Django path and email value %#",
    async (email) => {
      mocks.requestDjango.mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: { ...ADMIN_USER, email },
      });

      const response = await emailRoute.PATCH(patchRequest({ email }), {
        params: Promise.resolve({ userId: "17" }),
      });

      expect(mocks.requestDjango).toHaveBeenCalledWith(
        "/api/auth/admin/users/17/email/",
        {
          method: "PATCH",
          body: { email },
          accessToken: "admin-access-token",
        },
      );
      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toEqual({ ...ADMIN_USER, email });
    },
  );

  it.each(["0", "-1", "bad", "9007199254740992"])(
    "rejects invalid id %s before contacting Django",
    async (userId) => {
      const response = await emailRoute.PATCH(
        patchRequest({ email: "teacher@example.com" }),
        { params: Promise.resolve({ userId }) },
      );

      expect(response.status).toBe(404);
      expect(mocks.requestDjango).not.toHaveBeenCalled();
    },
  );

  it("validates mutation origin before reading or forwarding the body", async () => {
    const response = await emailRoute.PATCH(
      patchRequest(
        { email: "teacher@example.com" },
        { Origin: "https://attacker.example" },
      ),
      { params: Promise.resolve({ userId: "17" }) },
    );

    expect(response.status).toBe(403);
    expect(mocks.requestDjango).not.toHaveBeenCalled();
  });

  it.each([
    ["malformed JSON", "{", 400],
    ["unknown fields", { email: "x@example.com", role: "ADMIN" }, 400],
    ["missing email", {}, 400],
    ["non-string email", { email: 42 }, 400],
  ])("rejects %s locally", async (_label, body, expectedStatus) => {
    const response = await emailRoute.PATCH(patchRequest(body), {
      params: Promise.resolve({ userId: "17" }),
    });

    expect(response.status).toBe(expectedStatus);
    expect(mocks.requestDjango).not.toHaveBeenCalled();
  });

  it("passes through a safe structured backend email error", async () => {
    mocks.requestDjango.mockResolvedValueOnce({
      ok: false,
      status: 400,
      data: { email: ["Enter a valid email address."] },
    });

    const response = await emailRoute.PATCH(
      patchRequest({ email: "bad" }),
      { params: Promise.resolve({ userId: "17" }) },
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      email: ["Enter a valid email address."],
    });
  });

  it("keeps backend 403 and 404 responses generic", async () => {
    mocks.requestDjango
      .mockResolvedValueOnce({ ok: false, status: 403, data: { detail: "x" } })
      .mockResolvedValueOnce({ ok: false, status: 404, data: { detail: "x" } });

    const forbidden = await emailRoute.PATCH(
      patchRequest({ email: "x@example.com" }),
      { params: Promise.resolve({ userId: "17" }) },
    );
    const missing = await emailRoute.PATCH(
      patchRequest({ email: "x@example.com" }),
      { params: Promise.resolve({ userId: "17" }) },
    );

    expect(forbidden.status).toBe(403);
    await expect(forbidden.json()).resolves.toEqual({ detail: "Forbidden." });
    expect(missing.status).toBe(404);
    await expect(missing.json()).resolves.toEqual({ detail: "Not found." });
  });

  it("maps malformed backend success to a safe 502", async () => {
    mocks.requestDjango.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: { ...ADMIN_USER, email: 42 },
    });

    const response = await emailRoute.PATCH(
      patchRequest({ email: "x@example.com" }),
      { params: Promise.resolve({ userId: "17" }) },
    );

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({
      detail: "SkillTrack returned an invalid response.",
    });
  });

  it("exports PATCH only", () => {
    expect((emailRoute as Record<string, unknown>).GET).toBeUndefined();
    expect((emailRoute as Record<string, unknown>).POST).toBeUndefined();
    expect((emailRoute as Record<string, unknown>).PUT).toBeUndefined();
    expect((emailRoute as Record<string, unknown>).DELETE).toBeUndefined();
  });
});
