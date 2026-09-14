import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createSkillConfig,
  loadSkillConfig,
  loadSkillConfigs,
  loadSkillList,
  updateSkillConfig,
} from "@/lib/academics/client";
import {
  parseSkillConfigList,
  parseSkillConfigRecord,
  parseSkillRecord,
} from "@/lib/academics/types";

const mockFetch = vi.fn();

const OFFERING = {
  id: 12,
  framework: { id: 2, code: "K12", name: "Revised K-12" },
  subject: { id: 3, name: "Mathematics" },
  grade_level: { id: 4, name: "Grade 7", position: 7 },
  course_type: "CORE",
  track: null,
  cluster: "",
  is_active: false,
};

const SKILL = {
  id: 8,
  name: "Identifies linear equations",
  is_active: false,
  curriculum_subjects: [OFFERING],
};

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => vi.stubGlobal("fetch", mockFetch));
afterEach(() => {
  mockFetch.mockReset();
  vi.unstubAllGlobals();
});

describe("Skill config parsing", () => {
  it("parses active or inactive Skills and linked offering states", () => {
    expect(parseSkillConfigRecord(SKILL)).toEqual(SKILL);
    expect(parseSkillConfigList([SKILL])).toEqual([SKILL]);
    expect(parseSkillConfigRecord({ ...SKILL, is_active: true })).not.toBeNull();
  });

  it.each([
    ["id", 0],
    ["id", -1],
    ["name", 42],
    ["is_active", "false"],
    ["curriculum_subjects", {}],
  ])("rejects malformed %s", (field, value) => {
    expect(parseSkillConfigRecord({ ...SKILL, [field]: value })).toBeNull();
  });

  it("rejects a malformed nested offering and the entire containing list", () => {
    const malformed = {
      ...SKILL,
      curriculum_subjects: [{ ...OFFERING, framework: null }],
    };
    expect(parseSkillConfigRecord(malformed)).toBeNull();
    expect(parseSkillConfigList([SKILL, malformed])).toBeNull();
  });

  it("keeps the authoring Skill parser narrow and unchanged", () => {
    expect(parseSkillRecord({ id: 8, name: "Skill" })).toEqual({
      id: 8,
      name: "Skill",
    });
    expect(parseSkillRecord(SKILL)).toEqual({ id: 8, name: SKILL.name });
  });
});

describe("Skill config client", () => {
  it.each([
    [{}, ""],
    [{ includeInactive: true }, "?include_inactive=true"],
    [{ search: "linear skill" }, "?search=linear+skill"],
    [{ curriculumSubjectId: 12 }, "?curriculum_subject=12"],
    [
      { includeInactive: true, search: "linear", curriculumSubjectId: 12 },
      "?include_inactive=true&search=linear&curriculum_subject=12",
    ],
  ] as const)("loads with filters %o", async (filters, query) => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, [SKILL]));
    const controller = new AbortController();

    const result = await loadSkillConfigs(filters, controller.signal);

    expect(result).toEqual({ ok: true, status: 200, data: [SKILL] });
    expect(mockFetch).toHaveBeenCalledWith(
      `/api/academics/config/skills${query}`,
      expect.objectContaining({ method: "GET", signal: controller.signal }),
    );
  });

  it("rejects a malformed list response", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, [{ ...SKILL, id: 0 }]));
    await expect(loadSkillConfigs()).resolves.toEqual({ ok: false, status: 502 });
  });

  it("loads and strictly parses one positive Skill ID", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, SKILL));
    const result = await loadSkillConfig(8);
    expect(result).toEqual({ ok: true, status: 200, data: SKILL });
    expect(mockFetch.mock.calls[0][0]).toBe("/api/academics/config/skills/8");
  });

  it("creates using only supplied fields and keeps optional fields omitted", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(201, SKILL));
    await createSkillConfig({ name: SKILL.name });
    const [, options] = mockFetch.mock.calls[0];
    expect(options.method).toBe("POST");
    expect(JSON.parse(options.body)).toEqual({ name: SKILL.name });
  });

  it("creates with numeric relationship IDs", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(201, SKILL));
    await createSkillConfig({
      name: SKILL.name,
      is_active: false,
      curriculum_subjects: [12, 18],
    });
    expect(JSON.parse(mockFetch.mock.calls[0][1].body)).toEqual({
      name: SKILL.name,
      is_active: false,
      curriculum_subjects: [12, 18],
    });
  });

  it("maps only allowed structured errors", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(400, {
        name: ["A skill with this name already exists."],
        curriculum_subjects: ["Invalid pk."],
        non_field_errors: ["Conflict."],
        secret: ["must not cross"],
      }),
    );
    const result = await createSkillConfig({ name: "Duplicate" });
    expect(result).toEqual({
      ok: false,
      status: 400,
      fieldErrors: {
        name: "A skill with this name already exists.",
        curriculum_subjects: "Invalid pk.",
      },
      nonFieldError: "Conflict.",
    });
    expect(JSON.stringify(result)).not.toContain("must not cross");
  });

  it("patches only supplied status and preserves an explicit empty link list", async () => {
    mockFetch
      .mockResolvedValueOnce(jsonResponse(200, SKILL))
      .mockResolvedValueOnce(jsonResponse(200, { ...SKILL, curriculum_subjects: [] }));
    await updateSkillConfig(8, { is_active: false });
    await updateSkillConfig(8, { curriculum_subjects: [] });
    expect(JSON.parse(mockFetch.mock.calls[0][1].body)).toEqual({ is_active: false });
    expect(JSON.parse(mockFetch.mock.calls[1][1].body)).toEqual({ curriculum_subjects: [] });
  });

  it("keeps Teacher-facing Skill loading on the authoring route", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, [{ id: 8, name: "Skill" }]));
    await loadSkillList(new AbortController().signal);
    expect(mockFetch.mock.calls[0][0]).toBe("/api/academics/skills");
  });
});
