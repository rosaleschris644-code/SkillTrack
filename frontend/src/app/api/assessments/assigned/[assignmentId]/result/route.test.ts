import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/assessments/handlers", () => ({
  handleAssessmentGet: vi.fn(),
}));

import * as resultRoute from "@/app/api/assessments/assigned/[assignmentId]/result/route";
import { handleAssessmentGet } from "@/lib/assessments/handlers";
import {
  parseStudentResultPassthroughError,
  parseSubmissionResult,
} from "@/lib/assessments/types";

const mockGet = vi.mocked(handleAssessmentGet);

beforeEach(() => {
  mockGet.mockReset();
});

describe("student assigned result BFF route", () => {
  it("uses strict owned-result 404 and withheld-result 409 parsing", async () => {
    const sentinel = new Response(null, { status: 200 });
    mockGet.mockResolvedValueOnce(sentinel);
    const request = new Request(
      "http://localhost/api/assessments/assigned/4/result",
    );

    await expect(
      resultRoute.GET(request, {
        params: Promise.resolve({ assignmentId: "4" }),
      }),
    ).resolves.toBe(sentinel);
    expect(mockGet).toHaveBeenCalledWith(
      "/api/assessments/assigned/4/result/",
      parseSubmissionResult,
      new Set([404, 409]),
      parseStudentResultPassthroughError,
    );
  });

  it.each(["0", "-1", "bad"])(
    "rejects invalid assignment id %s without forwarding",
    async (assignmentId) => {
      const response = await resultRoute.GET(new Request("http://localhost"), {
        params: Promise.resolve({ assignmentId }),
      });

      expect(response.status).toBe(404);
      await expect(response.json()).resolves.toEqual({ detail: "Not found." });
      expect(mockGet).not.toHaveBeenCalled();
    },
  );
});
