import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/academics/handlers", () => ({
  handleAcademicsGet: vi.fn(),
  handleAcademicsMutation: vi.fn(),
}));

import * as collectionRoute from "@/app/api/academics/student-enrollments/route";
import * as detailRoute from "@/app/api/academics/student-enrollments/[enrollmentId]/route";
import {
  handleAcademicsGet,
  handleAcademicsMutation,
} from "@/lib/academics/handlers";
import {
  parseStudentEnrollmentList,
  parseStudentEnrollmentRecord,
} from "@/lib/academics/types";

const mockHandleGet = vi.mocked(handleAcademicsGet);
const mockHandleMutation = vi.mocked(handleAcademicsMutation);

beforeEach(() => {
  mockHandleGet.mockReset();
  mockHandleMutation.mockReset();
});

describe("Student Enrollment BFF routes", () => {
  it("forwards collection GET with the strict list parser", async () => {
    const sentinel = new Response(null, { status: 200 });
    mockHandleGet.mockResolvedValueOnce(sentinel);

    const result = await collectionRoute.GET(
      new Request("http://localhost/api/academics/student-enrollments"),
    );

    expect(result).toBe(sentinel);
    expect(mockHandleGet).toHaveBeenCalledWith(
      "/api/academics/student-enrollments/",
      parseStudentEnrollmentList,
    );
  });

  it("forwards only every section query value, including empty values", async () => {
    const sentinel = new Response(null, { status: 400 });
    mockHandleGet.mockResolvedValueOnce(sentinel);
    const request = new Request(
      "http://localhost/api/academics/student-enrollments" +
        "?section=&section=12&unknown=ignored",
    );

    const result = await collectionRoute.GET(request);

    expect(result).toBe(sentinel);
    expect(mockHandleGet).toHaveBeenCalledWith(
      "/api/academics/student-enrollments/?section=&section=12",
      parseStudentEnrollmentList,
    );
  });

  it("forwards a malformed section value exactly to Django", async () => {
    const sentinel = new Response(null, { status: 400 });
    mockHandleGet.mockResolvedValueOnce(sentinel);
    const request = new Request(
      "http://localhost/api/academics/student-enrollments?section=bad",
    );

    const result = await collectionRoute.GET(request);

    expect(result).toBe(sentinel);
    expect(mockHandleGet).toHaveBeenCalledWith(
      "/api/academics/student-enrollments/?section=bad",
      parseStudentEnrollmentList,
    );
  });

  it("forwards POST through the shared mutation handler", async () => {
    const sentinel = new Response(null, { status: 201 });
    mockHandleMutation.mockResolvedValueOnce(sentinel);
    const request = new Request(
      "http://localhost/api/academics/student-enrollments",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student: 32,
          section: 12,
          start_date: "2026-06-01",
          end_date: null,
        }),
      },
    );

    const result = await collectionRoute.POST(request);

    expect(result).toBe(sentinel);
    expect(mockHandleMutation).toHaveBeenCalledWith(
      request,
      "/api/academics/student-enrollments/",
      "POST",
      parseStudentEnrollmentRecord,
    );
  });

  it("validates a positive id and forwards PATCH", async () => {
    const sentinel = new Response(null, { status: 200 });
    mockHandleMutation.mockResolvedValueOnce(sentinel);
    const request = new Request(
      "http://localhost/api/academics/student-enrollments/41",
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ end_date: "2027-02-28" }),
      },
    );

    const result = await detailRoute.PATCH(request, {
      params: Promise.resolve({ enrollmentId: "41" }),
    });

    expect(result).toBe(sentinel);
    expect(mockHandleMutation).toHaveBeenCalledWith(
      request,
      "/api/academics/student-enrollments/41/",
      "PATCH",
      parseStudentEnrollmentRecord,
    );
  });

  it.each(["0", "-1", "not-a-number", "9007199254740992"])(
    "returns local 404 for invalid id %s without forwarding",
    async (enrollmentId) => {
      const response = await detailRoute.PATCH(
        new Request(
          `http://localhost/api/academics/student-enrollments/${enrollmentId}`,
          { method: "PATCH" },
        ),
        { params: Promise.resolve({ enrollmentId }) },
      );

      expect(response.status).toBe(404);
      expect(mockHandleMutation).not.toHaveBeenCalled();
    },
  );

  it("leaves unsupported methods unexported", () => {
    expect((collectionRoute as Record<string, unknown>).DELETE).toBeUndefined();
    expect((collectionRoute as Record<string, unknown>).PUT).toBeUndefined();
    expect((detailRoute as Record<string, unknown>).GET).toBeUndefined();
    expect((detailRoute as Record<string, unknown>).POST).toBeUndefined();
    expect((detailRoute as Record<string, unknown>).DELETE).toBeUndefined();
    expect((detailRoute as Record<string, unknown>).PUT).toBeUndefined();
  });
});
