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

import { requestAssessmentBackend } from "@/lib/assessments/backend";
import { parseQuestionBankApiError } from "@/lib/assessments/question-bank";

beforeEach(() => {
  mocks.readAuthCookies.mockResolvedValue({ access: "access", refresh: undefined });
  mocks.requestDjango.mockReset();
});

describe("Question Bank backend boundary", () => {
  const request = () => requestAssessmentBackend({
    path: "/api/assessments/question-bank/",
    method: "POST",
    parseSuccess: (value: unknown) => value === "valid" ? { value } : null,
    expectedSuccessStatuses: new Set([201]),
    passthroughErrorStatuses: new Set([400, 409]),
    parsePassthroughError: parseQuestionBankApiError,
  });

  it("requires the exact successful status and a valid parsed body", async () => {
    mocks.requestDjango
      .mockResolvedValueOnce({ ok: true, status: 201, data: "valid" })
      .mockResolvedValueOnce({ ok: true, status: 200, data: "valid" })
      .mockResolvedValueOnce({ ok: true, status: 201, data: "malformed" });

    expect((await request()).status).toBe(201);
    for (let call = 0; call < 2; call += 1) {
      const response = await request();
      expect(response.status).toBe(502);
      await expect(response.json()).resolves.toEqual({
        detail: "SkillTrack returned an invalid response.",
      });
    }
  });

  it("passes only exact bounded errors and rejects provider/internal details", async () => {
    const conflict = {
      code: "question_bank.idempotency_conflict",
      detail: "This creation request conflicts with an existing Question Bank item.",
    };
    mocks.requestDjango
      .mockResolvedValueOnce({ ok: false, status: 409, data: conflict })
      .mockResolvedValueOnce({
        ok: false,
        status: 409,
        data: { ...conflict, detail: "duplicate key value violates constraint" },
      });

    const recognized = await request();
    expect(recognized.status).toBe(409);
    await expect(recognized.json()).resolves.toEqual(conflict);

    const malformed = await request();
    expect(malformed.status).toBe(502);
    await expect(malformed.json()).resolves.toEqual({
      detail: "SkillTrack returned an invalid response.",
    });
  });
});
