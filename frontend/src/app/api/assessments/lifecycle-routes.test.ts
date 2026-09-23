import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/assessments/handlers", () => ({
  handleAssessmentAction: vi.fn(),
  handleAssessmentGet: vi.fn(),
}));

import * as closeRoute from "@/app/api/assessments/[assessmentId]/close/route";
import * as archiveRoute from "@/app/api/assessments/[assessmentId]/archive/route";
import * as managedRoute from "@/app/api/assessments/managed/route";
import {
  handleAssessmentAction,
  handleAssessmentGet,
} from "@/lib/assessments/handlers";
import {
  parseAssessmentLifecycleApiError,
  parseAssessmentLifecycleResult,
  parseAssessmentArchiveApiError,
  parseAssessmentArchiveResult,
  parseManagedAssessmentList,
} from "@/lib/assessments/types";

const mockAction = vi.mocked(handleAssessmentAction);
const mockGet = vi.mocked(handleAssessmentGet);

beforeEach(() => {
  mockAction.mockReset();
  mockGet.mockReset();
});

describe("assessment lifecycle BFF routes", () => {
  it("forwards the managed list through its strict parser", async () => {
    const sentinel = new Response(null, { status: 200 });
    mockGet.mockResolvedValueOnce(sentinel);
    await expect(managedRoute.GET()).resolves.toBe(sentinel);
    expect(mockGet).toHaveBeenCalledWith(
      "/api/assessments/managed/",
      parseManagedAssessmentList,
    );
  });

  it("forwards close as a no-body action with strict conflict parsing", async () => {
    const sentinel = new Response(null, { status: 200 });
    mockAction.mockResolvedValueOnce(sentinel);
    const request = new Request("http://localhost/api/assessments/12/close", {
      method: "POST",
      body: JSON.stringify({ ignored: true }),
    });

    await expect(
      closeRoute.POST(request, {
        params: Promise.resolve({ assessmentId: "12" }),
      }),
    ).resolves.toBe(sentinel);
    expect(mockAction).toHaveBeenCalledWith(
      request,
      "/api/assessments/12/close/",
      parseAssessmentLifecycleResult,
      new Set([409]),
      parseAssessmentLifecycleApiError,
    );
  });

  it("forwards archive as a no-body action with strict archived parsing", async () => {
    const sentinel = new Response(null, { status: 200 });
    mockAction.mockResolvedValueOnce(sentinel);
    const request = new Request("http://localhost/api/assessments/12/archive", { method: "POST" });
    await expect(archiveRoute.POST(request, { params: Promise.resolve({ assessmentId: "12" }) })).resolves.toBe(sentinel);
    expect(mockAction).toHaveBeenCalledWith(request, "/api/assessments/12/archive/", parseAssessmentArchiveResult, new Set([409]), parseAssessmentArchiveApiError);
  });

  it.each(["0", "-1", "bad"])("rejects invalid close id %s", async (assessmentId) => {
    const response = await closeRoute.POST(
      new Request(`http://localhost/api/assessments/${assessmentId}/close`, {
        method: "POST",
      }),
      { params: Promise.resolve({ assessmentId }) },
    );
    expect(response.status).toBe(404);
    expect(mockAction).not.toHaveBeenCalled();
  });

  it.each(["0", "-1", "bad"])("rejects invalid archive id %s", async (assessmentId) => {
    const response = await archiveRoute.POST(
      new Request(`http://localhost/api/assessments/${assessmentId}/archive`, { method: "POST" }),
      { params: Promise.resolve({ assessmentId }) },
    );
    expect(response.status).toBe(404);
    expect(mockAction).not.toHaveBeenCalled();
  });

  it("exports no unsupported lifecycle methods", () => {
    expect((closeRoute as Record<string, unknown>).GET).toBeUndefined();
    expect((closeRoute as Record<string, unknown>).PATCH).toBeUndefined();
    expect((closeRoute as Record<string, unknown>).DELETE).toBeUndefined();
    expect((archiveRoute as Record<string, unknown>).GET).toBeUndefined();
    expect((archiveRoute as Record<string, unknown>).PATCH).toBeUndefined();
    expect((archiveRoute as Record<string, unknown>).DELETE).toBeUndefined();
  });
});
