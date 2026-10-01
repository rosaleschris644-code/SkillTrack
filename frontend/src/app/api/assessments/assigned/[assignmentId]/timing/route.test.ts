import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  handleAssessmentGet: vi.fn(),
  requestAssessmentBackend: vi.fn(),
  validateMutationOrigin: vi.fn(),
}));

vi.mock("@/lib/assessments/handlers", () => ({
  handleAssessmentGet: (...args: unknown[]) => mocks.handleAssessmentGet(...args),
}));
vi.mock("@/lib/assessments/backend", () => ({
  requestAssessmentBackend: (...args: unknown[]) => mocks.requestAssessmentBackend(...args),
}));
vi.mock("@/lib/auth/origin", () => ({
  validateMutationOrigin: (...args: unknown[]) => mocks.validateMutationOrigin(...args),
}));

import * as startRoute from "@/app/api/assessments/assigned/[assignmentId]/start/route";
import * as timingRoute from "@/app/api/assessments/assigned/[assignmentId]/timing/route";
import {
  parseStudentAssessmentStartApiError,
  parseStudentAssessmentTiming,
} from "@/lib/assessments/types";

const context = (assignmentId = "7") => ({ params: Promise.resolve({ assignmentId }) });
const post = (body: unknown) => new Request("http://localhost/api/assessments/assigned/7/start", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset());
  mocks.validateMutationOrigin.mockReturnValue(null);
});

describe("student timing and start BFF routes", () => {
  it("forwards timing GET with the strict timing parser", async () => {
    const sentinel = new Response(null, { status: 200 });
    mocks.handleAssessmentGet.mockResolvedValueOnce(sentinel);

    await expect(timingRoute.GET(new Request("http://localhost"), context())).resolves.toBe(sentinel);
    expect(mocks.handleAssessmentGet).toHaveBeenCalledWith(
      "/api/assessments/assigned/7/timing/",
      parseStudentAssessmentTiming,
    );
  });

  it("forwards Start as exactly an empty object with strict success and error parsers", async () => {
    const sentinel = new Response(null, { status: 200 });
    mocks.requestAssessmentBackend.mockResolvedValueOnce(sentinel);

    await expect(startRoute.POST(post({}), context())).resolves.toBe(sentinel);
    expect(mocks.requestAssessmentBackend).toHaveBeenCalledWith({
      path: "/api/assessments/assigned/7/start/",
      method: "POST",
      body: {},
      parseSuccess: parseStudentAssessmentTiming,
      passthroughErrorStatuses: new Set([400, 403, 409]),
      parsePassthroughError: parseStudentAssessmentStartApiError,
    });
  });

  it.each([{ client_now: "2026-10-01T08:00:00Z" }, { answers: [] }])(
    "rejects client-controlled start data without contacting Django",
    async (body) => {
      const response = await startRoute.POST(post(body), context());
      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toEqual({ detail: "The start request is invalid." });
      expect(mocks.requestAssessmentBackend).not.toHaveBeenCalled();
    },
  );

  it.each(["0", "bad", "9007199254740992"])(
    "returns 404 for invalid assignment id %s before forwarding",
    async (assignmentId) => {
      expect((await timingRoute.GET(new Request("http://localhost"), context(assignmentId))).status).toBe(404);
      expect((await startRoute.POST(post({}), context(assignmentId))).status).toBe(404);
      expect(mocks.handleAssessmentGet).not.toHaveBeenCalled();
      expect(mocks.requestAssessmentBackend).not.toHaveBeenCalled();
    },
  );

  it("enforces mutation origin and exports only the intended methods", async () => {
    const forbidden = Response.json({ detail: "Forbidden." }, { status: 403 });
    mocks.validateMutationOrigin.mockReturnValueOnce(forbidden);
    await expect(startRoute.POST(post({}), context())).resolves.toBe(forbidden);
    expect(mocks.requestAssessmentBackend).not.toHaveBeenCalled();
    expect("POST" in timingRoute).toBe(false);
    expect("GET" in startRoute).toBe(false);
    expect("PUT" in startRoute).toBe(false);
  });
});
