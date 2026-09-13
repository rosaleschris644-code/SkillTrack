import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/academics/handlers", () => ({
  handleAcademicsGet: vi.fn(),
  handleAcademicsMutation: vi.fn(),
}));

import * as collectionRoute from "@/app/api/academics/teaching-classes/route";
import * as detailRoute from "@/app/api/academics/teaching-classes/[teachingClassId]/route";
import {
  handleAcademicsGet,
  handleAcademicsMutation,
} from "@/lib/academics/handlers";
import {
  parseTeachingClassList,
  parseTeachingClassRecord,
} from "@/lib/academics/types";

const mockHandleGet = vi.mocked(handleAcademicsGet);
const mockHandleMutation = vi.mocked(handleAcademicsMutation);

beforeEach(() => {
  mockHandleGet.mockReset();
  mockHandleMutation.mockReset();
});

describe("Teaching Class BFF routes", () => {
  it("forwards GET with the strict Teaching Class list parser", async () => {
    const sentinel = new Response(null, { status: 200 });
    mockHandleGet.mockResolvedValueOnce(sentinel);

    const result = await collectionRoute.GET();

    expect(result).toBe(sentinel);
    expect(mockHandleGet).toHaveBeenCalledWith(
      "/api/academics/teaching-classes/",
      parseTeachingClassList,
    );
  });

  it("forwards POST and its body through the shared mutation handler", async () => {
    const sentinel = new Response(null, { status: 201 });
    mockHandleMutation.mockResolvedValueOnce(sentinel);
    const body = { section: 12, subject: 9, is_active: true };
    const request = new Request(
      "http://localhost/api/academics/teaching-classes",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    );

    const result = await collectionRoute.POST(request);

    expect(result).toBe(sentinel);
    expect(mockHandleMutation).toHaveBeenCalledWith(
      request,
      "/api/academics/teaching-classes/",
      "POST",
      parseTeachingClassRecord,
    );
    const forwardedRequest = mockHandleMutation.mock.calls[0][0];
    await expect(forwardedRequest.json()).resolves.toEqual(body);
  });

  it("validates a positive id and forwards PATCH", async () => {
    const sentinel = new Response(null, { status: 200 });
    mockHandleMutation.mockResolvedValueOnce(sentinel);
    const request = new Request(
      "http://localhost/api/academics/teaching-classes/18",
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: false }),
      },
    );

    const result = await detailRoute.PATCH(request, {
      params: Promise.resolve({ teachingClassId: "18" }),
    });

    expect(result).toBe(sentinel);
    expect(mockHandleMutation).toHaveBeenCalledWith(
      request,
      "/api/academics/teaching-classes/18/",
      "PATCH",
      parseTeachingClassRecord,
    );
  });

  it.each(["0", "-1", "not-a-number"])(
    "returns 404 for invalid id %s before forwarding",
    async (teachingClassId) => {
      const request = new Request(
        `http://localhost/api/academics/teaching-classes/${teachingClassId}`,
        { method: "PATCH" },
      );

      const response = await detailRoute.PATCH(request, {
        params: Promise.resolve({ teachingClassId }),
      });

      expect(response.status).toBe(404);
      expect(mockHandleMutation).not.toHaveBeenCalled();
    },
  );

  it("returns the shared safe backend error response unchanged", async () => {
    const sentinel = Response.json(
      { subject: ["Select an active subject."] },
      { status: 400 },
    );
    mockHandleMutation.mockResolvedValueOnce(sentinel);
    const request = new Request(
      "http://localhost/api/academics/teaching-classes",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ section: 12, subject: 9, is_active: true }),
      },
    );

    const response = await collectionRoute.POST(request);

    expect(response).toBe(sentinel);
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      subject: ["Select an active subject."],
    });
  });

  it("exports no DELETE action", () => {
    expect((collectionRoute as Record<string, unknown>).DELETE).toBeUndefined();
    expect((detailRoute as Record<string, unknown>).DELETE).toBeUndefined();
  });
});
