import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/academics/handlers", () => ({
  handleAcademicsGet: vi.fn(),
  handleAcademicsMutation: vi.fn(),
}));

import * as collectionRoute from "@/app/api/academics/academic-years/route";
import * as detailRoute from "@/app/api/academics/academic-years/[academicYearId]/route";
import * as activateRoute from "@/app/api/academics/academic-years/[academicYearId]/activate/route";
import {
  handleAcademicsGet,
  handleAcademicsMutation,
} from "@/lib/academics/handlers";
import {
  parseAcademicYearList,
  parseAcademicYearRecord,
} from "@/lib/academics/types";

const mockHandleGet = vi.mocked(handleAcademicsGet);
const mockHandleMutation = vi.mocked(handleAcademicsMutation);

beforeEach(() => {
  mockHandleGet.mockReset();
  mockHandleMutation.mockReset();
});

describe("Academic Year BFF routes", () => {
  it("forwards the list request with the strict list parser", async () => {
    const sentinel = new Response(null, { status: 200 });
    mockHandleGet.mockResolvedValueOnce(sentinel);

    const result = await collectionRoute.GET();

    expect(result).toBe(sentinel);
    expect(mockHandleGet).toHaveBeenCalledWith(
      "/api/academics/academic-years/",
      parseAcademicYearList,
    );
  });

  it("forwards create through the mutation handler", async () => {
    const sentinel = new Response(null, { status: 201 });
    mockHandleMutation.mockResolvedValueOnce(sentinel);
    const request = new Request("http://localhost/api/academics/academic-years", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "2026-2027" }),
    });

    const result = await collectionRoute.POST(request);

    expect(result).toBe(sentinel);
    expect(mockHandleMutation).toHaveBeenCalledWith(
      request,
      "/api/academics/academic-years/",
      "POST",
      parseAcademicYearRecord,
    );
  });

  it("forwards patch with a validated resource id", async () => {
    const sentinel = new Response(null, { status: 200 });
    mockHandleMutation.mockResolvedValueOnce(sentinel);
    const request = new Request(
      "http://localhost/api/academics/academic-years/14",
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Updated" }),
      },
    );

    const result = await detailRoute.PATCH(request, {
      params: Promise.resolve({ academicYearId: "14" }),
    });

    expect(result).toBe(sentinel);
    expect(mockHandleMutation).toHaveBeenCalledWith(
      request,
      "/api/academics/academic-years/14/",
      "PATCH",
      parseAcademicYearRecord,
    );
  });

  it("forwards activation through the mutation handler", async () => {
    const sentinel = new Response(null, { status: 200 });
    mockHandleMutation.mockResolvedValueOnce(sentinel);
    const request = new Request(
      "http://localhost/api/academics/academic-years/14/activate",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      },
    );

    const result = await activateRoute.POST(request, {
      params: Promise.resolve({ academicYearId: "14" }),
    });

    expect(result).toBe(sentinel);
    expect(mockHandleMutation).toHaveBeenCalledWith(
      request,
      "/api/academics/academic-years/14/activate/",
      "POST",
      parseAcademicYearRecord,
    );
  });

  it.each(["0", "-1", "not-a-number"])(
    "rejects invalid detail id %s before forwarding",
    async (academicYearId) => {
      const request = new Request(
        `http://localhost/api/academics/academic-years/${academicYearId}`,
        { method: "PATCH" },
      );

      const response = await detailRoute.PATCH(request, {
        params: Promise.resolve({ academicYearId }),
      });

      expect(response.status).toBe(404);
      expect(mockHandleMutation).not.toHaveBeenCalled();
    },
  );

  it("exports no delete or deactivate action", () => {
    expect((collectionRoute as Record<string, unknown>).DELETE).toBeUndefined();
    expect((detailRoute as Record<string, unknown>).DELETE).toBeUndefined();
    expect((activateRoute as Record<string, unknown>).DELETE).toBeUndefined();
  });
});
