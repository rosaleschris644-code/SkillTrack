import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  handleAssessmentGet: vi.fn(),
  requestAssessmentBackend: vi.fn(),
  validateMutationOrigin: vi.fn(),
}));

vi.mock("@/lib/assessments/handlers", () => ({
  handleAssessmentGet: (...args: unknown[]) =>
    mocks.handleAssessmentGet(...args),
}));
vi.mock("@/lib/assessments/backend", () => ({
  requestAssessmentBackend: (...args: unknown[]) =>
    mocks.requestAssessmentBackend(...args),
}));
vi.mock("@/lib/auth/origin", () => ({
  validateMutationOrigin: (...args: unknown[]) =>
    mocks.validateMutationOrigin(...args),
}));

import * as route from "@/app/api/assessments/assigned/[assignmentId]/draft/route";
import {
  parseStudentDraftApiError,
  parseStudentDraftSnapshot,
} from "@/lib/assessments/types";

const context = (assignmentId = "7") => ({
  params: Promise.resolve({ assignmentId }),
});

const putRequest = (body: unknown) =>
  new Request("http://localhost/api/assessments/assigned/7/draft", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

beforeEach(() => {
  mocks.handleAssessmentGet.mockReset();
  mocks.requestAssessmentBackend.mockReset();
  mocks.validateMutationOrigin.mockReset();
  mocks.validateMutationOrigin.mockReturnValue(null);
});

describe("student assessment draft BFF route", () => {
  it("forwards GET with the strict snapshot and error parsers", async () => {
    const sentinel = new Response(null, { status: 200 });
    mocks.handleAssessmentGet.mockResolvedValueOnce(sentinel);

    await expect(
      route.GET(new Request("http://localhost"), context()),
    ).resolves.toBe(sentinel);
    expect(mocks.handleAssessmentGet).toHaveBeenCalledWith(
      "/api/assessments/assigned/7/draft/",
      parseStudentDraftSnapshot,
      new Set([400, 403, 409]),
      parseStudentDraftApiError,
    );
  });

  it.each([
    ["empty", { revision: 0, answers: [] }],
    [
      "partial",
      {
        revision: 3,
        answers: [{ question_id: 11, choice_id: 22 }],
      },
    ],
  ])("forwards a valid %s PUT snapshot exactly", async (_label, body) => {
    const sentinel = new Response(null, { status: 200 });
    mocks.requestAssessmentBackend.mockResolvedValueOnce(sentinel);
    const request = putRequest(body);

    await expect(route.PUT(request, context())).resolves.toBe(sentinel);
    expect(mocks.requestAssessmentBackend).toHaveBeenCalledWith({
      path: "/api/assessments/assigned/7/draft/",
      method: "PUT",
      body,
      parseSuccess: parseStudentDraftSnapshot,
      passthroughErrorStatuses: new Set([400, 403, 409]),
      parsePassthroughError: parseStudentDraftApiError,
    });
  });

  it("forwards identical retries without altering their revision or answers", async () => {
    mocks.requestAssessmentBackend.mockResolvedValue(
      new Response(null, { status: 200 }),
    );
    const body = {
      revision: 2,
      answers: [{ question_id: 11, choice_id: 22 }],
    };

    await route.PUT(putRequest(body), context());
    await route.PUT(putRequest(body), context());

    expect(mocks.requestAssessmentBackend).toHaveBeenCalledTimes(2);
    expect(mocks.requestAssessmentBackend.mock.calls[0]?.[0].body).toEqual(body);
    expect(mocks.requestAssessmentBackend.mock.calls[1]?.[0].body).toEqual(body);
  });

  it.each([
    ["missing revision", { answers: [] }],
    ["missing answers", { revision: 0 }],
    ["boolean revision", { revision: true, answers: [] }],
    ["fractional revision", { revision: 0.5, answers: [] }],
    ["wrong answers type", { revision: 0, answers: {} }],
    [
      "boolean identifier",
      { revision: 0, answers: [{ question_id: true, choice_id: 2 }] },
    ],
    [
      "fractional identifier",
      { revision: 0, answers: [{ question_id: 1, choice_id: 2.5 }] },
    ],
    [
      "oversized list",
      {
        revision: 0,
        answers: Array.from({ length: 201 }, () => ({
          question_id: 1,
          choice_id: 2,
        })),
      },
    ],
    ["unknown field", { revision: 0, answers: [], score: 100 }],
  ])("rejects %s locally without contacting Django", async (_label, body) => {
    const response = await route.PUT(putRequest(body), context());

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      detail: "The draft request is invalid.",
    });
    expect(mocks.requestAssessmentBackend).not.toHaveBeenCalled();
  });

  it.each(["0", "-1", "bad", "9007199254740992"])(
    "rejects invalid assignment id %s before forwarding",
    async (assignmentId) => {
      expect(
        (await route.GET(new Request("http://localhost"), context(assignmentId)))
          .status,
      ).toBe(404);
      expect(
        (await route.PUT(putRequest({ revision: 0, answers: [] }), context(assignmentId)))
          .status,
      ).toBe(404);
      expect(mocks.handleAssessmentGet).not.toHaveBeenCalled();
      expect(mocks.requestAssessmentBackend).not.toHaveBeenCalled();
    },
  );

  it("enforces mutation origin before reading or forwarding a PUT", async () => {
    const forbidden = Response.json(
      { detail: "Forbidden." },
      { status: 403 },
    );
    mocks.validateMutationOrigin.mockReturnValueOnce(forbidden);

    const response = await route.PUT(
      putRequest({ revision: 0, answers: [] }),
      context(),
    );

    expect(response).toBe(forbidden);
    expect(mocks.requestAssessmentBackend).not.toHaveBeenCalled();
  });

  it("exports only GET and PUT", () => {
    expect("POST" in route).toBe(false);
    expect("PATCH" in route).toBe(false);
    expect("DELETE" in route).toBe(false);
  });
});
