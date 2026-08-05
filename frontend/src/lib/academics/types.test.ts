import { describe, expect, it } from "vitest";

import {
  parseCurriculumFrameworkList,
  parseCurriculumFrameworkRecord,
  parseCurriculumSubjectList,
  parseCurriculumSubjectRecord,
  parseGradeLevelList,
  parseGradeLevelRecord,
  parseSubjectList,
  parseSubjectRecord,
} from "@/lib/academics/types";

describe("parseGradeLevelRecord", () => {
  it("accepts a valid committed record", () => {
    expect(
      parseGradeLevelRecord({ id: 1, name: "Level A", position: 1, is_active: true }),
    ).toEqual({ id: 1, name: "Level A", position: 1, is_active: true });
  });

  it("rejects a record missing a required field", () => {
    expect(parseGradeLevelRecord({ id: 1, name: "Level A", position: 1 })).toBeNull();
  });

  it("rejects a record with a wrong-typed field", () => {
    expect(
      parseGradeLevelRecord({ id: "1", name: "Level A", position: 1, is_active: true }),
    ).toBeNull();
    expect(
      parseGradeLevelRecord({ id: 1, name: "Level A", position: "1", is_active: true }),
    ).toBeNull();
    expect(
      parseGradeLevelRecord({ id: 1, name: "Level A", position: 1, is_active: "true" }),
    ).toBeNull();
  });

  it("rejects unsafe unknown shapes", () => {
    expect(parseGradeLevelRecord(null)).toBeNull();
    expect(parseGradeLevelRecord(undefined)).toBeNull();
    expect(parseGradeLevelRecord("not-a-record")).toBeNull();
    expect(parseGradeLevelRecord([1, 2, 3])).toBeNull();
    expect(parseGradeLevelRecord(42)).toBeNull();
  });
});

describe("parseGradeLevelList", () => {
  it("accepts a list of valid records", () => {
    const list = parseGradeLevelList([
      { id: 1, name: "Level A", position: 1, is_active: true },
      { id: 2, name: "Level B", position: 2, is_active: false },
    ]);
    expect(list).toHaveLength(2);
  });

  it("rejects the whole list if any item is malformed", () => {
    expect(
      parseGradeLevelList([
        { id: 1, name: "Level A", position: 1, is_active: true },
        { id: 2, name: "Level B", position: 2 },
      ]),
    ).toBeNull();
  });

  it("rejects a non-array value", () => {
    expect(parseGradeLevelList({ id: 1 })).toBeNull();
  });
});

describe("parseSubjectRecord", () => {
  it("accepts a root subject with nullable fields set to null", () => {
    expect(
      parseSubjectRecord({
        id: 1,
        name: "Subject One",
        parent_subject: null,
        parent_subject_name: null,
        is_active: true,
      }),
    ).toEqual({
      id: 1,
      name: "Subject One",
      parent_subject: null,
      parent_subject_name: null,
      is_active: true,
    });
  });

  it("accepts a component subject with a resolved parent", () => {
    expect(
      parseSubjectRecord({
        id: 2,
        name: "Subject Two",
        parent_subject: 1,
        parent_subject_name: "Subject One",
        is_active: true,
      }),
    ).toEqual({
      id: 2,
      name: "Subject Two",
      parent_subject: 1,
      parent_subject_name: "Subject One",
      is_active: true,
    });
  });

  it("rejects a non-nullable-conforming parent_subject", () => {
    expect(
      parseSubjectRecord({
        id: 2,
        name: "Subject Two",
        parent_subject: "1",
        parent_subject_name: "Subject One",
        is_active: true,
      }),
    ).toBeNull();
  });

  it("rejects unsafe unknown shapes", () => {
    expect(parseSubjectRecord(null)).toBeNull();
    expect(parseSubjectRecord([])).toBeNull();
    expect(parseSubjectRecord("subject")).toBeNull();
  });
});

describe("parseSubjectList", () => {
  it("accepts a mixed list of root and component subjects", () => {
    expect(
      parseSubjectList([
        {
          id: 1,
          name: "Subject One",
          parent_subject: null,
          parent_subject_name: null,
          is_active: true,
        },
        {
          id: 2,
          name: "Subject Two",
          parent_subject: 1,
          parent_subject_name: "Subject One",
          is_active: false,
        },
      ]),
    ).toHaveLength(2);
  });
});

describe("parseCurriculumFrameworkRecord", () => {
  it("accepts a valid record", () => {
    expect(
      parseCurriculumFrameworkRecord({
        id: 1,
        code: "FW-A",
        name: "Framework Alpha",
        is_active: true,
      }),
    ).toEqual({ id: 1, code: "FW-A", name: "Framework Alpha", is_active: true });
  });

  it("rejects a record missing code", () => {
    expect(
      parseCurriculumFrameworkRecord({ id: 1, name: "Framework Alpha", is_active: true }),
    ).toBeNull();
  });

  it("rejects unsafe unknown shapes", () => {
    expect(parseCurriculumFrameworkRecord(true)).toBeNull();
    expect(parseCurriculumFrameworkRecord(["FW-A"])).toBeNull();
  });
});

describe("parseCurriculumFrameworkList", () => {
  it("rejects the whole list if any item is malformed", () => {
    expect(
      parseCurriculumFrameworkList([
        { id: 1, code: "FW-A", name: "Framework Alpha", is_active: true },
        { id: 2, code: "FW-B", is_active: true },
      ]),
    ).toBeNull();
  });
});

const VALID_CURRICULUM_SUBJECT = {
  id: 1,
  framework: { id: 10, code: "FW-A", name: "Framework Alpha" },
  subject: { id: 20, name: "Subject One" },
  grade_level: { id: 30, name: "Level A", position: 9 },
  course_type: "CORE",
  track: "ACADEMIC",
  cluster: "Cluster One",
  is_active: true,
};

describe("parseCurriculumSubjectRecord", () => {
  it("accepts a valid committed record with nested references", () => {
    expect(parseCurriculumSubjectRecord(VALID_CURRICULUM_SUBJECT)).toEqual(
      VALID_CURRICULUM_SUBJECT,
    );
  });

  it("accepts nullable course_type and track exactly where approved", () => {
    const record = {
      ...VALID_CURRICULUM_SUBJECT,
      course_type: null,
      track: null,
    };
    expect(parseCurriculumSubjectRecord(record)).toEqual(record);
  });

  it("rejects a record with a malformed nested framework", () => {
    expect(
      parseCurriculumSubjectRecord({
        ...VALID_CURRICULUM_SUBJECT,
        framework: { id: 10, code: "FW-A" },
      }),
    ).toBeNull();
  });

  it("rejects a record with a malformed nested subject", () => {
    expect(
      parseCurriculumSubjectRecord({
        ...VALID_CURRICULUM_SUBJECT,
        subject: { name: "Subject One" },
      }),
    ).toBeNull();
  });

  it("rejects a record with a malformed nested grade_level", () => {
    expect(
      parseCurriculumSubjectRecord({
        ...VALID_CURRICULUM_SUBJECT,
        grade_level: { id: 30, name: "Level A" },
      }),
    ).toBeNull();
  });

  it("rejects a non-nullable-conforming course_type", () => {
    expect(
      parseCurriculumSubjectRecord({ ...VALID_CURRICULUM_SUBJECT, course_type: 1 }),
    ).toBeNull();
  });

  it("rejects a non-string cluster (cluster is never null, only possibly blank)", () => {
    expect(
      parseCurriculumSubjectRecord({ ...VALID_CURRICULUM_SUBJECT, cluster: null }),
    ).toBeNull();
  });

  it("rejects unsafe unknown shapes", () => {
    expect(parseCurriculumSubjectRecord(null)).toBeNull();
    expect(parseCurriculumSubjectRecord("record")).toBeNull();
    expect(parseCurriculumSubjectRecord([VALID_CURRICULUM_SUBJECT])).toBeNull();
  });
});

describe("parseCurriculumSubjectList", () => {
  it("accepts a list of valid records", () => {
    expect(
      parseCurriculumSubjectList([VALID_CURRICULUM_SUBJECT]),
    ).toEqual([VALID_CURRICULUM_SUBJECT]);
  });

  it("rejects the whole list if any item is malformed", () => {
    expect(
      parseCurriculumSubjectList([
        VALID_CURRICULUM_SUBJECT,
        { ...VALID_CURRICULUM_SUBJECT, id: "not-a-number" },
      ]),
    ).toBeNull();
  });
});
