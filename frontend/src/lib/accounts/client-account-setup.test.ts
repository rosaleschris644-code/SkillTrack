import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  completeAccountSetup,
  issueAdminAccountSetupToken,
} from "@/lib/accounts/client";
import { parseAccountSetupTokenIssueRecord } from "@/lib/accounts/types";

const mockFetch = vi.fn();
const ISSUE_RECORD = {
  token: "one-time-setup-token",
  expires_at: "2026-09-16T08:30:00.123456+08:00",
} as const;

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => {
  vi.stubGlobal("fetch", mockFetch);
});

afterEach(() => {
  mockFetch.mockReset();
  vi.unstubAllGlobals();
});

describe("account setup response parsing", () => {
  it("returns only the narrow token and expiry fields", () => {
    expect(
      parseAccountSetupTokenIssueRecord({
        ...ISSUE_RECORD,
        username: "must-not-cross-the-client-contract",
      }),
    ).toEqual(ISSUE_RECORD);
  });

  it.each([
    [{ ...ISSUE_RECORD, token: "" }],
    [{ ...ISSUE_RECORD, token: "   " }],
    [{ ...ISSUE_RECORD, expires_at: "2026-09-16" }],
    [{ ...ISSUE_RECORD, expires_at: "2026-02-30T08:30:00Z" }],
    [{ ...ISSUE_RECORD, expires_at: "not-a-date-time" }],
  ])("rejects an empty token or malformed expiry", (value) => {
    expect(parseAccountSetupTokenIssueRecord(value)).toBeNull();
  });
});

describe("Admin account setup token client", () => {
  it("posts an empty object and parses the one-time response without persistence", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(201, ISSUE_RECORD));
    const localStorageSpy = vi.spyOn(window.localStorage, "setItem");
    const sessionStorageSpy = vi.spyOn(window.sessionStorage, "setItem");
    const controller = new AbortController();

    const result = await issueAdminAccountSetupToken(17, controller.signal);

    expect(result).toEqual({ ok: true, status: 201, data: ISSUE_RECORD });
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/admin/users/17/setup-token",
      expect.objectContaining({
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        signal: controller.signal,
        body: "{}",
      }),
    );
    expect(localStorageSpy).not.toHaveBeenCalled();
    expect(sessionStorageSpy).not.toHaveBeenCalled();
  });

  it("maps a malformed successful response to a safe 502-style result", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(201, { ...ISSUE_RECORD, expires_at: "tomorrow" }),
    );

    await expect(
      issueAdminAccountSetupToken(17, new AbortController().signal),
    ).resolves.toEqual({
      ok: false,
      status: 502,
      fieldErrors: {},
      nonFieldError: "We could not complete account setup. Please try again.",
    });
  });

  it("preserves a safe structured mutation failure", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(400, { non_field_errors: ["The account is not eligible."] }),
    );

    await expect(
      issueAdminAccountSetupToken(17, new AbortController().signal),
    ).resolves.toEqual({
      ok: false,
      status: 400,
      fieldErrors: {},
      nonFieldError: "The account is not eligible.",
    });
  });
});

describe("public account setup completion client", () => {
  it("posts unchanged credentials and accepts 204 without parsing a body", async () => {
    const response = new Response(null, { status: 204 });
    const jsonSpy = vi.spyOn(response, "json");
    mockFetch.mockResolvedValueOnce(response);
    const controller = new AbortController();
    const input = {
      token: "  exact-token  ",
      password: "  Exact Password 42  ",
    };

    const result = await completeAccountSetup(input, controller.signal);

    expect(result).toEqual({ ok: true, status: 204 });
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/auth/setup/complete",
      expect.objectContaining({
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        signal: controller.signal,
        body: JSON.stringify(input),
      }),
    );
    expect(jsonSpy).not.toHaveBeenCalled();
  });

  it.each([
    [
      { token: ["This setup link is invalid or expired."] },
      {
        fieldErrors: { token: "This setup link is invalid or expired." },
        nonFieldError: null,
      },
    ],
    [
      { password: ["This password is too common."] },
      {
        fieldErrors: { password: "This password is too common." },
        nonFieldError: null,
      },
    ],
    [
      { non_field_errors: ["This request has unknown fields."] },
      { fieldErrors: {}, nonFieldError: "This request has unknown fields." },
    ],
  ])("parses a safe structured 400 response", async (body, expected) => {
    mockFetch.mockResolvedValueOnce(jsonResponse(400, body));

    const result = await completeAccountSetup(
      { token: "token", password: "password" },
      new AbortController().signal,
    );

    expect(result).toEqual({ ok: false, status: 400, ...expected });
  });

  it("uses the generic fallback for a malformed error body", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(400, { password: [{ detail: "nested" }] }),
    );

    await expect(
      completeAccountSetup(
        { token: "token", password: "password" },
        new AbortController().signal,
      ),
    ).resolves.toEqual({
      ok: false,
      status: 400,
      fieldErrors: {},
      nonFieldError: "We could not complete account setup. Please try again.",
    });
  });

  it("does not expose an unexpected sensitive error key", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(400, { token_digest: ["must-not-cross"] }),
    );

    const result = await completeAccountSetup(
      { token: "token", password: "password" },
      new AbortController().signal,
    );

    expect(result).toEqual({
      ok: false,
      status: 400,
      fieldErrors: {},
      nonFieldError: "We could not complete account setup. Please try again.",
    });
    expect(JSON.stringify(result)).not.toContain("token_digest");
    expect(JSON.stringify(result)).not.toContain("must-not-cross");
  });
});
