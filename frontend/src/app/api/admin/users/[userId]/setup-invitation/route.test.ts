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

import * as invitationRoute from "@/app/api/admin/users/[userId]/setup-invitation/route";

const INVITATION = {
  expires_at: "2026-09-17T08:30:00.123456+08:00",
} as const;

function postRequest(
  body: unknown = {},
  headers: Record<string, string> = {},
): Request {
  return new Request(
    "http://localhost/api/admin/users/17/setup-invitation",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    },
  );
}

beforeEach(() => {
  mocks.readAuthCookies.mockReset();
  mocks.requestDjango.mockReset();
  mocks.readAuthCookies.mockResolvedValue({
    access: "admin-access-token",
    refresh: undefined,
  });
});

describe("POST /api/admin/users/[userId]/setup-invitation", () => {
  it("forwards the exact Django path and empty body", async () => {
    mocks.requestDjango.mockResolvedValueOnce({
      ok: true,
      status: 201,
      data: INVITATION,
    });

    const response = await invitationRoute.POST(postRequest(), {
      params: Promise.resolve({ userId: "17" }),
    });

    expect(mocks.requestDjango).toHaveBeenCalledWith(
      "/api/auth/admin/users/17/setup-invitation/",
      { method: "POST", body: {}, accessToken: "admin-access-token" },
    );
    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toEqual(INVITATION);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it.each(["0", "-1", "bad", "9007199254740992"])(
    "rejects invalid id %s before contacting Django",
    async (userId) => {
      const response = await invitationRoute.POST(postRequest(), {
        params: Promise.resolve({ userId }),
      });

      expect(response.status).toBe(404);
      expect(mocks.requestDjango).not.toHaveBeenCalled();
    },
  );

  it("validates mutation origin before contacting Django", async () => {
    const response = await invitationRoute.POST(
      postRequest({}, { Origin: "https://attacker.example" }),
      { params: Promise.resolve({ userId: "17" }) },
    );

    expect(response.status).toBe(403);
    expect(mocks.requestDjango).not.toHaveBeenCalled();
  });

  it.each([
    ["malformed JSON", "{"],
    ["non-object JSON", "[]"],
    ["unknown fields", { purpose: "ACCOUNT_SETUP" }],
  ])("rejects %s locally", async (_label, body) => {
    const response = await invitationRoute.POST(postRequest(body), {
      params: Promise.resolve({ userId: "17" }),
    });

    expect(response.status).toBe(400);
    expect(mocks.requestDjango).not.toHaveBeenCalled();
  });

  it("passes through a safe backend email validation error", async () => {
    mocks.requestDjango.mockResolvedValueOnce({
      ok: false,
      status: 400,
      data: { email: ["Add a valid email address before sending."] },
    });

    const response = await invitationRoute.POST(postRequest(), {
      params: Promise.resolve({ userId: "17" }),
    });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      email: ["Add a valid email address before sending."],
    });
  });

  it("converts provider-style backend failure to a generic safe 503", async () => {
    mocks.requestDjango.mockResolvedValueOnce({
      ok: false,
      status: 503,
      data: { detail: "smtp-provider-private-detail" },
    });

    const response = await invitationRoute.POST(postRequest(), {
      params: Promise.resolve({ userId: "17" }),
    });

    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body).toEqual({
      detail: "SkillTrack is temporarily unavailable. Please try again.",
    });
    expect(JSON.stringify(body)).not.toContain("smtp-provider-private-detail");
  });

  it.each([
    { expires_at: "tomorrow" },
    { ...INVITATION, token: "must-not-cross" },
    { ...INVITATION, token_digest: "must-not-cross" },
    { ...INVITATION, setup_url: "https://secret.example" },
  ])("rejects malformed or secret-bearing success", async (data) => {
    mocks.requestDjango.mockResolvedValueOnce({ ok: true, status: 201, data });

    const response = await invitationRoute.POST(postRequest(), {
      params: Promise.resolve({ userId: "17" }),
    });

    expect(response.status).toBe(502);
    const body = await response.json();
    expect(body).toEqual({
      detail: "SkillTrack returned an invalid response.",
    });
    expect(JSON.stringify(body)).not.toContain("must-not-cross");
    expect(JSON.stringify(body)).not.toContain("secret.example");
  });

  it("exports POST only", () => {
    expect((invitationRoute as Record<string, unknown>).GET).toBeUndefined();
    expect((invitationRoute as Record<string, unknown>).PUT).toBeUndefined();
    expect((invitationRoute as Record<string, unknown>).PATCH).toBeUndefined();
    expect((invitationRoute as Record<string, unknown>).DELETE).toBeUndefined();
  });
});
