import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/academics/handlers", () => ({
  handleAcademicsGet: vi.fn(),
  handleAcademicsMutation: vi.fn(),
}));

import * as collectionRoute from "@/app/api/academics/sections/route";
import * as detailRoute from "@/app/api/academics/sections/[sectionId]/route";
import {
  handleAcademicsGet,
  handleAcademicsMutation,
} from "@/lib/academics/handlers";
import {
  parseSectionList,
  parseSectionRecord,
} from "@/lib/academics/types";

const mockHandleGet = vi.mocked(handleAcademicsGet);
const mockHandleMutation = vi.mocked(handleAcademicsMutation);

beforeEach(() => {
  mockHandleGet.mockReset();
  mockHandleMutation.mockReset();
});

describe("Section BFF routes", () => {
  it("forwards list requests with the strict Section list parser", async () => {
    const sentinel = new Response(null, { status: 200 });
    mockHandleGet.mockResolvedValueOnce(sentinel);

    const result = await collectionRoute.GET();

    expect(result).toBe(sentinel);
    expect(mockHandleGet).toHaveBeenCalledWith(
      "/api/academics/sections/",
      parseSectionList,
    );
  });

  it("forwards create requests through the shared mutation handler", async () => {
    const sentinel = new Response(null, { status: 201 });
    mockHandleMutation.mockResolvedValueOnce(sentinel);
    const request = new Request("http://localhost/api/academics/sections", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Rizal",
        academic_year: 4,
        grade_level: 7,
      }),
    });

    const result = await collectionRoute.POST(request);

    expect(result).toBe(sentinel);
    expect(mockHandleMutation).toHaveBeenCalledWith(
      request,
      "/api/academics/sections/",
      "POST",
      parseSectionRecord,
    );
  });

  it("validates the resource id and forwards patch requests", async () => {
    const sentinel = new Response(null, { status: 200 });
    mockHandleMutation.mockResolvedValueOnce(sentinel);
    const request = new Request("http://localhost/api/academics/sections/12", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Mabini" }),
    });

    const result = await detailRoute.PATCH(request, {
      params: Promise.resolve({ sectionId: "12" }),
    });

    expect(result).toBe(sentinel);
    expect(mockHandleMutation).toHaveBeenCalledWith(
      request,
      "/api/academics/sections/12/",
      "PATCH",
      parseSectionRecord,
    );
  });

  it.each(["0", "-1", "not-a-number"])(
    "returns 404 for invalid resource id %s without forwarding",
    async (sectionId) => {
      const request = new Request(
        `http://localhost/api/academics/sections/${sectionId}`,
        { method: "PATCH" },
      );

      const response = await detailRoute.PATCH(request, {
        params: Promise.resolve({ sectionId }),
      });

      expect(response.status).toBe(404);
      expect(mockHandleMutation).not.toHaveBeenCalled();
    },
  );

  it("exports no delete action", () => {
    expect((collectionRoute as Record<string, unknown>).DELETE).toBeUndefined();
    expect((detailRoute as Record<string, unknown>).DELETE).toBeUndefined();
  });
});
