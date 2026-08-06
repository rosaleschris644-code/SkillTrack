import { describe, expect, it } from "vitest";

import {
  buildCurriculumListQuery,
  buildSkillListQuery,
} from "@/lib/academics/query";

describe("buildCurriculumListQuery", () => {
  it("returns an empty string when no filters carry filtering intent", () => {
    expect(buildCurriculumListQuery({})).toBe("");
  });

  it("omits include_inactive when false or absent", () => {
    expect(buildCurriculumListQuery({ includeInactive: false })).toBe("");
    expect(buildCurriculumListQuery({})).toBe("");
  });

  it("serializes include_inactive=true when set", () => {
    expect(buildCurriculumListQuery({ includeInactive: true })).toBe(
      "?include_inactive=true",
    );
  });

  it("encodes a framework filter", () => {
    expect(buildCurriculumListQuery({ framework: 5 })).toBe("?framework=5");
  });

  it("encodes a grade level filter", () => {
    expect(buildCurriculumListQuery({ gradeLevel: 3 })).toBe(
      "?grade_level=3",
    );
  });

  it("encodes a subject filter", () => {
    expect(buildCurriculumListQuery({ subject: 7 })).toBe("?subject=7");
  });

  it("encodes a course type filter", () => {
    expect(buildCurriculumListQuery({ courseType: "CORE" })).toBe(
      "?course_type=CORE",
    );
  });

  it("encodes a track filter", () => {
    expect(buildCurriculumListQuery({ track: "ACADEMIC" })).toBe(
      "?track=ACADEMIC",
    );
  });

  it("omits empty-string course type and track filters", () => {
    expect(buildCurriculumListQuery({ courseType: "", track: "" })).toBe("");
  });

  it("combines every filter into a single query string", () => {
    const query = buildCurriculumListQuery({
      includeInactive: true,
      framework: 1,
      gradeLevel: 2,
      subject: 3,
      courseType: "CORE",
      track: "ACADEMIC",
    });

    const params = new URLSearchParams(query.slice(1));
    expect(params.get("include_inactive")).toBe("true");
    expect(params.get("framework")).toBe("1");
    expect(params.get("grade_level")).toBe("2");
    expect(params.get("subject")).toBe("3");
    expect(params.get("course_type")).toBe("CORE");
    expect(params.get("track")).toBe("ACADEMIC");
  });

  it("percent-encodes values that require it", () => {
    const query = buildCurriculumListQuery({ courseType: "A & B" });
    expect(query).toBe("?course_type=A+%26+B");
    expect(new URLSearchParams(query.slice(1)).get("course_type")).toBe(
      "A & B",
    );
  });

  it("never omits a value the caller explicitly provided as a non-empty string", () => {
    expect(buildCurriculumListQuery({ courseType: "0" })).toBe(
      "?course_type=0",
    );
  });
});

describe("buildSkillListQuery", () => {
  it("returns an empty string when no filters carry filtering intent", () => {
    expect(buildSkillListQuery({})).toBe("");
  });

  it("encodes a valid curriculumSubjectId as curriculum_subject", () => {
    expect(buildSkillListQuery({ curriculumSubjectId: 17 })).toBe(
      "?curriculum_subject=17",
    );
  });

  it("rejects zero", () => {
    expect(() => buildSkillListQuery({ curriculumSubjectId: 0 })).toThrow();
  });

  it("rejects a negative integer", () => {
    expect(() => buildSkillListQuery({ curriculumSubjectId: -1 })).toThrow();
  });

  it("rejects a decimal", () => {
    expect(() => buildSkillListQuery({ curriculumSubjectId: 1.5 })).toThrow();
  });

  it("rejects NaN", () => {
    expect(() =>
      buildSkillListQuery({ curriculumSubjectId: NaN }),
    ).toThrow();
  });

  it("rejects Infinity", () => {
    expect(() =>
      buildSkillListQuery({ curriculumSubjectId: Infinity }),
    ).toThrow();
  });
});
