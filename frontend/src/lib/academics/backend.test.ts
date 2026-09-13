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

import { requestAcademicsDeleteBackend } from "@/lib/academics/backend";

beforeEach(() => {
  mocks.readAuthCookies.mockResolvedValue({
    access: "access-token",
    refresh: undefined,
  });
  mocks.requestDjango.mockReset();
});

describe("academics DELETE backend validation responses", () => {
  it("preserves a sanitized structured 400 response", async () => {
    const body = {
      teaching_class: [
        "This change would leave a co-teacher assignment without coverage.",
      ],
      non_field_errors: ["The assignment could not be deleted."],
    };
    mocks.requestDjango.mockResolvedValueOnce({
      ok: false,
      status: 400,
      data: body,
    });

    const response = await requestAcademicsDeleteBackend(
      "/api/academics/teacher-class-assignments/27/",
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual(body);
  });

  it("still rejects an unsafe structured 400 response", async () => {
    mocks.requestDjango.mockResolvedValueOnce({
      ok: false,
      status: 400,
      data: {
        teaching_class: ["Assignment rejected."],
        token: ["must-not-cross-the-bff"],
      },
    });

    const response = await requestAcademicsDeleteBackend(
      "/api/academics/teacher-class-assignments/27/",
    );

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({
      detail: "SkillTrack returned an invalid response.",
    });
  });
});
