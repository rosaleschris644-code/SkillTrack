import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/assessments/handlers", () => ({
  handleAssessmentEmptyBodyAction: vi.fn(),
}));

import { POST } from "@/app/api/assessments/[assessmentId]/duplicate/route";
import { handleAssessmentEmptyBodyAction } from "@/lib/assessments/handlers";
import {
  parseAssessmentDuplicateApiError,
  parseAssessmentDuplicateResult,
} from "@/lib/assessments/types";

const mockAction = vi.mocked(handleAssessmentEmptyBodyAction);

beforeEach(() => {
  mockAction.mockReset();
});

describe("assessment duplicate BFF route", () => {
  it("uses the exact empty-body, success, and bounded-error contracts", async () => {
    const sentinel = new Response(null, { status: 201 });
    mockAction.mockResolvedValueOnce(sentinel);
    const request = new Request(
      "http://localhost/api/assessments/12/duplicate",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "http://localhost",
        },
        body: "{}",
      },
    );

    await expect(
      POST(request, { params: Promise.resolve({ assessmentId: "12" }) }),
    ).resolves.toBe(sentinel);
    expect(mockAction).toHaveBeenCalledWith(
      request,
      "/api/assessments/12/duplicate/",
      parseAssessmentDuplicateResult,
      new Set([400, 404, 409]),
      parseAssessmentDuplicateApiError,
      new Set([201]),
    );
  });

  it.each(["0", "-1", "1.5", "9007199254740992", "bad"])(
    "rejects invalid resource ID %s without contacting Django",
    async (assessmentId) => {
      const response = await POST(
        new Request(
          `http://localhost/api/assessments/${assessmentId}/duplicate`,
          { method: "POST" },
        ),
        { params: Promise.resolve({ assessmentId }) },
      );
      expect(response.status).toBe(404);
      expect(mockAction).not.toHaveBeenCalled();
    },
  );
});
