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

import { requestAccountsBackend } from "@/lib/accounts/backend";

const PASSTHROUGH_BAD_REQUEST = new Set([400]);

function requestWithErrorBody(
  data: unknown,
  allowPasswordValidationError = false,
  submittedPassword = "Submitted-Password-42",
) {
  mocks.requestDjango.mockResolvedValueOnce({
    ok: false,
    status: 400,
    data,
  });

  return requestAccountsBackend({
    path: "/api/auth/admin/users/",
    method: "POST",
    body: {
      username: "new-teacher",
      role: "TEACHER",
      password: submittedPassword,
    },
    parseSuccess: () => null,
    passthroughErrorStatuses: PASSTHROUGH_BAD_REQUEST,
    allowPasswordValidationError,
  });
}

beforeEach(() => {
  mocks.readAuthCookies.mockResolvedValue({
    access: "access-token",
    refresh: undefined,
  });
});

describe("accounts backend error sanitization", () => {
  it("passes through a safe top-level password validation error when explicitly allowed", async () => {
    const response = await requestWithErrorBody(
      { password: ["This password is too common."] },
      true,
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      password: ["This password is too common."],
    });
  });

  it("redacts a common-word submitted password without discarding the validation message", async () => {
    const response = await requestWithErrorBody(
      { password: ["This password is too common."] },
      true,
      "password",
    );

    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body).toEqual({
      password: ["This [redacted] is too common."],
    });
    expect(body.password[0]).not.toContain("password");
  });

  it("rejects password-like keys on the default sanitizer path", async () => {
    const response = await requestWithErrorBody({
      password: ["This password is too common."],
    });

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({
      detail: "SkillTrack returned an invalid response.",
    });
  });

  it("rejects nested sensitive keys even when the top-level password field is allowed", async () => {
    const response = await requestWithErrorBody(
      {
        password: ["This password is too common."],
        detail: { token: "must-not-cross-the-bff" },
      },
      true,
    );

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({
      detail: "SkillTrack returned an invalid response.",
    });
  });

  it("rejects a backend error body that reflects the submitted password", async () => {
    const response = await requestWithErrorBody(
      { password: ["Submitted-Password-42"] },
      true,
    );

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({
      detail: "SkillTrack returned an invalid response.",
    });
  });

  it("redacts an embedded submitted password while preserving the useful message", async () => {
    const response = await requestWithErrorBody(
      {
        password: [
          "The submitted value was Submitted-Password-42.",
        ],
      },
      true,
    );

    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body).toEqual({
      password: ["The submitted value was [redacted]."],
    });
    expect(JSON.stringify(body)).not.toContain("Submitted-Password-42");
  });
});
