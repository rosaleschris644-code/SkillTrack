import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requestDjango: vi.fn() }));

vi.mock("@/lib/auth/backend", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/backend")>();
  return {
    ...actual,
    requestDjango: (...args: unknown[]) => mocks.requestDjango(...args),
  };
});

import * as completeRoute from "@/app/api/auth/setup/complete/route";

function postRequest(
  body: unknown,
  headers: Record<string, string> = {},
): Request {
  return new Request("http://localhost/api/auth/setup/complete", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  mocks.requestDjango.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("POST /api/auth/setup/complete", () => {
  it("forwards only unchanged token and password values without auth", async () => {
    mocks.requestDjango.mockResolvedValueOnce({
      ok: true,
      status: 204,
      data: null,
    });
    const body = {
      token: "  exact-token  ",
      password: "  Exact Password 42  ",
      role: "ADMIN",
    };

    const response = await completeRoute.POST(postRequest(body));

    expect(mocks.requestDjango).toHaveBeenCalledTimes(1);
    expect(mocks.requestDjango).toHaveBeenCalledWith(
      "/api/auth/setup/complete/",
      {
        method: "POST",
        body: { token: body.token, password: body.password },
      },
    );
    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("validates mutation origin before contacting Django", async () => {
    const response = await completeRoute.POST(
      postRequest(
        { token: "token", password: "password" },
        { Origin: "https://attacker.example" },
      ),
    );

    expect(response.status).toBe(403);
    expect(mocks.requestDjango).not.toHaveBeenCalled();
  });

  it("rejects malformed JSON and non-object bodies", async () => {
    const malformed = await completeRoute.POST(
      new Request("http://localhost/api/auth/setup/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{",
      }),
    );
    const array = await completeRoute.POST(postRequest([]));

    expect(malformed.status).toBe(400);
    expect(array.status).toBe(400);
    expect(mocks.requestDjango).not.toHaveBeenCalled();
  });

  it.each([
    "This setup link has expired.",
    "This setup token was already used.",
    "No token matched the supplied digest.",
  ])("normalizes distinguishable token errors", async (backendMessage) => {
    mocks.requestDjango.mockResolvedValueOnce({
      ok: false,
      status: 400,
      data: { token: [backendMessage] },
    });

    const response = await completeRoute.POST(
      postRequest({ token: "raw-setup-token", password: "password" }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      token: ["This setup link is invalid or expired."],
    });
  });

  it("forwards bounded password-policy and non-field errors", async () => {
    mocks.requestDjango.mockResolvedValueOnce({
      ok: false,
      status: 400,
      data: {
        password: ["This password is too common."],
        non_field_errors: ["This request has unknown fields."],
      },
    });

    const response = await completeRoute.POST(
      postRequest({ token: "raw-setup-token", password: "Different-42" }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      password: ["This password is too common."],
      non_field_errors: ["This request has unknown fields."],
    });
  });

  it.each([
    { password: [{ secret: "nested" }] },
    { token_digest: ["must not cross"] },
    { authorization: ["must not cross"] },
    { detail: "arbitrary backend detail" },
  ])("rejects a malformed or unsafe backend error body", async (data) => {
    mocks.requestDjango.mockResolvedValueOnce({
      ok: false,
      status: 400,
      data,
    });

    const response = await completeRoute.POST(
      postRequest({ token: "raw-setup-token", password: "Strong-Password-42" }),
    );

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({
      detail: "Authentication service returned an invalid response.",
    });
  });

  it.each([
    [
      "raw-setup-token",
      "Strong-Password-42",
      { non_field_errors: ["Received raw-setup-token from the request."] },
    ],
    [
      "raw-setup-token",
      "Strong-Password-42",
      { password: ["Received Strong-Password-42 from the request."] },
    ],
  ])("rejects backend errors that reflect a submitted credential", async (
    token,
    password,
    data,
  ) => {
    mocks.requestDjango.mockResolvedValueOnce({
      ok: false,
      status: 400,
      data,
    });

    const response = await completeRoute.POST(
      postRequest({ token, password }),
    );
    const serialized = JSON.stringify(await response.json());

    expect(response.status).toBe(502);
    expect(serialized).not.toContain(token);
    expect(serialized).not.toContain(password);
  });

  it.each([
    [{ ok: false, status: 500, data: { detail: "database detail" } }, 502],
    [
      {
        ok: false,
        status: 503,
        data: null,
        failure: "network" as const,
      },
      503,
    ],
  ])("returns a generic safe backend failure without refreshing auth", async (
    backendResponse,
    expectedStatus,
  ) => {
    mocks.requestDjango.mockResolvedValueOnce(backendResponse);

    const response = await completeRoute.POST(
      postRequest({ token: "raw-setup-token", password: "Strong-Password-42" }),
    );

    expect(response.status).toBe(expectedStatus);
    expect(mocks.requestDjango).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(await response.json())).not.toContain(
      "database detail",
    );
  });

  it("rejects an unexpected successful status instead of reading a body", async () => {
    mocks.requestDjango.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: { token: "must-not-cross" },
    });

    const response = await completeRoute.POST(
      postRequest({ token: "raw-setup-token", password: "Strong-Password-42" }),
    );

    expect(response.status).toBe(502);
    expect(JSON.stringify(await response.json())).not.toContain(
      "must-not-cross",
    );
  });

  it("exports POST only", () => {
    expect((completeRoute as Record<string, unknown>).GET).toBeUndefined();
    expect((completeRoute as Record<string, unknown>).PUT).toBeUndefined();
    expect((completeRoute as Record<string, unknown>).PATCH).toBeUndefined();
    expect((completeRoute as Record<string, unknown>).DELETE).toBeUndefined();
  });
});
