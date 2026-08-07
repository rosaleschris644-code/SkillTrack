import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mockLoadOfferings = vi.fn();
const mockUpdateAssessment = vi.fn();

vi.mock("@/lib/academics/client", () => ({
  loadCurriculumSubjectOfferingList: (...args: unknown[]) =>
    mockLoadOfferings(...args),
}));
vi.mock("@/lib/assessments/client", () => ({
  createAssessment: vi.fn(),
  updateAssessment: (...args: unknown[]) => mockUpdateAssessment(...args),
}));

import { AssessmentMetadataForm } from "@/components/assessments/assessment-metadata-form";

const offeringA = {
  id: 17,
  framework: { id: 1, code: "QA-FW", name: "QA Framework" },
  subject: { id: 2, name: "English" },
  grade_level: { id: 3, name: "Grade 7", position: 7 },
  course_type: "CORE",
  track: null,
  cluster: "",
  is_active: true,
};
const offeringB = {
  ...offeringA,
  id: 18,
  subject: { ...offeringA.subject, name: "Science" },
  grade_level: { ...offeringA.grade_level, name: "Grade 8" },
};

const assessment = {
  id: 1,
  created_by: 2,
  title: "Assessment",
  description: "Description",
  instructions: "Instructions",
  subject: "English",
  grade_level: "Grade 7",
  curriculum_subject: {
    id: offeringA.id,
    is_active: true,
    framework: offeringA.framework,
    subject: offeringA.subject,
    grade_level: { id: 3, name: "Grade 7" },
    course_type: "CORE",
    track: null,
    cluster: "",
  },
  status: "DRAFT" as const,
  duration_minutes: 30,
  total_points: 0,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  questions: [],
};

beforeEach(() => {
  mockLoadOfferings.mockReset();
  mockUpdateAssessment.mockReset();
  mockLoadOfferings.mockResolvedValue({
    ok: true,
    status: 200,
    data: [offeringA, offeringB],
  });
  mockUpdateAssessment.mockResolvedValue({ ok: true, status: 200, data: assessment });
});

describe("AssessmentMetadataForm curriculum mutation payloads", () => {
  it("omits unchanged offering and derived fields", async () => {
    render(
      <AssessmentMetadataForm
        mode="edit"
        assessmentId={assessment.id}
        initialAssessment={assessment}
        onSaved={vi.fn()}
      />,
    );

    await screen.findByLabelText("Curriculum offering");
    await userEvent.setup().click(screen.getByRole("button", { name: /save details/i }));

    expect(mockUpdateAssessment).toHaveBeenCalledWith(
      assessment.id,
      expect.not.objectContaining({
        curriculum_subject: expect.anything(),
        subject: expect.anything(),
        grade_level: expect.anything(),
      }),
      expect.any(AbortSignal),
    );
  });

  it("sends only the numeric changed offering ID", async () => {
    const user = userEvent.setup();
    render(
      <AssessmentMetadataForm
        mode="edit"
        assessmentId={assessment.id}
        initialAssessment={assessment}
        onSaved={vi.fn()}
      />,
    );

    const selector = await screen.findByLabelText("Curriculum offering");
    await user.selectOptions(selector, "18");
    await user.click(screen.getByRole("button", { name: /save details/i }));

    expect(mockUpdateAssessment).toHaveBeenCalledWith(
      assessment.id,
      expect.objectContaining({ curriculum_subject: 18 }),
      expect.any(AbortSignal),
    );
    const payload = mockUpdateAssessment.mock.calls[0][1];
    expect(payload).not.toHaveProperty("subject");
    expect(payload).not.toHaveProperty("grade_level");
  });

  it("shows a curriculum offering field error beside the selector", async () => {
    mockUpdateAssessment.mockResolvedValue({
      ok: false,
      status: 400,
      fieldErrors: {
        curriculum_subject: "Curriculum offering cannot be changed after questions have been added.",
      },
      nonFieldError: null,
    });
    render(
      <AssessmentMetadataForm
        mode="edit"
        assessmentId={assessment.id}
        initialAssessment={assessment}
        onSaved={vi.fn()}
      />,
    );

    await screen.findByLabelText("Curriculum offering");
    await userEvent.setup().click(screen.getByRole("button", { name: /save details/i }));

    expect(
      await screen.findByText(/curriculum offering cannot be changed/i),
    ).toBeInTheDocument();
  });
});
