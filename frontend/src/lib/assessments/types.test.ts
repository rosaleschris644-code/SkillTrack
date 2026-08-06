import { describe, expect, it } from "vitest";

import { parseAssessmentDetail } from "@/lib/assessments/types";

const baseAssessment = {
  id: 1,
  created_by: 2,
  title: "Assessment",
  description: "Description",
  instructions: "Instructions",
  subject: "English",
  grade_level: "Grade 7",
  status: "DRAFT",
  duration_minutes: 30,
  total_points: 0,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  questions: [],
};

const offering = {
  id: 17,
  is_active: true,
  framework: { id: 1, code: "QA-FW", name: "QA Framework" },
  grade_level: { id: 3, name: "Grade 7" },
  subject: { id: 2, name: "English" },
  course_type: "CORE",
  track: null,
  cluster: "",
};

describe("parseAssessmentDetail curriculum context", () => {
  it("accepts an active nested offering", () => {
    const result = parseAssessmentDetail({
      ...baseAssessment,
      curriculum_subject: offering,
    });

    expect(result?.curriculum_subject).toEqual(offering);
  });

  it("accepts a retained inactive offering", () => {
    const result = parseAssessmentDetail({
      ...baseAssessment,
      curriculum_subject: { ...offering, is_active: false },
    });

    expect(result?.curriculum_subject?.is_active).toBe(false);
  });

  it("accepts a legacy null context", () => {
    const result = parseAssessmentDetail({
      ...baseAssessment,
      curriculum_subject: null,
    });

    expect(result?.curriculum_subject).toBeNull();
    expect(result?.subject).toBe("English");
  });

  it("rejects malformed non-null offering data", () => {
    const result = parseAssessmentDetail({
      ...baseAssessment,
      curriculum_subject: { ...offering, framework: { id: 0 } },
    });

    expect(result).toBeNull();
  });
});
