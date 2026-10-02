import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/assessments/handlers", () => ({
  handleAssessmentGet: vi.fn(),
  handleAssessmentMutation: vi.fn(),
}));

import * as detailRoute from "@/app/api/assessments/assigned/[assignmentId]/route";
import * as submitRoute from "@/app/api/assessments/assigned/[assignmentId]/submit/route";
import {
  handleAssessmentGet,
  handleAssessmentMutation,
} from "@/lib/assessments/handlers";
import {
  parseAssignmentTimerGateApiError,
  parseStudentAssessmentDetail,
  parseStudentSubmitPassthroughError,
  parseStudentSubmissionResponse,
} from "@/lib/assessments/types";

const mockGet = vi.mocked(handleAssessmentGet);
const mockMutation = vi.mocked(handleAssessmentMutation);

beforeEach(() => {
  mockGet.mockReset();
  mockMutation.mockReset();
});

describe("student scheduling BFF routes", () => {
  it("wires detail through the exact timer-gate 403 parser", async () => {
    const sentinel = new Response(null, { status: 200 });
    mockGet.mockResolvedValueOnce(sentinel);
    const request = new Request("http://localhost/api/assessments/assigned/4");

    await expect(
      detailRoute.GET(request, {
        params: Promise.resolve({ assignmentId: "4" }),
      }),
    ).resolves.toBe(sentinel);
    expect(mockGet).toHaveBeenCalledWith(
      "/api/assessments/assigned/4/",
      parseStudentAssessmentDetail,
      new Set([403]),
      parseAssignmentTimerGateApiError,
    );
  });

  it("wires submit through status-aware scheduling and conflict parsing", async () => {
    const sentinel = new Response(null, { status: 200 });
    mockMutation.mockResolvedValueOnce(sentinel);
    const request = new Request(
      "http://localhost/api/assessments/assigned/4/submit",
      { method: "POST" },
    );

    await expect(
      submitRoute.POST(request, {
        params: Promise.resolve({ assignmentId: "4" }),
      }),
    ).resolves.toBe(sentinel);
    expect(mockMutation).toHaveBeenCalledWith(
      request,
      "/api/assessments/assigned/4/submit/",
      "POST",
      parseStudentSubmissionResponse,
      new Set([403, 409]),
      parseStudentSubmitPassthroughError,
    );
  });

  it.each(["0", "-1", "bad"])(
    "rejects invalid assignment id %s without forwarding",
    async (assignmentId) => {
      const context = { params: Promise.resolve({ assignmentId }) };
      expect(
        (await detailRoute.GET(new Request("http://localhost"), context)).status,
      ).toBe(404);
      expect(
        (
          await submitRoute.POST(
            new Request("http://localhost", { method: "POST" }),
            context,
          )
        ).status,
      ).toBe(404);
      expect(mockGet).not.toHaveBeenCalled();
      expect(mockMutation).not.toHaveBeenCalled();
    },
  );
});
