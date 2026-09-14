import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/academics/handlers", () => ({
  handleAcademicsDelete: vi.fn(),
  handleAcademicsGet: vi.fn(),
  handleAcademicsMutation: vi.fn(),
}));

import * as collectionRoute from "@/app/api/academics/config/skills/route";
import * as detailRoute from "@/app/api/academics/config/skills/[skillId]/route";
import * as previewRoute from "@/app/api/academics/config/skills/[skillId]/deletion-preview/route";
import {
  handleAcademicsDelete,
  handleAcademicsGet,
  handleAcademicsMutation,
} from "@/lib/academics/handlers";
import {
  parseCurriculumDeletionPreview,
  parseSkillConfigList,
  parseSkillConfigRecord,
} from "@/lib/academics/types";

const mockGet = vi.mocked(handleAcademicsGet);
const mockMutation = vi.mocked(handleAcademicsMutation);
const mockDelete = vi.mocked(handleAcademicsDelete);

beforeEach(() => {
  mockGet.mockReset();
  mockMutation.mockReset();
  mockDelete.mockReset();
});

describe("Skill config BFF routes", () => {
  it("forwards only allowed GET values and preserves every curriculum filter", async () => {
    const sentinel = new Response(null, { status: 400 });
    mockGet.mockResolvedValueOnce(sentinel);
    const request = new Request(
      "http://localhost/api/academics/config/skills" +
        "?include_inactive=true&search=linear&curriculum_subject=&" +
        "curriculum_subject=bad&unknown=ignored",
    );
    expect(await collectionRoute.GET(request)).toBe(sentinel);
    expect(mockGet).toHaveBeenCalledWith(
      "/api/academics/config/skills/?include_inactive=true&search=linear&" +
        "curriculum_subject=&curriculum_subject=bad",
      parseSkillConfigList,
    );
  });

  it("forwards collection POST", async () => {
    const sentinel = new Response(null, { status: 201 });
    mockMutation.mockResolvedValueOnce(sentinel);
    const request = new Request("http://localhost/api/academics/config/skills", {
      method: "POST",
      body: JSON.stringify({ name: "Skill" }),
      headers: { "Content-Type": "application/json" },
    });
    expect(await collectionRoute.POST(request)).toBe(sentinel);
    expect(mockMutation).toHaveBeenCalledWith(
      request,
      "/api/academics/config/skills/",
      "POST",
      parseSkillConfigRecord,
    );
  });

  it("forwards detail GET, PATCH, and DELETE", async () => {
    mockGet.mockResolvedValueOnce(new Response(null, { status: 200 }));
    mockMutation.mockResolvedValueOnce(new Response(null, { status: 200 }));
    mockDelete.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const context = { params: Promise.resolve({ skillId: "8" }) };
    await detailRoute.GET(new Request("http://localhost/x"), context);
    const patchRequest = new Request("http://localhost/x", { method: "PATCH" });
    await detailRoute.PATCH(patchRequest, { params: Promise.resolve({ skillId: "8" }) });
    const deleteRequest = new Request("http://localhost/x", { method: "DELETE" });
    await detailRoute.DELETE(deleteRequest, { params: Promise.resolve({ skillId: "8" }) });
    expect(mockGet).toHaveBeenCalledWith("/api/academics/config/skills/8/", parseSkillConfigRecord);
    expect(mockMutation).toHaveBeenCalledWith(patchRequest, "/api/academics/config/skills/8/", "PATCH", parseSkillConfigRecord);
    expect(mockDelete).toHaveBeenCalledWith(deleteRequest, "/api/academics/config/skills/8/");
  });

  it.each(["0", "-1", "bad"])("returns local 404 for invalid detail id %s", async (skillId) => {
    const response = await detailRoute.GET(new Request("http://localhost/x"), {
      params: Promise.resolve({ skillId }),
    });
    expect(response.status).toBe(404);
    expect(mockGet).not.toHaveBeenCalled();
  });

  it("forwards deletion preview using the shared parser", async () => {
    const sentinel = new Response(null, { status: 200 });
    mockGet.mockResolvedValueOnce(sentinel);
    const result = await previewRoute.GET(new Request("http://localhost/x"), {
      params: Promise.resolve({ skillId: "8" }),
    });
    expect(result).toBe(sentinel);
    expect(mockGet).toHaveBeenCalledWith(
      "/api/academics/config/skills/8/deletion-preview/",
      parseCurriculumDeletionPreview,
    );
  });

  it("returns local 404 for an invalid preview id", async () => {
    const response = await previewRoute.GET(new Request("http://localhost/x"), {
      params: Promise.resolve({ skillId: "bad" }),
    });
    expect(response.status).toBe(404);
    expect(mockGet).not.toHaveBeenCalled();
  });

  it("exports no unsupported methods", () => {
    expect((collectionRoute as Record<string, unknown>).PATCH).toBeUndefined();
    expect((collectionRoute as Record<string, unknown>).DELETE).toBeUndefined();
    expect((detailRoute as Record<string, unknown>).POST).toBeUndefined();
    expect((detailRoute as Record<string, unknown>).PUT).toBeUndefined();
    expect((previewRoute as Record<string, unknown>).POST).toBeUndefined();
    expect((previewRoute as Record<string, unknown>).PATCH).toBeUndefined();
    expect((previewRoute as Record<string, unknown>).DELETE).toBeUndefined();
  });
});
