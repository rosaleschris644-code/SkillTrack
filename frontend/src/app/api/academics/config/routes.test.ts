import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/academics/handlers", () => ({
  buildAcademicsListPath: vi.fn(),
  handleAcademicsGet: vi.fn(),
}));

import {
  buildAcademicsListPath,
  handleAcademicsGet,
} from "@/lib/academics/handlers";
import * as gradeLevelsRoute from "@/app/api/academics/config/grade-levels/route";
import * as subjectsRoute from "@/app/api/academics/config/subjects/route";
import * as frameworksRoute from "@/app/api/academics/config/frameworks/route";
import * as curriculumSubjectsRoute from "@/app/api/academics/config/curriculum-subjects/route";

const mockBuildPath = vi.mocked(buildAcademicsListPath);
const mockHandleGet = vi.mocked(handleAcademicsGet);

const MUTATION_METHODS = ["POST", "PUT", "PATCH", "DELETE"] as const;

const ROUTES = [
  {
    label: "grade-levels",
    module: gradeLevelsRoute,
    djangoPath: "/api/academics/config/grade-levels/",
    allowedParams: ["include_inactive"],
  },
  {
    label: "subjects",
    module: subjectsRoute,
    djangoPath: "/api/academics/config/subjects/",
    allowedParams: ["include_inactive"],
  },
  {
    label: "frameworks",
    module: frameworksRoute,
    djangoPath: "/api/academics/config/frameworks/",
    allowedParams: ["include_inactive"],
  },
  {
    label: "curriculum-subjects",
    module: curriculumSubjectsRoute,
    djangoPath: "/api/academics/config/curriculum-subjects/",
    allowedParams: [
      "include_inactive",
      "framework",
      "grade_level",
      "subject",
      "course_type",
      "track",
    ],
  },
] as const;

beforeEach(() => {
  mockBuildPath.mockReset();
  mockHandleGet.mockReset();
});

describe.each(ROUTES)(
  "$label proxy route",
  ({ module, djangoPath, allowedParams }) => {
    it("exports only GET — no mutation HTTP methods", () => {
      expect(typeof module.GET).toBe("function");
      for (const method of MUTATION_METHODS) {
        expect((module as Record<string, unknown>)[method]).toBeUndefined();
      }
    });

    it("builds the outgoing path using the route's own allow-list and forwards it to handleAcademicsGet", async () => {
      mockBuildPath.mockReturnValue(`${djangoPath}?include_inactive=true`);
      mockHandleGet.mockResolvedValue(new Response(null, { status: 204 }));

      const request = new Request(
        "http://localhost/api/academics/config/x?include_inactive=true&framework=1",
      );
      await module.GET(request);

      expect(mockBuildPath).toHaveBeenCalledTimes(1);
      expect(mockBuildPath).toHaveBeenCalledWith(
        djangoPath,
        request.url,
        allowedParams,
      );

      expect(mockHandleGet).toHaveBeenCalledTimes(1);
      const [forwardedPath] = mockHandleGet.mock.calls[0];
      expect(forwardedPath).toBe(`${djangoPath}?include_inactive=true`);
    });

    it("never exposes a backend base URL — only a relative Django path is ever forwarded", async () => {
      mockBuildPath.mockReturnValue(djangoPath);
      mockHandleGet.mockResolvedValue(new Response(null, { status: 204 }));

      await module.GET(new Request("http://localhost/api/academics/config/x"));

      const [forwardedPath] = mockHandleGet.mock.calls[0];
      expect(forwardedPath).not.toMatch(/^https?:\/\//);
    });

    it("returns exactly what handleAcademicsGet resolves to, with no extra transformation", async () => {
      mockBuildPath.mockReturnValue(djangoPath);
      const sentinel = new Response(JSON.stringify([{ id: 1 }]), {
        status: 200,
      });
      mockHandleGet.mockResolvedValue(sentinel);

      const result = await module.GET(
        new Request("http://localhost/api/academics/config/x"),
      );

      expect(result).toBe(sentinel);
    });
  },
);
