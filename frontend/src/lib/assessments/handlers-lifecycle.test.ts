import { NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requestAssessmentBackend: vi.fn(),
  validateMutationOrigin: vi.fn(),
}));

vi.mock("@/lib/assessments/backend", () => ({
  requestAssessmentBackend: (...args: unknown[]) =>
    mocks.requestAssessmentBackend(...args),
}));
vi.mock("@/lib/auth/origin", () => ({
  validateMutationOrigin: (...args: unknown[]) =>
    mocks.validateMutationOrigin(...args),
}));

import {
  handleAssessmentAction,
  handleAssessmentEmptyBodyAction,
} from "@/lib/assessments/handlers";
import {
  parseAssessmentArchiveApiError,
  parseAssessmentArchiveResult,
  parseAssessmentLifecycleApiError,
  parseAssessmentLifecycleResult,
} from "@/lib/assessments/types";

beforeEach(() => {
  mocks.requestAssessmentBackend.mockReset();
  mocks.validateMutationOrigin.mockReset();
});

describe("assessment lifecycle action handling", () => {
  it("rejects an invalid mutation origin before contacting Django", async () => {
    const originFailure = NextResponse.json(
      { detail: "Invalid request origin." },
      { status: 403 },
    );
    mocks.validateMutationOrigin.mockReturnValueOnce(originFailure);

    const response = await handleAssessmentAction(
      new Request("http://localhost/api/assessments/9/archive", { method: "POST" }),
      "/api/assessments/9/archive/",
      parseAssessmentArchiveResult,
      new Set([409]),
      parseAssessmentArchiveApiError,
    );

    expect(response).toBe(originFailure);
    expect(mocks.requestAssessmentBackend).not.toHaveBeenCalled();
  });

  it("forwards no browser body through the action handler", async () => {
    const sentinel = new Response(null, { status: 200 });
    mocks.validateMutationOrigin.mockReturnValueOnce(null);
    mocks.requestAssessmentBackend.mockResolvedValueOnce(sentinel);

    const response = await handleAssessmentAction(
      new Request("http://localhost/api/assessments/9/close", {
        method: "POST",
        body: JSON.stringify({ arbitrary: "not-forwarded" }),
      }),
      "/api/assessments/9/close/",
      parseAssessmentLifecycleResult,
      new Set([409]),
      parseAssessmentLifecycleApiError,
    );

    expect(response).toBe(sentinel);
    expect(mocks.requestAssessmentBackend).toHaveBeenCalledWith({
      path: "/api/assessments/9/close/",
      method: "POST",
      parseSuccess: parseAssessmentLifecycleResult,
      passthroughErrorStatuses: new Set([409]),
      parsePassthroughError: parseAssessmentLifecycleApiError,
    });
  });

  it("allows only an exact empty JSON object for result release", async () => {
    const sentinel = new Response(null, { status: 200 });
    mocks.validateMutationOrigin.mockReturnValue(null);
    mocks.requestAssessmentBackend.mockResolvedValueOnce(sentinel);
    const valid = new Request("http://localhost/api/assessments/9/release-results", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    await expect(handleAssessmentEmptyBodyAction(valid, "/api/assessments/9/release-results/", parseAssessmentLifecycleResult)).resolves.toBe(sentinel);
    expect(mocks.requestAssessmentBackend).toHaveBeenCalledWith(expect.objectContaining({ body: {} }));

    const unexpected = new Request("http://localhost/api/assessments/9/release-results", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ignored: true }),
    });
    const response = await handleAssessmentEmptyBodyAction(unexpected, "/api/assessments/9/release-results/", parseAssessmentLifecycleResult);
    expect(response.status).toBe(400);
    expect(mocks.requestAssessmentBackend).toHaveBeenCalledTimes(1);
  });
});
