import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/assessments/handlers", () => ({
  handleAssessmentAction: vi.fn(),
  handleAssessmentGet: vi.fn(),
  handleAssessmentMutation: vi.fn(),
}));

import * as resultRoute from "@/app/api/assessments/[assessmentId]/submissions/[submissionId]/result/route";
import * as recommendationRoute from "@/app/api/assessments/[assessmentId]/submissions/[submissionId]/recommendation/route";
import * as generateRoute from "@/app/api/assessments/[assessmentId]/submissions/[submissionId]/recommendation/generate/route";
import {
  handleAssessmentAction,
  handleAssessmentGet,
  handleAssessmentMutation,
} from "@/lib/assessments/handlers";
import {
  parseTeacherRecommendation,
  parseTeacherResultDetail,
} from "@/lib/assessments/types";

const mockAction = vi.mocked(handleAssessmentAction);
const mockGet = vi.mocked(handleAssessmentGet);
const mockMutation = vi.mocked(handleAssessmentMutation);
const context = {
  params: Promise.resolve({ assessmentId: "12", submissionId: "34" }),
};

beforeEach(() => {
  mockAction.mockReset();
  mockGet.mockReset();
  mockMutation.mockReset();
});

describe("official result submission-specific BFF routes", () => {
  it("forwards exact result reads through the strict parser", async () => {
    const sentinel = new Response(null, { status: 200 });
    mockGet.mockResolvedValueOnce(sentinel);
    await expect(resultRoute.GET(new Request("http://localhost"), context)).resolves.toBe(sentinel);
    expect(mockGet).toHaveBeenCalledWith(
      "/api/assessments/12/submissions/34/result/",
      parseTeacherResultDetail,
    );
  });

  it("forwards exact recommendation read, review, and generation", async () => {
    const sentinel = new Response(null, { status: 200 });
    mockGet.mockResolvedValueOnce(sentinel);
    mockMutation.mockResolvedValueOnce(sentinel);
    mockAction.mockResolvedValueOnce(sentinel);
    const request = new Request("http://localhost", { method: "PATCH" });
    await recommendationRoute.GET(new Request("http://localhost"), context);
    await recommendationRoute.PATCH(request, context);
    await generateRoute.POST(new Request("http://localhost", { method: "POST" }), context);
    expect(mockGet).toHaveBeenCalledWith(
      "/api/assessments/12/submissions/34/recommendation/",
      parseTeacherRecommendation,
    );
    expect(mockMutation.mock.calls[0]?.slice(0, 4)).toEqual([
      request,
      "/api/assessments/12/submissions/34/recommendation/",
      "PATCH",
      parseTeacherRecommendation,
    ]);
    expect(mockAction.mock.calls[0]?.slice(1, 3)).toEqual([
      "/api/assessments/12/submissions/34/recommendation/generate/",
      parseTeacherRecommendation,
    ]);
  });

  it.each(["0", "-1", "bad"])("rejects invalid submission id %s locally", async (submissionId) => {
    const response = await resultRoute.GET(new Request("http://localhost"), {
      params: Promise.resolve({ assessmentId: "12", submissionId }),
    });
    expect(response.status).toBe(404);
    expect(mockGet).not.toHaveBeenCalled();
  });
});
