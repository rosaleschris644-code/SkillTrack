import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/academics/handlers", () => ({
  buildAcademicsListPath: vi.fn(),
  handleAcademicsGet: vi.fn(),
  handleAcademicsMutation: vi.fn(),
  handleAcademicsDelete: vi.fn(),
}));

import {
  buildAcademicsListPath,
  handleAcademicsDelete,
  handleAcademicsGet,
  handleAcademicsMutation,
} from "@/lib/academics/handlers";
import {
  parseCurriculumDeletionPreview,
  parseCurriculumFrameworkRecord,
  parseCurriculumSubjectRecord,
  parseGradeLevelRecord,
  parseSubjectRecord,
} from "@/lib/academics/types";
import * as gradeLevelsRoute from "@/app/api/academics/config/grade-levels/route";
import * as gradeLevelDetailRoute from "@/app/api/academics/config/grade-levels/[gradeLevelId]/route";
import * as gradeLevelDeletionPreviewRoute from "@/app/api/academics/config/grade-levels/[gradeLevelId]/deletion-preview/route";
import * as subjectsRoute from "@/app/api/academics/config/subjects/route";
import * as subjectDetailRoute from "@/app/api/academics/config/subjects/[subjectId]/route";
import * as subjectDeletionPreviewRoute from "@/app/api/academics/config/subjects/[subjectId]/deletion-preview/route";
import * as frameworksRoute from "@/app/api/academics/config/frameworks/route";
import * as frameworkDetailRoute from "@/app/api/academics/config/frameworks/[frameworkId]/route";
import * as frameworkDeletionPreviewRoute from "@/app/api/academics/config/frameworks/[frameworkId]/deletion-preview/route";
import * as curriculumSubjectsRoute from "@/app/api/academics/config/curriculum-subjects/route";
import * as curriculumSubjectDetailRoute from "@/app/api/academics/config/curriculum-subjects/[curriculumSubjectId]/route";
import * as curriculumSubjectDeletionPreviewRoute from "@/app/api/academics/config/curriculum-subjects/[curriculumSubjectId]/deletion-preview/route";

const mockBuildPath = vi.mocked(buildAcademicsListPath);
const mockHandleGet = vi.mocked(handleAcademicsGet);
const mockHandleMutation = vi.mocked(handleAcademicsMutation);
const mockHandleDelete = vi.mocked(handleAcademicsDelete);

const ALL_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

const ROUTES = [
  {
    label: "grade-levels",
    module: gradeLevelsRoute,
    djangoPath: "/api/academics/config/grade-levels/",
    allowedParams: ["include_inactive"],
    supportedMethods: ["GET", "POST"],
  },
  {
    label: "subjects",
    module: subjectsRoute,
    djangoPath: "/api/academics/config/subjects/",
    allowedParams: ["include_inactive"],
    supportedMethods: ["GET", "POST"],
  },
  {
    label: "frameworks",
    module: frameworksRoute,
    djangoPath: "/api/academics/config/frameworks/",
    allowedParams: ["include_inactive"],
    supportedMethods: ["GET", "POST"],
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
    supportedMethods: ["GET", "POST"],
  },
] as const;

const DETAIL_ROUTES = [
  {
    label: "grade-levels/[gradeLevelId]",
    module: gradeLevelDetailRoute,
    djangoPath: "/api/academics/config/grade-levels",
  },
  {
    label: "frameworks/[frameworkId]",
    module: frameworkDetailRoute,
    djangoPath: "/api/academics/config/frameworks",
  },
  {
    label: "subjects/[subjectId]",
    module: subjectDetailRoute,
    djangoPath: "/api/academics/config/subjects",
  },
  {
    label: "curriculum-subjects/[curriculumSubjectId]",
    module: curriculumSubjectDetailRoute,
    djangoPath: "/api/academics/config/curriculum-subjects",
  },
] as const;

const PREVIEW_ROUTES = [
  {
    label: "grade-levels/[gradeLevelId]/deletion-preview",
    module: gradeLevelDeletionPreviewRoute,
    paramName: "gradeLevelId",
    djangoPath: "/api/academics/config/grade-levels",
  },
  {
    label: "frameworks/[frameworkId]/deletion-preview",
    module: frameworkDeletionPreviewRoute,
    paramName: "frameworkId",
    djangoPath: "/api/academics/config/frameworks",
  },
  {
    label: "subjects/[subjectId]/deletion-preview",
    module: subjectDeletionPreviewRoute,
    paramName: "subjectId",
    djangoPath: "/api/academics/config/subjects",
  },
  {
    label: "curriculum-subjects/[curriculumSubjectId]/deletion-preview",
    module: curriculumSubjectDeletionPreviewRoute,
    paramName: "curriculumSubjectId",
    djangoPath: "/api/academics/config/curriculum-subjects",
  },
] as const;

type PreviewRoute = (typeof PREVIEW_ROUTES)[number];

function callPreviewGet(
  route: PreviewRoute,
  request: Request,
  value: string,
) {
  switch (route.paramName) {
    case "gradeLevelId":
      return route.module.GET(request, {
        params: Promise.resolve({ gradeLevelId: value }),
      });
    case "frameworkId":
      return route.module.GET(request, {
        params: Promise.resolve({ frameworkId: value }),
      });
    case "subjectId":
      return route.module.GET(request, {
        params: Promise.resolve({ subjectId: value }),
      });
    case "curriculumSubjectId":
      return route.module.GET(request, {
        params: Promise.resolve({ curriculumSubjectId: value }),
      });
  }
}

beforeEach(() => {
  mockBuildPath.mockReset();
  mockHandleGet.mockReset();
  mockHandleMutation.mockReset();
  mockHandleDelete.mockReset();
});

describe.each(ROUTES)(
  "$label proxy route",
  ({ module, djangoPath, allowedParams, supportedMethods }) => {
    it("exports exactly its supported HTTP methods — no unexpected mutation or DELETE export", () => {
      for (const method of ALL_METHODS) {
        const exported = (module as Record<string, unknown>)[method];
        if ((supportedMethods as readonly string[]).includes(method)) {
          expect(typeof exported).toBe("function");
        } else {
          expect(exported).toBeUndefined();
        }
      }
    });

    it("never exports PUT or a deletion-preview handler", () => {
      expect((module as Record<string, unknown>).PUT).toBeUndefined();
      expect(
        (module as Record<string, unknown>).deletionPreview,
      ).toBeUndefined();
    });

    it("never exports DELETE", () => {
      expect((module as Record<string, unknown>).DELETE).toBeUndefined();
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

describe.each(DETAIL_ROUTES)("$label proxy route", ({ module }) => {
  it("exports PATCH and DELETE — no GET, POST, or PUT", () => {
    expect(typeof module.PATCH).toBe("function");
    expect(typeof module.DELETE).toBe("function");
    for (const method of ["GET", "POST", "PUT"] as const) {
      expect((module as Record<string, unknown>)[method]).toBeUndefined();
    }
  });
});

describe.each(PREVIEW_ROUTES)("$label proxy route", (route) => {
  const { module, djangoPath } = route;
  it("exports only GET — no POST, PUT, PATCH, or DELETE", () => {
    expect(typeof module.GET).toBe("function");
    for (const method of ["POST", "PUT", "PATCH", "DELETE"] as const) {
      expect((module as Record<string, unknown>)[method]).toBeUndefined();
    }
  });

  it("rejects a non-positive-integer id before ever calling handleAcademicsGet", async () => {
    const request = new Request(
      "http://localhost/api/academics/config/x/not-a-number/deletion-preview",
    );
    const response = await callPreviewGet(route, request, "not-a-number");

    expect(response.status).toBe(404);
    expect(mockHandleGet).not.toHaveBeenCalled();
  });

  it("forwards the exact deletion-preview backend path and the preview parser to handleAcademicsGet", async () => {
    const sentinel = new Response(
      JSON.stringify({
        resource_type: "grade_level",
        resource_id: 5,
        is_active: false,
        requires_deactivation: false,
        has_blockers: false,
        blocker_count: 0,
        can_delete: true,
        dependencies: [],
      }),
      { status: 200 },
    );
    mockHandleGet.mockResolvedValueOnce(sentinel);

    const request = new Request(
      "http://localhost/api/academics/config/x/5/deletion-preview",
    );
    const result = await callPreviewGet(route, request, "5");

    expect(result).toBe(sentinel);
    expect(mockHandleGet).toHaveBeenCalledTimes(1);
    expect(mockHandleGet).toHaveBeenCalledWith(
      `${djangoPath}/5/deletion-preview/`,
      parseCurriculumDeletionPreview,
    );
  });

  it("returns exactly what handleAcademicsGet resolves to, preserving upstream status codes unaltered", async () => {
    const upstreamFailure = new Response(null, { status: 403 });
    mockHandleGet.mockResolvedValueOnce(upstreamFailure);

    const request = new Request(
      "http://localhost/api/academics/config/x/5/deletion-preview",
    );
    const result = await callPreviewGet(route, request, "5");

    expect(result).toBe(upstreamFailure);
  });
});

describe("Grade Level mutation routes", () => {
  it("forwards POST method and JSON body to handleAcademicsMutation", async () => {
    const sentinel = new Response(null, { status: 201 });
    mockHandleMutation.mockResolvedValue(sentinel);

    const request = new Request("http://localhost/api/academics/config/grade-levels", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Level A", position: 1, is_active: true }),
    });
    const result = await gradeLevelsRoute.POST(request);

    expect(result).toBe(sentinel);
    expect(mockHandleMutation).toHaveBeenCalledTimes(1);
    expect(mockHandleMutation).toHaveBeenCalledWith(
      request,
      "/api/academics/config/grade-levels/",
      "POST",
      parseGradeLevelRecord,
    );
  });

  it("forwards PATCH method, body, and resolved numeric id to handleAcademicsMutation", async () => {
    const sentinel = new Response(null, { status: 200 });
    mockHandleMutation.mockResolvedValue(sentinel);

    const request = new Request(
      "http://localhost/api/academics/config/grade-levels/42",
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: false }),
      },
    );
    const result = await gradeLevelDetailRoute.PATCH(request, {
      params: Promise.resolve({ gradeLevelId: "42" }),
    });

    expect(result).toBe(sentinel);
    expect(mockHandleMutation).toHaveBeenCalledTimes(1);
    expect(mockHandleMutation).toHaveBeenCalledWith(
      request,
      "/api/academics/config/grade-levels/42/",
      "PATCH",
      parseGradeLevelRecord,
    );
  });

  it("rejects a non-positive-integer id before ever calling handleAcademicsMutation", async () => {
    const request = new Request(
      "http://localhost/api/academics/config/grade-levels/not-a-number",
      { method: "PATCH" },
    );
    const response = await gradeLevelDetailRoute.PATCH(request, {
      params: Promise.resolve({ gradeLevelId: "not-a-number" }),
    });

    expect(response.status).toBe(404);
    expect(mockHandleMutation).not.toHaveBeenCalled();
  });
});

describe("Framework mutation routes", () => {
  it("forwards POST method and JSON body to handleAcademicsMutation", async () => {
    const sentinel = new Response(null, { status: 201 });
    mockHandleMutation.mockResolvedValue(sentinel);

    const request = new Request("http://localhost/api/academics/config/frameworks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: "FW-A", name: "Framework Alpha", is_active: true }),
    });
    const result = await frameworksRoute.POST(request);

    expect(result).toBe(sentinel);
    expect(mockHandleMutation).toHaveBeenCalledTimes(1);
    expect(mockHandleMutation).toHaveBeenCalledWith(
      request,
      "/api/academics/config/frameworks/",
      "POST",
      parseCurriculumFrameworkRecord,
    );
  });

  it("forwards PATCH method, body, and resolved numeric id to handleAcademicsMutation", async () => {
    const sentinel = new Response(null, { status: 200 });
    mockHandleMutation.mockResolvedValue(sentinel);

    const request = new Request(
      "http://localhost/api/academics/config/frameworks/7",
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: false }),
      },
    );
    const result = await frameworkDetailRoute.PATCH(request, {
      params: Promise.resolve({ frameworkId: "7" }),
    });

    expect(result).toBe(sentinel);
    expect(mockHandleMutation).toHaveBeenCalledTimes(1);
    expect(mockHandleMutation).toHaveBeenCalledWith(
      request,
      "/api/academics/config/frameworks/7/",
      "PATCH",
      parseCurriculumFrameworkRecord,
    );
  });

  it("rejects a non-positive-integer id before ever calling handleAcademicsMutation", async () => {
    const request = new Request(
      "http://localhost/api/academics/config/frameworks/0",
      { method: "PATCH" },
    );
    const response = await frameworkDetailRoute.PATCH(request, {
      params: Promise.resolve({ frameworkId: "0" }),
    });

    expect(response.status).toBe(404);
    expect(mockHandleMutation).not.toHaveBeenCalled();
  });
});

describe("Subject mutation routes", () => {
  it("forwards POST method and JSON body to handleAcademicsMutation", async () => {
    const sentinel = new Response(null, { status: 201 });
    mockHandleMutation.mockResolvedValue(sentinel);

    const request = new Request("http://localhost/api/academics/config/subjects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Science", parent_subject: null, is_active: true }),
    });
    const result = await subjectsRoute.POST(request);

    expect(result).toBe(sentinel);
    expect(mockHandleMutation).toHaveBeenCalledTimes(1);
    expect(mockHandleMutation).toHaveBeenCalledWith(
      request,
      "/api/academics/config/subjects/",
      "POST",
      parseSubjectRecord,
    );
  });

  it("forwards PATCH method, body, and resolved numeric id to handleAcademicsMutation", async () => {
    const sentinel = new Response(null, { status: 200 });
    mockHandleMutation.mockResolvedValue(sentinel);

    const request = new Request(
      "http://localhost/api/academics/config/subjects/9",
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: false }),
      },
    );
    const result = await subjectDetailRoute.PATCH(request, {
      params: Promise.resolve({ subjectId: "9" }),
    });

    expect(result).toBe(sentinel);
    expect(mockHandleMutation).toHaveBeenCalledTimes(1);
    expect(mockHandleMutation).toHaveBeenCalledWith(
      request,
      "/api/academics/config/subjects/9/",
      "PATCH",
      parseSubjectRecord,
    );
  });

  it("rejects a non-positive-integer id before ever calling handleAcademicsMutation", async () => {
    const request = new Request(
      "http://localhost/api/academics/config/subjects/not-a-number",
      { method: "PATCH" },
    );
    const response = await subjectDetailRoute.PATCH(request, {
      params: Promise.resolve({ subjectId: "not-a-number" }),
    });

    expect(response.status).toBe(404);
    expect(mockHandleMutation).not.toHaveBeenCalled();
  });
});

describe("Curriculum offering mutation routes", () => {
  it("forwards POST method and JSON body to handleAcademicsMutation", async () => {
    const sentinel = new Response(null, { status: 201 });
    mockHandleMutation.mockResolvedValue(sentinel);

    const request = new Request(
      "http://localhost/api/academics/config/curriculum-subjects",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          framework: 1,
          subject: 2,
          grade_level: 3,
          course_type: "CORE",
          track: null,
          cluster: "",
          is_active: true,
        }),
      },
    );
    const result = await curriculumSubjectsRoute.POST(request);

    expect(result).toBe(sentinel);
    expect(mockHandleMutation).toHaveBeenCalledTimes(1);
    expect(mockHandleMutation).toHaveBeenCalledWith(
      request,
      "/api/academics/config/curriculum-subjects/",
      "POST",
      parseCurriculumSubjectRecord,
    );
  });

  it("forwards PATCH method, body, and resolved numeric id to handleAcademicsMutation", async () => {
    const sentinel = new Response(null, { status: 200 });
    mockHandleMutation.mockResolvedValue(sentinel);

    const request = new Request(
      "http://localhost/api/academics/config/curriculum-subjects/15",
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: false }),
      },
    );
    const result = await curriculumSubjectDetailRoute.PATCH(request, {
      params: Promise.resolve({ curriculumSubjectId: "15" }),
    });

    expect(result).toBe(sentinel);
    expect(mockHandleMutation).toHaveBeenCalledTimes(1);
    expect(mockHandleMutation).toHaveBeenCalledWith(
      request,
      "/api/academics/config/curriculum-subjects/15/",
      "PATCH",
      parseCurriculumSubjectRecord,
    );
  });

  it("rejects a non-positive-integer id before ever calling handleAcademicsMutation", async () => {
    const request = new Request(
      "http://localhost/api/academics/config/curriculum-subjects/not-a-number",
      { method: "PATCH" },
    );
    const response = await curriculumSubjectDetailRoute.PATCH(request, {
      params: Promise.resolve({ curriculumSubjectId: "not-a-number" }),
    });

    expect(response.status).toBe(404);
    expect(mockHandleMutation).not.toHaveBeenCalled();
  });
});

describe("No collection-level DELETE surface", () => {
  it("exports no DELETE handler on any collection route — deletion is detail-only", () => {
    for (const { module } of ROUTES) {
      expect((module as Record<string, unknown>).DELETE).toBeUndefined();
    }
  });
});

const DELETE_DETAIL_ROUTES = [
  {
    label: "grade-levels/[gradeLevelId]",
    module: gradeLevelDetailRoute,
    paramName: "gradeLevelId",
    djangoPath: "/api/academics/config/grade-levels",
  },
  {
    label: "frameworks/[frameworkId]",
    module: frameworkDetailRoute,
    paramName: "frameworkId",
    djangoPath: "/api/academics/config/frameworks",
  },
  {
    label: "subjects/[subjectId]",
    module: subjectDetailRoute,
    paramName: "subjectId",
    djangoPath: "/api/academics/config/subjects",
  },
  {
    label: "curriculum-subjects/[curriculumSubjectId]",
    module: curriculumSubjectDetailRoute,
    paramName: "curriculumSubjectId",
    djangoPath: "/api/academics/config/curriculum-subjects",
  },
] as const;

type DeleteDetailRoute = (typeof DELETE_DETAIL_ROUTES)[number];

function callDetailDelete(
  route: DeleteDetailRoute,
  request: Request,
  value: string,
) {
  switch (route.paramName) {
    case "gradeLevelId":
      return route.module.DELETE(request, {
        params: Promise.resolve({ gradeLevelId: value }),
      });
    case "frameworkId":
      return route.module.DELETE(request, {
        params: Promise.resolve({ frameworkId: value }),
      });
    case "subjectId":
      return route.module.DELETE(request, {
        params: Promise.resolve({ subjectId: value }),
      });
    case "curriculumSubjectId":
      return route.module.DELETE(request, {
        params: Promise.resolve({ curriculumSubjectId: value }),
      });
  }
}

describe.each(DELETE_DETAIL_ROUTES)(
  "$label DELETE route",
  (route) => {
    const { djangoPath } = route;
    it("forwards the request and the exact backend detail path to handleAcademicsDelete", async () => {
      const sentinel = new Response(null, { status: 204 });
      mockHandleDelete.mockResolvedValueOnce(sentinel);

      const request = new Request(
        "http://localhost/api/academics/config/x/8",
        { method: "DELETE" },
      );
      const result = await callDetailDelete(route, request, "8");

      expect(result).toBe(sentinel);
      expect(mockHandleDelete).toHaveBeenCalledTimes(1);
      expect(mockHandleDelete).toHaveBeenCalledWith(
        request,
        `${djangoPath}/8/`,
      );
    });

    it("rejects a non-positive-integer id before ever calling handleAcademicsDelete", async () => {
      const request = new Request(
        "http://localhost/api/academics/config/x/not-a-number",
        { method: "DELETE" },
      );
      const response = await callDetailDelete(route, request, "not-a-number");

      expect(response.status).toBe(404);
      expect(mockHandleDelete).not.toHaveBeenCalled();
    });

    it("preserves the exact status handleAcademicsDelete resolves to, including a 409 conflict", async () => {
      const conflict = new Response(
        JSON.stringify({ code: "has_dependencies", detail: "Blocked." }),
        { status: 409 },
      );
      mockHandleDelete.mockResolvedValueOnce(conflict);

      const request = new Request(
        "http://localhost/api/academics/config/x/8",
        { method: "DELETE" },
      );
      const result = await callDetailDelete(route, request, "8");

      expect(result).toBe(conflict);
    });
  },
);
