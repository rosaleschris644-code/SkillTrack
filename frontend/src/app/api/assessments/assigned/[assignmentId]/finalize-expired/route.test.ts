import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  handleAssessmentEmptyBodyAction: vi.fn(),
}));

vi.mock("@/lib/assessments/handlers", () => ({
  handleAssessmentEmptyBodyAction: (...args: unknown[]) =>
    mocks.handleAssessmentEmptyBodyAction(...args),
}));

import * as route from "@/app/api/assessments/assigned/[assignmentId]/finalize-expired/route";
import {
  parseStudentSubmissionResponse,
  parseStudentTimeoutFinalizationApiError,
} from "@/lib/assessments/types";

const context = (assignmentId = "7") => ({
  params: Promise.resolve({ assignmentId }),
});
const request = (body: unknown = {}) =>
  new Request("http://localhost/api/assessments/assigned/7/finalize-expired", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "http://localhost" },
    body: JSON.stringify(body),
  });

beforeEach(() => mocks.handleAssessmentEmptyBodyAction.mockReset());

describe("expired assessment finalization BFF route", () => {
  it("forwards an exact empty-body action with strict success and error parsers", async () => {
    const sentinel = new Response(null, { status: 200 });
    mocks.handleAssessmentEmptyBodyAction.mockResolvedValueOnce(sentinel);

    await expect(route.POST(request(), context())).resolves.toBe(sentinel);
    expect(mocks.handleAssessmentEmptyBodyAction).toHaveBeenCalledWith(
      expect.any(Request),
      "/api/assessments/assigned/7/finalize-expired/",
      parseStudentSubmissionResponse,
      new Set([400, 403, 409]),
      parseStudentTimeoutFinalizationApiError,
    );
  });

  it.each(["0", "bad", "9007199254740992"])(
    "rejects invalid assignment id %s before forwarding",
    async (assignmentId) => {
      const response = await route.POST(request(), context(assignmentId));
      expect(response.status).toBe(404);
      expect(mocks.handleAssessmentEmptyBodyAction).not.toHaveBeenCalled();
    },
  );

  it("exports no read or update methods", () => {
    expect("GET" in route).toBe(false);
    expect("PUT" in route).toBe(false);
    expect("PATCH" in route).toBe(false);
  });
});
