import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SkillRecord } from "@/lib/academics/types";
import type { AssessmentDetail } from "@/lib/assessments/types";
import type { QuestionRecord } from "@/lib/assessments/types";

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
  AssessmentAiQuestionAssistant: ({
    availableSkills,
    skillLoadState,
    onQuestionAdded,
  }: {
    availableSkills: SkillRecord[];
    skillLoadState: "loading" | "loaded" | "error";
    onQuestionAdded: () => void;
  }) => (
    <section>
      <button type="button">Upload learning material</button>
      <button type="button" onClick={onQuestionAdded}>
        Simulate AI approval
      </button>
      <output data-testid="assistant-skill-state">
        {skillLoadState}:{availableSkills.map((skill) => skill.name).join(",")}
      </output>
    </section>
  ),
}));
vi.mock(
  "@/components/assessments/assessment-question-authoring",
  async () => {
    const { AssessmentQuestionEditor } = await vi.importActual<
      typeof import("@/components/assessments/assessment-question-editor")
    >("@/components/assessments/assessment-question-editor");
    return {
      AssessmentQuestionAuthoring: ({
        assessment,
        availableSkills,
        skillLoadState,
        skillLoadError,
        onRetrySkillLoad,
      }: {
        assessment: AssessmentDetail;
        availableSkills: SkillRecord[];
        skillLoadState: "loading" | "loaded" | "error";
        skillLoadError: string | null;
        onRetrySkillLoad: () => void;
      }) => {
        const question = assessment.questions[0];
        return (
          <section>
            <output data-testid="authoring-skill-state">
              {skillLoadState}:{availableSkills.map((skill) => skill.name).join(",")}
            </output>
            {skillLoadState === "error" ? (
              <>
                <p>{skillLoadError}</p>
                <button type="button" onClick={onRetrySkillLoad}>
                  Retry compatible Skills
                </button>
              </>
            ) : null}
            {question ? (
              <AssessmentQuestionEditor
                question={question}
                availableSkills={availableSkills}
                skillLoadState={skillLoadState}
                activeEditor={{ kind: "question", questionId: question.id }}
                isPending={false}
                isContentDisabled={false}
                isRemovalDisabled={false}
                structureIssues={[]}
                onStartEditQuestion={() => undefined}
                onStartRemoveQuestion={() => undefined}
                onStartAddChoice={() => undefined}
                onStartEditChoice={() => undefined}
                onStartRemoveChoice={() => undefined}
                onCancelEditor={() => undefined}
                onConfirmRemoveQuestion={() => undefined}
                onConfirmRemoveChoice={() => undefined}
                onSaveQuestion={async () => ({
                  ok: true,
                  fieldErrors: {},
                  message: null,
                })}
                onAddChoice={async () => ({
                  ok: true,
                  fieldErrors: {},
                  message: null,
                })}
                onSaveChoice={async () => ({
                  ok: true,
                  fieldErrors: {},
                  message: null,
                })}
                onSetCorrect={() => undefined}
              />
            ) : null}
          </section>
        );
      },
    };
  },
);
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

const baseAssessment: AssessmentDetail = {
  id: 1,
  created_by: 2,
  title: "Assessment",
  description: "Description",
  instructions: "Instructions",
  subject: "English",
  grade_level: "Grade 7",
  curriculum_subject: null,
  status: "DRAFT" as const,
  duration_minutes: 30,
  randomize_delivery_order: false,
  result_release_mode: "IMMEDIATE",
  results_released_at: null,
  total_points: 0,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  questions: [],
};

const activeOffering: NonNullable<AssessmentDetail["curriculum_subject"]> = {
  id: 17,
  is_active: true,
  framework: { id: 1, code: "QA-FW", name: "QA Framework" },
  grade_level: { id: 3, name: "Grade 7" },
  subject: { id: 2, name: "English" },
  course_type: "CORE",
  track: null,
  cluster: "",
};

const compatibleSkill = { id: 7, name: "Balarila at Gramatika" };
const savedQuestion: QuestionRecord = {
  id: 11,
  question_type: "MCQ",
  prompt: "Alin ang wastong pangungusap?",
  position: 1,
  points: 1,
  explanation: "",
  accepted_answer_groups: [],
  rubric_criteria: [],
  choices: [
    { id: 21, text: "Sagot A", position: 1, is_correct: true },
    { id: 22, text: "Sagot B", position: 2, is_correct: false },
  ],
  skills: [{ ...compatibleSkill, is_active: true }],
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

beforeEach(() => {
  mockLoadAssessment.mockReset();
  mockLoadSkills.mockReset();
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

  it("preserves compatible Skills after an AI approval refreshes the same offering", async () => {
    mockLoadAssessment
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: { ...baseAssessment, curriculum_subject: activeOffering },
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: {
          ...baseAssessment,
          curriculum_subject: activeOffering,
          questions: [savedQuestion],
        },
      });
    mockLoadSkills.mockResolvedValue({
      ok: true,
      status: 200,
      data: [compatibleSkill],
    });

    render(<AssessmentEditPage assessmentId="1" created={false} />);

    await waitFor(() =>
      expect(screen.getByTestId("authoring-skill-state")).toHaveTextContent(
        "loaded:Balarila at Gramatika",
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Simulate AI approval" }));

    await waitFor(() => expect(mockLoadAssessment).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId("authoring-skill-state")).toHaveTextContent(
      "loaded:Balarila at Gramatika",
    );
    expect(
      screen.getByRole("button", { name: "Balarila at Gramatika" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.queryByText("Not linked to this offering — retained"),
    ).not.toBeInTheDocument();
    expect(mockLoadSkills).toHaveBeenCalledTimes(1);
  });

  it("keeps the retained warning for a genuinely incompatible active Skill", async () => {
    const incompatibleQuestion: QuestionRecord = {
      ...savedQuestion,
      skills: [{ id: 8, name: "Historical grammar", is_active: true }],
    };
    mockLoadAssessment.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        ...baseAssessment,
        curriculum_subject: activeOffering,
        questions: [incompatibleQuestion],
      },
    });
    mockLoadSkills.mockResolvedValue({
      ok: true,
      status: 200,
      data: [compatibleSkill],
    });

    render(<AssessmentEditPage assessmentId="1" created={false} />);

    expect(
      await screen.findByText("Not linked to this offering — retained"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: /Historical grammar.*Not linked to this offering.*retained/,
      }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("reloads Skills for a changed offering and ignores the older response", async () => {
    const olderSkillResponse = deferred<{
      ok: true;
      status: 200;
      data: SkillRecord[];
    }>();
    const secondOffering = {
      ...activeOffering,
      id: 18,
      subject: { id: 4, name: "Filipino" },
    };
    mockLoadAssessment
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: { ...baseAssessment, curriculum_subject: activeOffering },
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: {
          ...baseAssessment,
          id: 2,
          subject: "Filipino",
          curriculum_subject: secondOffering,
        },
      });
    mockLoadSkills
      .mockReturnValueOnce(olderSkillResponse.promise)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: [{ id: 9, name: "New offering Skill" }],
      });

    const view = render(
      <AssessmentEditPage assessmentId="1" created={false} />,
    );
    await waitFor(() => expect(mockLoadSkills).toHaveBeenCalledTimes(1));
    const oldSignal = mockLoadSkills.mock.calls[0][0] as AbortSignal;

    view.rerender(<AssessmentEditPage assessmentId="2" created={false} />);

    await waitFor(() =>
      expect(screen.getByTestId("authoring-skill-state")).toHaveTextContent(
        "loaded:New offering Skill",
      ),
    );
    expect(mockLoadSkills).toHaveBeenNthCalledWith(
      2,
      expect.any(AbortSignal),
      { curriculumSubjectId: 18 },
    );
    expect(oldSignal.aborted).toBe(true);

    await act(async () => {
      olderSkillResponse.resolve({
        ok: true,
        status: 200,
        data: [{ id: 7, name: "Old offering Skill" }],
      });
      await olderSkillResponse.promise;
    });

    expect(screen.getByTestId("authoring-skill-state")).toHaveTextContent(
      "loaded:New offering Skill",
    );
    expect(screen.getByTestId("authoring-skill-state")).not.toHaveTextContent(
      "Old offering Skill",
    );
  });

  it("retries the current offering's Skill request after a failure", async () => {
    mockLoadAssessment.mockResolvedValue({
      ok: true,
      status: 200,
      data: { ...baseAssessment, curriculum_subject: activeOffering },
    });
    mockLoadSkills
      .mockResolvedValueOnce({ ok: false, status: 503, error: null })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: [compatibleSkill],
      });

    render(<AssessmentEditPage assessmentId="1" created={false} />);

    expect(
      await screen.findByText("SkillTrack is temporarily unavailable. Please try again."),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Retry compatible Skills" }),
    );

    await waitFor(() =>
      expect(screen.getByTestId("authoring-skill-state")).toHaveTextContent(
        "loaded:Balarila at Gramatika",
      ),
    );
    expect(mockLoadSkills).toHaveBeenCalledTimes(2);
    expect(mockLoadSkills).toHaveBeenLastCalledWith(expect.any(AbortSignal), {
      curriculumSubjectId: 17,
    });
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
