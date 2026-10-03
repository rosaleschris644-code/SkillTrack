import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/assessments/handlers", () => ({
  handleAssessmentEmptyBodyAction: vi.fn(),
}));

import * as route from "@/app/api/assessments/[assessmentId]/assignments/[assignmentId]/grant-retake/route";
import { handleAssessmentEmptyBodyAction } from "@/lib/assessments/handlers";
import {
  parseRetakeGrantApiError,
  parseRetakeGrantRecord,
} from "@/lib/assessments/types";

const mockAction = vi.mocked(handleAssessmentEmptyBodyAction);

beforeEach(() => mockAction.mockReset());

describe("retake grant BFF route", () => {
  it("forwards the exact empty-body action through strict parsers", async () => {
    const sentinel = new Response(null, { status: 200 });
    mockAction.mockResolvedValueOnce(sentinel);
    const request = new Request(
      "http://localhost/api/assessments/12/assignments/34/grant-retake",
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
      route.POST(request, {
        params: Promise.resolve({ assessmentId: "12", assignmentId: "34" }),
      }),
    ).resolves.toBe(sentinel);
    expect(mockAction).toHaveBeenCalledWith(
      request,
      "/api/assessments/12/assignments/34/grant-retake/",
      parseRetakeGrantRecord,
      new Set([409]),
      parseRetakeGrantApiError,
    );
  });

  it.each([
    ["0", "34"],
    ["12", "0"],
    ["bad", "34"],
    ["12", "bad"],
  ])(
    "rejects invalid ids %s/%s before forwarding",
    async (assessmentId, assignmentId) => {
      const response = await route.POST(
        new Request("http://localhost/api/retake", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        }),
        { params: Promise.resolve({ assessmentId, assignmentId }) },
      );

      expect(response.status).toBe(404);
      expect(mockAction).not.toHaveBeenCalled();
    },
  );

  it("exports POST only", () => {
    expect((route as Record<string, unknown>).GET).toBeUndefined();
    expect((route as Record<string, unknown>).PUT).toBeUndefined();
    expect((route as Record<string, unknown>).PATCH).toBeUndefined();
    expect((route as Record<string, unknown>).DELETE).toBeUndefined();
  });
});
