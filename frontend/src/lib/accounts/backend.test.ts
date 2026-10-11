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
import {
  BULK_IMPORT_CONFLICT_DETAIL,
  parseBulkImportConflict,
  parseBulkImportRequestErrors,
} from "@/lib/accounts/types";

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
  mocks.requestDjango.mockReset();
  mocks.readAuthCookies.mockResolvedValue({
    access: "access-token",
    refresh: undefined,
  });
});

function bulkImportErrorParser(status: number, value: unknown) {
  return status === 409
    ? parseBulkImportConflict(value)
    : status === 400
      ? parseBulkImportRequestErrors(value)
      : null;
}

function largeConflictPreview() {
  const rows = Array.from({ length: 150 }, (_, index) => ({
    row_number: index + 2,
    data: {
      username: `teacher-${index}`,
      first_name: "Teacher",
      last_name: String(index),
      email: "",
    },
    errors: {},
    user_action: "CREATE",
    matched_user: null,
    enrollment_action: null,
    student: null,
    relationship_action: null,
  }));
  return {
    kind: "TEACHER",
    summary: {
      total_rows: rows.length,
      valid_rows: rows.length,
      invalid_rows: 0,
      can_confirm: true,
    },
    context: null,
    rows,
    errors: {},
  };
}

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

describe("accounts backend typed bulk-import passthrough", () => {
  function requestBulkImport(body: FormData) {
    return requestAccountsBackend({
      path: "/api/auth/admin/imports/confirm/",
      method: "POST",
      body,
      parseSuccess: () => null,
      passthroughErrorStatuses: new Set([400, 409]),
      typedPassthroughErrorStatuses: new Set([400, 409]),
      parsePassthroughError: bulkImportErrorParser,
    });
  }

  it("passes a strictly parsed 409 preview beyond the generic 100-item limit", async () => {
    const conflict = {
      detail: BULK_IMPORT_CONFLICT_DETAIL,
      preview: largeConflictPreview(),
    };
    mocks.requestDjango.mockResolvedValueOnce({
      ok: false,
      status: 409,
      data: conflict,
    });

    const response = await requestBulkImport(new FormData());

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual(conflict);
  });

  it("rejects malformed or sensitive 409 bodies with a safe 502", async () => {
    mocks.requestDjango.mockResolvedValueOnce({
      ok: false,
      status: 409,
      data: {
        detail: BULK_IMPORT_CONFLICT_DETAIL,
        preview: { ...largeConflictPreview(), password: "must-not-cross" },
      },
    });

    const response = await requestBulkImport(new FormData());

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({
      detail: "SkillTrack returned an invalid response.",
    });
  });

  it("uses the typed parser for safe structured 400 errors", async () => {
    mocks.requestDjango.mockResolvedValueOnce({
      ok: false,
      status: 400,
      data: { file: ["Upload a file."] },
    });

    const response = await requestBulkImport(new FormData());

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      file: ["Upload a file."],
    });
  });

  it("reuses the original FormData across authentication refresh retry", async () => {
    mocks.readAuthCookies.mockResolvedValueOnce({
      access: "expired-access",
      refresh: "refresh-token",
    });
    mocks.requestDjango
      .mockResolvedValueOnce({ ok: false, status: 401, data: null })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: { access: "fresh-access" },
      })
      .mockResolvedValueOnce({ ok: true, status: 200, data: { parsed: true } });
    const body = new FormData();
    body.set("kind", "TEACHER");

    const response = await requestAccountsBackend({
      path: "/api/auth/admin/imports/preview/",
      method: "POST",
      body,
      parseSuccess: (value) =>
        typeof value === "object" && value !== null ? { parsed: true } : null,
    });

    expect(response.status).toBe(200);
    expect(mocks.requestDjango).toHaveBeenNthCalledWith(
      1,
      "/api/auth/admin/imports/preview/",
      { method: "POST", body, accessToken: "expired-access" },
    );
    expect(mocks.requestDjango).toHaveBeenNthCalledWith(
      3,
      "/api/auth/admin/imports/preview/",
      { method: "POST", body, accessToken: "fresh-access" },
    );
  });
});
