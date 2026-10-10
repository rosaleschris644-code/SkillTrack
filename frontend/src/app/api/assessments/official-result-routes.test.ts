import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/assessments/handlers", () => ({
  handleAssessmentAction: vi.fn(),
  handleAssessmentGet: vi.fn(),
  handleAssessmentMutation: vi.fn(),
}));

vi.mock("@/lib/assessments/backend", () => ({
  requestAssessmentBackend: vi.fn(),
}));

import * as resultRoute from "@/app/api/assessments/[assessmentId]/submissions/[submissionId]/result/route";
import * as recommendationRoute from "@/app/api/assessments/[assessmentId]/submissions/[submissionId]/recommendation/route";
import * as generateRoute from "@/app/api/assessments/[assessmentId]/submissions/[submissionId]/recommendation/generate/route";
import * as gradingRoute from "@/app/api/assessments/[assessmentId]/submissions/[submissionId]/answers/[answerId]/review/route";
import * as suggestionRoute from "@/app/api/assessments/[assessmentId]/submissions/[submissionId]/answers/[answerId]/essay-suggestion/route";
import {
  handleAssessmentAction,
  handleAssessmentGet,
  handleAssessmentMutation,
} from "@/lib/assessments/handlers";
import { requestAssessmentBackend } from "@/lib/assessments/backend";
import {
  parseTeacherRecommendation,
  parseTeacherResultDetail,
  parseGradingApiError,
  parseEssayGradingSuggestion,
  parseEssayGradingSuggestionApiError,
} from "@/lib/assessments/types";

const mockAction = vi.mocked(handleAssessmentAction);
const mockGet = vi.mocked(handleAssessmentGet);
const mockMutation = vi.mocked(handleAssessmentMutation);
const mockBackend = vi.mocked(requestAssessmentBackend);
const context = {
  params: Promise.resolve({ assessmentId: "12", submissionId: "34" }),
};

beforeEach(() => {
  mockAction.mockReset();
  mockGet.mockReset();
  mockMutation.mockReset();
  mockBackend.mockReset();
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

  it("forwards answer grading through strict IDs, success, and conflict parsers", async () => {
    const sentinel = new Response(null, { status: 200 });
    mockBackend.mockResolvedValueOnce(sentinel);
    const request = new Request("http://localhost:3000/api", {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
      },
      body: JSON.stringify({ decision: "accept" }),
    });

    await expect(
      gradingRoute.PATCH(request, {
        params: Promise.resolve({
          assessmentId: "12",
          submissionId: "34",
          answerId: "56",
        }),
      }),
    ).resolves.toBe(sentinel);

    expect(mockBackend).toHaveBeenCalledWith({
      path: "/api/assessments/12/submissions/34/answers/56/review/",
      method: "PATCH",
      body: { decision: "accept" },
      parseSuccess: parseTeacherResultDetail,
      passthroughErrorStatuses: new Set([409]),
      parsePassthroughError: parseGradingApiError,
    });
  });

  it("strictly forwards a complete Essay rubric grading body", async () => {
    const sentinel = new Response(null, { status: 200 });
    mockBackend.mockResolvedValueOnce(sentinel);
    const body = {
      rubric_scores: [
        { criterion_id: 91, points_awarded: 2 },
        { criterion_id: 92, points_awarded: 1 },
      ],
      feedback: "Clear but incomplete.",
    };

    await expect(
      gradingRoute.PATCH(
        new Request("http://localhost:3000/api", {
          method: "PATCH",
          headers: {
            "content-type": "application/json",
            origin: "http://localhost:3000",
          },
          body: JSON.stringify(body),
        }),
        {
          params: Promise.resolve({
            assessmentId: "12",
            submissionId: "34",
            answerId: "56",
          }),
        },
      ),
    ).resolves.toBe(sentinel);
    expect(mockBackend).toHaveBeenCalledWith(
      expect.objectContaining({ body }),
    );
  });

  it("forwards an empty same-origin Essay suggestion request through strict parsers", async () => {
    const sentinel = new Response(null, { status: 200 });
    mockBackend.mockResolvedValueOnce(sentinel);
    const request = new Request("http://localhost:3000/api", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
      },
      body: JSON.stringify({}),
    });

    await expect(
      suggestionRoute.POST(request, {
        params: Promise.resolve({
          assessmentId: "12",
          submissionId: "34",
          answerId: "56",
        }),
      }),
    ).resolves.toBe(sentinel);
    expect(mockBackend).toHaveBeenCalledWith({
      path: "/api/assessments/12/submissions/34/answers/56/essay-suggestion/",
      method: "POST",
      body: {},
      parseSuccess: parseEssayGradingSuggestion,
      passthroughErrorStatuses: new Set([409]),
      typedPassthroughErrorStatuses: new Set([502, 503]),
      parsePassthroughError: parseEssayGradingSuggestionApiError,
    });
  });

  it("rejects cross-origin, nonempty, and invalid-id Essay suggestion requests", async () => {
    const params = {
      assessmentId: "12",
      submissionId: "34",
      answerId: "56",
    };
    const crossOrigin = await suggestionRoute.POST(
      new Request("http://localhost:3000/api", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://attacker.example",
        },
        body: JSON.stringify({}),
      }),
      { params: Promise.resolve(params) },
    );
    expect(crossOrigin.status).toBe(403);

    const nonempty = await suggestionRoute.POST(
      new Request("http://localhost:3000/api", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({ prompt: "unsafe" }),
      }),
      { params: Promise.resolve(params) },
    );
    expect(nonempty.status).toBe(400);

    const invalidId = await suggestionRoute.POST(
      new Request("http://localhost:3000/api", { method: "POST" }),
      { params: Promise.resolve({ ...params, answerId: "0" }) },
    );
    expect(invalidId.status).toBe(404);
    expect(mockBackend).not.toHaveBeenCalled();
  });

  it("rejects incomplete or mixed grading requests before forwarding", async () => {
    const response = await gradingRoute.PATCH(
      new Request("http://localhost:3000/api", {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({
          decision: "accept",
          rubric_scores: [{ criterion_id: 91, points_awarded: 2 }],
          feedback: "",
        }),
      }),
      {
        params: Promise.resolve({
          assessmentId: "12",
          submissionId: "34",
          answerId: "56",
        }),
      },
    );
    expect(response.status).toBe(400);
    expect(mockBackend).not.toHaveBeenCalled();
  });

  it("rejects cross-origin grading mutations before reading or forwarding them", async () => {
    const response = await gradingRoute.PATCH(
      new Request("http://localhost:3000/api", {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          origin: "https://attacker.example",
        },
        body: JSON.stringify({ decision: "accept" }),
      }),
      {
        params: Promise.resolve({
          assessmentId: "12",
          submissionId: "34",
          answerId: "56",
        }),
      },
    );
    expect(response.status).toBe(403);
    expect(mockBackend).not.toHaveBeenCalled();
  });

  it.each(["0", "-1", "bad"])(
    "rejects invalid grading answer id %s locally",
    async (answerId) => {
      const response = await gradingRoute.PATCH(
        new Request("http://localhost", { method: "PATCH" }),
        {
          params: Promise.resolve({
            assessmentId: "12",
            submissionId: "34",
            answerId,
          }),
        },
      );
      expect(response.status).toBe(404);
      expect(mockMutation).not.toHaveBeenCalled();
    },
  );

  it.each(["0", "-1", "bad"])("rejects invalid submission id %s locally", async (submissionId) => {
    const response = await resultRoute.GET(new Request("http://localhost"), {
      params: Promise.resolve({ assessmentId: "12", submissionId }),
    });
    expect(response.status).toBe(404);
    expect(mockGet).not.toHaveBeenCalled();
  });
});
