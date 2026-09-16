import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createAdminUser,
  sendAdminAccountSetupInvitation,
  updateAdminUserEmail,
} from "@/lib/accounts/client";

const mockFetch = vi.fn();
const ADMIN_USER = {
  id: 17,
  username: "teacher-one",
  role: "TEACHER",
  is_active: true,
  first_name: "Terry",
  last_name: "Teacher",
  email: "teacher@example.com",
} as const;
const INVITATION = {
  expires_at: "2026-09-17T08:30:00.123456+08:00",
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

describe("Admin user email clients", () => {
  it("forwards optional create email unchanged while preserving omission", async () => {
    mockFetch
      .mockResolvedValueOnce(jsonResponse(201, ADMIN_USER))
      .mockResolvedValueOnce(jsonResponse(201, { ...ADMIN_USER, email: "" }));
    const signal = new AbortController().signal;

    await createAdminUser(
      {
        username: "teacher-one",
        role: "TEACHER",
        password: "secret",
        email: "  teacher@example.com  ",
      },
      signal,
    );
    await createAdminUser(
      { username: "teacher-two", role: "TEACHER", password: "secret" },
      signal,
    );

    expect(JSON.parse(mockFetch.mock.calls[0][1].body)).toEqual({
      username: "teacher-one",
      role: "TEACHER",
      password: "secret",
      email: "  teacher@example.com  ",
    });
    expect(JSON.parse(mockFetch.mock.calls[1][1].body)).toEqual({
      username: "teacher-two",
      role: "TEACHER",
      password: "secret",
    });
  });

  it("PATCHes the exact email path/body and preserves blank email", async () => {
    mockFetch
      .mockResolvedValueOnce(jsonResponse(200, ADMIN_USER))
      .mockResolvedValueOnce(jsonResponse(200, { ...ADMIN_USER, email: "" }));
    const signal = new AbortController().signal;

    await expect(
      updateAdminUserEmail(17, "  teacher@example.com  ", signal),
    ).resolves.toEqual({ ok: true, status: 200, data: ADMIN_USER });
    await updateAdminUserEmail(17, "", signal);

    expect(mockFetch).toHaveBeenNthCalledWith(
      1,
      "/api/admin/users/17/email",
      expect.objectContaining({
        method: "PATCH",
        signal,
        body: JSON.stringify({ email: "  teacher@example.com  " }),
      }),
    );
    expect(JSON.parse(mockFetch.mock.calls[1][1].body)).toEqual({ email: "" });
  });

  it("maps structured email errors and malformed successes safely", async () => {
    mockFetch
      .mockResolvedValueOnce(
        jsonResponse(400, { email: ["Enter a valid email address."] }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, { ...ADMIN_USER, email: 42 }),
      );

    await expect(
      updateAdminUserEmail(17, "bad", new AbortController().signal),
    ).resolves.toEqual({
      ok: false,
      status: 400,
      fieldErrors: { email: "Enter a valid email address." },
      nonFieldError: null,
    });
    await expect(
      updateAdminUserEmail(17, "x@example.com", new AbortController().signal),
    ).resolves.toEqual({
      ok: false,
      status: 502,
      fieldErrors: {},
      nonFieldError: "We could not complete this request. Please try again.",
    });
  });
});

describe("Admin account setup invitation client", () => {
  it("POSTs exactly an empty object and parses only the expiry", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(201, INVITATION));
    const signal = new AbortController().signal;

    await expect(
      sendAdminAccountSetupInvitation(17, signal),
    ).resolves.toEqual({ ok: true, status: 201, data: INVITATION });
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/admin/users/17/setup-invitation",
      expect.objectContaining({
        method: "POST",
        signal,
        body: "{}",
      }),
    );
  });

  it("maps email validation and generic service failures safely", async () => {
    mockFetch
      .mockResolvedValueOnce(
        jsonResponse(400, { email: ["Add a valid email address."] }),
      )
      .mockResolvedValueOnce(
        jsonResponse(503, { detail: "SkillTrack is temporarily unavailable." }),
      );

    await expect(
      sendAdminAccountSetupInvitation(17, new AbortController().signal),
    ).resolves.toEqual({
      ok: false,
      status: 400,
      fieldErrors: { email: "Add a valid email address." },
      nonFieldError: null,
    });
    await expect(
      sendAdminAccountSetupInvitation(17, new AbortController().signal),
    ).resolves.toEqual({
      ok: false,
      status: 503,
      fieldErrors: {},
      nonFieldError: "SkillTrack is temporarily unavailable.",
    });
  });

  it.each([
    { expires_at: "tomorrow" },
    { ...INVITATION, token: "must-not-cross" },
    { ...INVITATION, setup_url: "https://secret.example" },
  ])("maps malformed or secret-bearing success to a safe failure", async (body) => {
    mockFetch.mockResolvedValueOnce(jsonResponse(201, body));

    const result = await sendAdminAccountSetupInvitation(
      17,
      new AbortController().signal,
    );

    expect(result).toEqual({
      ok: false,
      status: 502,
      fieldErrors: {},
      nonFieldError: "We could not send the setup invitation. Please try again.",
    });
    expect(JSON.stringify(result)).not.toContain("must-not-cross");
    expect(JSON.stringify(result)).not.toContain("secret.example");
  });
});
