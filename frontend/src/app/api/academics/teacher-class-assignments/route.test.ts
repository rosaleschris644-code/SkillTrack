import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/academics/handlers", () => ({
  handleAcademicsDelete: vi.fn(),
  handleAcademicsGet: vi.fn(),
  handleAcademicsMutation: vi.fn(),
}));

import * as collectionRoute from "@/app/api/academics/teacher-class-assignments/route";
import * as detailRoute from "@/app/api/academics/teacher-class-assignments/[assignmentId]/route";
import {
  handleAcademicsDelete,
  handleAcademicsGet,
  handleAcademicsMutation,
} from "@/lib/academics/handlers";
import {
  parseTeacherClassAssignmentList,
  parseTeacherClassAssignmentRecord,
} from "@/lib/academics/types";

const mockHandleDelete = vi.mocked(handleAcademicsDelete);
const mockHandleGet = vi.mocked(handleAcademicsGet);
const mockHandleMutation = vi.mocked(handleAcademicsMutation);

beforeEach(() => {
  mockHandleDelete.mockReset();
  mockHandleGet.mockReset();
  mockHandleMutation.mockReset();
});

describe("Teacher Class Assignment BFF routes", () => {
  it("forwards collection GET with the strict list parser", async () => {
    const sentinel = new Response(null, { status: 200 });
    mockHandleGet.mockResolvedValueOnce(sentinel);
    const request = new Request(
      "http://localhost/api/academics/teacher-class-assignments",
    );

    const result = await collectionRoute.GET(request);

    expect(result).toBe(sentinel);
    expect(mockHandleGet).toHaveBeenCalledWith(
      "/api/academics/teacher-class-assignments/",
      parseTeacherClassAssignmentList,
    );
  });

  it("forwards only every teaching_class query value", async () => {
    const sentinel = new Response(null, { status: 400 });
    mockHandleGet.mockResolvedValueOnce(sentinel);
    const request = new Request(
      "http://localhost/api/academics/teacher-class-assignments" +
        "?teaching_class=&teaching_class=18&unknown=ignored",
    );

    const result = await collectionRoute.GET(request);

    expect(result).toBe(sentinel);
    expect(mockHandleGet).toHaveBeenCalledWith(
      "/api/academics/teacher-class-assignments/" +
        "?teaching_class=&teaching_class=18",
      parseTeacherClassAssignmentList,
    );
  });

  it("forwards POST through the shared mutation handler", async () => {
    const sentinel = new Response(null, { status: 201 });
    mockHandleMutation.mockResolvedValueOnce(sentinel);
    const body = {
      teaching_class: 18,
      teacher: 31,
      role: "PRIMARY",
      start_date: "2026-06-01",
      end_date: null,
    };
    const request = new Request(
      "http://localhost/api/academics/teacher-class-assignments",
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
      "/api/academics/teacher-class-assignments/",
      "POST",
      parseTeacherClassAssignmentRecord,
    );
  });

  it("validates a positive id and forwards PATCH", async () => {
    const sentinel = new Response(null, { status: 200 });
    mockHandleMutation.mockResolvedValueOnce(sentinel);
    const request = new Request(
      "http://localhost/api/academics/teacher-class-assignments/27",
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ end_date: "2027-02-28" }),
      },
    );

    const result = await detailRoute.PATCH(request, {
      params: Promise.resolve({ assignmentId: "27" }),
    });

    expect(result).toBe(sentinel);
    expect(mockHandleMutation).toHaveBeenCalledWith(
      request,
      "/api/academics/teacher-class-assignments/27/",
      "PATCH",
      parseTeacherClassAssignmentRecord,
    );
  });

  it("forwards DELETE and preserves an empty 204 response", async () => {
    const sentinel = new Response(null, { status: 204 });
    mockHandleDelete.mockResolvedValueOnce(sentinel);
    const request = new Request(
      "http://localhost/api/academics/teacher-class-assignments/27",
      { method: "DELETE" },
    );

    const result = await detailRoute.DELETE(request, {
      params: Promise.resolve({ assignmentId: "27" }),
    });

    expect(result).toBe(sentinel);
    expect(result.status).toBe(204);
    expect(mockHandleDelete).toHaveBeenCalledWith(
      request,
      "/api/academics/teacher-class-assignments/27/",
    );
  });

  it("preserves a structured backend DELETE validation response", async () => {
    const sentinel = Response.json(
      {
        teaching_class: [
          "This change would leave a co-teacher assignment without coverage.",
        ],
      },
      { status: 400 },
    );
    mockHandleDelete.mockResolvedValueOnce(sentinel);
    const request = new Request(
      "http://localhost/api/academics/teacher-class-assignments/27",
      { method: "DELETE" },
    );

    const result = await detailRoute.DELETE(request, {
      params: Promise.resolve({ assignmentId: "27" }),
    });

    expect(result).toBe(sentinel);
    expect(result.status).toBe(400);
    await expect(result.json()).resolves.toEqual({
      teaching_class: [
        "This change would leave a co-teacher assignment without coverage.",
      ],
    });
  });

  it.each(["0", "-1", "not-a-number"])(
    "returns local 404 for invalid id %s without forwarding",
    async (assignmentId) => {
      const context = { params: Promise.resolve({ assignmentId }) };
      const patchResponse = await detailRoute.PATCH(
        new Request(
          `http://localhost/api/academics/teacher-class-assignments/${assignmentId}`,
          { method: "PATCH" },
        ),
        context,
      );
      const deleteResponse = await detailRoute.DELETE(
        new Request(
          `http://localhost/api/academics/teacher-class-assignments/${assignmentId}`,
          { method: "DELETE" },
        ),
        { params: Promise.resolve({ assignmentId }) },
      );

      expect(patchResponse.status).toBe(404);
      expect(deleteResponse.status).toBe(404);
      expect(mockHandleMutation).not.toHaveBeenCalled();
      expect(mockHandleDelete).not.toHaveBeenCalled();
    },
  );

  it("leaves unsupported methods unexported", () => {
    expect((collectionRoute as Record<string, unknown>).DELETE).toBeUndefined();
    expect((collectionRoute as Record<string, unknown>).PUT).toBeUndefined();
    expect((detailRoute as Record<string, unknown>).PUT).toBeUndefined();
  });
});
