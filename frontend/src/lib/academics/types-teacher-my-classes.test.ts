import { describe, expect, it } from "vitest";
import { parseTeacherClassRosterPage, parseTeacherMyClassesPage } from "@/lib/academics/types";
import { classesPage, rosterPage, teacherClass } from "./teacher-my-classes.test-fixtures";

function changed(source: unknown, path: string, value: unknown) {
  const copy = JSON.parse(JSON.stringify(source));
  const keys = path.split(".");
  let target = copy;
  for (const key of keys.slice(0, -1)) target = target[key];
  target[keys.at(-1)!] = value;
  return copy;
}

describe("Teacher My Classes paginated contracts", () => {
  it("accepts exact populated class and identity-only roster responses", () => {
    expect(parseTeacherMyClassesPage(classesPage)).toEqual(classesPage);
    expect(parseTeacherClassRosterPage(rosterPage)).toEqual(rosterPage);
  });

  it("preserves co-teacher/upcoming metadata and the authoritative availability boolean", () => {
    const page = changed(classesPage, "results.0.teacher_assignment.role", "CO_TEACHER");
    page.results[0].teacher_assignment.status = "UPCOMING";
    page.results[0].roster_available = false;
    expect(parseTeacherMyClassesPage(page)).toEqual(page);
  });

  for (const [name, fixture, parser] of [
    ["classes", classesPage, parseTeacherMyClassesPage],
    ["roster", rosterPage, parseTeacherClassRosterPage],
  ] as const) {
    describe(name, () => {
      it("accepts empty and beyond-last pages without fabricating records", () => {
        const empty = { ...fixture, results: [], total: 0 };
        expect(parser(empty)).toEqual(empty);
        expect(parser({ ...empty, page: Number.MAX_SAFE_INTEGER, total: 100 })).not.toBeNull();
      });

      it.each([
        ["page", 0], ["page", -1], ["page", 1.5], ["page", "1"], ["page", Number.MAX_SAFE_INTEGER + 1],
        ["page_size", 0], ["page_size", 51], ["page_size", true], ["page_size", Number.MAX_SAFE_INTEGER + 1],
        ["total", -1], ["total", 1.5], ["total", "1"], ["total", Number.MAX_SAFE_INTEGER + 1],
        ["as_of", "2026-02-30"], ["as_of", "2026-10-13T00:00:00Z"], ["as_of", "0000-01-01"],
        ["as_of", null], ["results", {}], ["results", null],
      ])("rejects invalid %s=%s", (field, value) => {
        expect(parser(changed(fixture, field, value))).toBeNull();
      });

      it("rejects every missing root key and extra root keys", () => {
        for (const key of Object.keys(fixture)) {
          const copy: Record<string, unknown> = { ...fixture };
          delete copy[key];
          expect(parser(copy)).toBeNull();
        }
        expect(parser({ ...fixture, internal: "private" })).toBeNull();
        expect(parser(null)).toBeNull();
        expect(parser([])).toBeNull();
      });

      it("accepts maximum pagination and bounds page arrays", () => {
        const results = Array.from({ length: 50 }, (_, i) => ({ ...fixture.results[0], id: i + 1 }));
        expect(parser({ ...fixture, page_size: 50, total: Number.MAX_SAFE_INTEGER, results })).not.toBeNull();
        expect(parser({ ...fixture, page_size: 25, results })).toBeNull();
        expect(parser({ ...fixture, results: [fixture.results[0], fixture.results[0]] })).toBeNull();
      });
    });
  }

  it("rejects every missing or extra class metadata key at each nesting level", () => {
    for (const path of ["", "academic_year", "section", "grade_level", "subject", "teacher_assignment"]) {
      const metadata = path ? teacherClass[path as keyof typeof teacherClass] : teacherClass;
      for (const key of Object.keys(metadata as object)) {
        const copy = JSON.parse(JSON.stringify(classesPage));
        const target = path ? copy.results[0][path] : copy.results[0];
        delete target[key];
        expect(parseTeacherMyClassesPage(copy)).toBeNull();
      }
      const copy = JSON.parse(JSON.stringify(classesPage));
      const target = path ? copy.results[0][path] : copy.results[0];
      target.private_data = "hidden";
      expect(parseTeacherMyClassesPage(copy)).toBeNull();
    }
  });

  it.each([
    ["id", 0], ["id", true], ["id", 1.5], ["id", Number.MAX_SAFE_INTEGER + 1],
    ["academic_year.id", "4"], ["academic_year.id", Number.MAX_SAFE_INTEGER + 1],
    ["section.id", Number.MAX_SAFE_INTEGER + 1], ["grade_level.id", Number.MAX_SAFE_INTEGER + 1],
    ["subject.id", Number.MAX_SAFE_INTEGER + 1], ["teacher_assignment.id", Number.MAX_SAFE_INTEGER + 1],
    ["academic_year.name", null], ["section.name", 12], ["grade_level.name", false], ["subject.name", {}],
    ["academic_year.starts_on", "2026-02-29"], ["academic_year.ends_on", "2027-13-01"],
    ["teacher_assignment.start_date", "2026-06-1"], ["teacher_assignment.effective_end_date", null],
    ["teacher_assignment.role", "ADMIN"], ["teacher_assignment.status", "ENDED"],
    ["roster_available", "true"], ["section", []], ["teacher_assignment", null],
  ])("rejects malformed class %s=%s in both responses", (path, value) => {
    expect(parseTeacherMyClassesPage(changed(classesPage, `results.0.${path}`, value))).toBeNull();
    expect(parseTeacherClassRosterPage(changed(rosterPage, `teaching_class.${path}`, value))).toBeNull();
  });

  it("accepts valid leap dates and does not infer availability from client dates", () => {
    const page = changed(classesPage, "as_of", "2028-02-29");
    expect(parseTeacherMyClassesPage(page)).toEqual(page);
  });

  it.each([
    ["id", 0], ["id", Number.MAX_SAFE_INTEGER + 1], ["id", "31"],
    ["username", null], ["first_name", 1], ["last_name", {}],
  ])("rejects invalid roster identity %s=%s", (key, value) => {
    expect(parseTeacherClassRosterPage(changed(rosterPage, `results.0.${key}`, value))).toBeNull();
  });

  it("rejects missing Student identity fields and extra personal information", () => {
    for (const key of Object.keys(rosterPage.results[0])) {
      const copy = JSON.parse(JSON.stringify(rosterPage));
      delete copy.results[0][key];
      expect(parseTeacherClassRosterPage(copy)).toBeNull();
    }
    expect(parseTeacherClassRosterPage(changed(rosterPage, "results.0.email", "PRIVATE@example.test"))).toBeNull();
  });
});
