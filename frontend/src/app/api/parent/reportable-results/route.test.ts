import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/parent-portal/backend", () => ({
  requestParentPortalBackend: vi.fn(),
}));

import { requestParentPortalBackend } from "@/lib/parent-portal/backend";
import { GET } from "@/app/api/parent/reportable-results/route";

const mockRequestBackend = vi.mocked(requestParentPortalBackend);

beforeEach(() => {
  mockRequestBackend.mockReset();
  mockRequestBackend.mockResolvedValue(new Response(null, { status: 204 }));
});

describe("GET /api/parent/reportable-results", () => {
  it("forwards the exact Django path", async () => {
    await GET();

    expect(mockRequestBackend).toHaveBeenCalledWith(
      expect.objectContaining({
        path: "/api/parent/reportable-results/",
        method: "GET",
      }),
    );
  });

  it("uses the safe parser so legacy upstream scores do not reach the browser", async () => {
    mockRequestBackend.mockImplementationOnce(async (request) => {
      const parsed = request.parseSuccess?.([
        {
          id: 17,
          assignment_id: 30,
          assessment_id: 5,
          assessment_title: "Fractions Quiz",
          student: {
            id: 2,
            username: "student.user",
            first_name: "Sam",
            last_name: "Student",
          },
          submitted_at: "2026-01-01T00:00:00Z",
          earned_points: 8,
          total_points: 10,
          percentage: 80,
          request_id: null,
          request_status: null,
        },
      ]);
      return Response.json(parsed);
    });

    const response = await GET();
    const body = await response.json();

    expect(body).toEqual([
      {
        id: 17,
        assignment_id: 30,
        assessment_id: 5,
        assessment_title: "Fractions Quiz",
        student: {
          id: 2,
          username: "student.user",
          first_name: "Sam",
          last_name: "Student",
        },
        submitted_at: "2026-01-01T00:00:00Z",
        request_id: null,
        request_status: null,
      },
    ]);
    expect(JSON.stringify(body)).not.toContain("earned_points");
    expect(JSON.stringify(body)).not.toContain("total_points");
    expect(JSON.stringify(body)).not.toContain("percentage");
  });
});
