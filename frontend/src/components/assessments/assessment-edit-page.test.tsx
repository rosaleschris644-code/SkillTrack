import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";

const mockLoadAssessment = vi.fn();
const mockLoadSkills = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/academics/client", () => ({
  loadSkillList: (...args: unknown[]) => mockLoadSkills(...args),
}));
vi.mock("@/lib/assessments/client", () => ({
  loadAssessment: (...args: unknown[]) => mockLoadAssessment(...args),
  parseAssessmentRouteId: (value: string) => Number(value),
  publishAssessment: vi.fn(),
}));
vi.mock("@/components/assessments/assessment-metadata-form", () => ({
  AssessmentMetadataForm: () => (
    <>
      <label htmlFor="legacy-subject">Subject</label>
      <input id="legacy-subject" />
      <label htmlFor="legacy-grade">Grade level</label>
      <input id="legacy-grade" />
    </>
  ),
}));
vi.mock("@/components/assessments/assessment-ai-question-assistant", () => ({
  AssessmentAiQuestionAssistant: () => (
    <button type="button">Upload learning material</button>
  ),
}));
vi.mock("@/components/assessments/assessment-question-authoring", () => ({
  AssessmentQuestionAuthoring: () => null,
}));
vi.mock("@/components/assessments/assessment-page-shell", () => ({
  AssessmentPageShell: ({ children }: { children: ReactNode }) => (
    <main>{children}</main>
  ),
}));
vi.mock("@/components/assessments/assessment-status-badge", () => ({
  AssessmentStatusBadge: () => null,
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({ children }: { children: ReactNode }) => <button>{children}</button>,
}));

import { AssessmentEditPage } from "@/components/assessments/assessment-edit-page";

const baseAssessment = {
  id: 1,
  created_by: 2,
  title: "Assessment",
  description: "Description",
  instructions: "Instructions",
  subject: "English",
  grade_level: "Grade 7",
  status: "DRAFT" as const,
  duration_minutes: 30,
  total_points: 0,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  questions: [],
};

const activeOffering = {
  id: 17,
  is_active: true,
  framework: { id: 1, code: "QA-FW", name: "QA Framework" },
  grade_level: { id: 3, name: "Grade 7" },
  subject: { id: 2, name: "English" },
  course_type: "CORE",
  track: null,
  cluster: "",
};

beforeEach(() => {
  mockLoadAssessment.mockReset();
  mockLoadSkills.mockResolvedValue({ ok: true, status: 200, data: [] });
});

describe("AssessmentEditPage curriculum context", () => {
  it("renders active offering identity and status without an edit selector", async () => {
    mockLoadAssessment.mockResolvedValue({
      ok: true,
      status: 200,
      data: { ...baseAssessment, curriculum_subject: activeOffering },
    });

    render(<AssessmentEditPage assessmentId="1" created={false} />);

    expect(
      await screen.findByRole("heading", { name: "Assessment details" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Assessment overview" }),
    ).toBeInTheDocument();

    expect(await screen.findByText("QA-FW — Grade 7 — English")).toBeInTheDocument();
    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: /curriculum offering/i })).not.toBeInTheDocument();
    await waitFor(() =>
      expect(mockLoadSkills).toHaveBeenCalledWith(expect.any(AbortSignal), {
        curriculumSubjectId: 17,
      }),
    );
  });

  it("exposes document authoring only after an editable Draft loads", async () => {
    mockLoadAssessment.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: { ...baseAssessment, curriculum_subject: activeOffering },
    });
    const view = render(<AssessmentEditPage assessmentId="1" created={false} />);

    expect(
      await screen.findByRole("button", { name: "Upload learning material" }),
    ).toBeInTheDocument();

    mockLoadAssessment.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: { ...baseAssessment, status: "PUBLISHED" },
    });
    view.rerender(<AssessmentEditPage assessmentId="2" created={false} />);

    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Upload learning material" }),
      ).not.toBeInTheDocument(),
    );
  });

  it("marks retained inactive offerings and preserves legacy context messaging", async () => {
    mockLoadAssessment.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        ...baseAssessment,
        curriculum_subject: { ...activeOffering, is_active: false },
      },
    });
    const { rerender } = render(<AssessmentEditPage assessmentId="1" created={false} />);

    expect(await screen.findByText("Inactive")).toBeInTheDocument();
    expect(screen.getByText(/remains linked to the draft/i)).toBeInTheDocument();

    mockLoadAssessment.mockResolvedValue({
      ok: true,
      status: 200,
      data: { ...baseAssessment, curriculum_subject: null },
    });
    rerender(<AssessmentEditPage assessmentId="2" created={false} />);

    expect(await screen.findByText(/legacy assessment is not linked/i)).toBeInTheDocument();
    expect(screen.getByLabelText("Subject")).toBeInTheDocument();
    expect(screen.getByLabelText("Grade level")).toBeInTheDocument();
  });
});
