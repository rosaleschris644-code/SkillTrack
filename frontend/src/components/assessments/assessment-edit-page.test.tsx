import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SkillRecord } from "@/lib/academics/types";
import { AuthContext, type AuthContextValue } from "@/components/auth/auth-provider";
import type { AiQuestionBatchInput, AssessmentDetail } from "@/lib/assessments/types";
import type { QuestionRecord } from "@/lib/assessments/types";

const mockLoadAssessment = vi.fn();
const mockLoadSkills = vi.fn();
const mockGenerate = vi.fn();
const mockApprove = vi.fn();
const mockBatch = vi.fn();
const mockUpdate = vi.fn();
const mockPublish = vi.fn();
const mockDeleteQuestion = vi.fn();
const mockLoadIntegrity = vi.fn();
const mockUpdateIntegrity = vi.fn();
const push = vi.fn();
const integration = vi.hoisted(() => ({ realAssistant: false, realAuthoring: false }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
const auth = { status: "authenticated", isLoggingOut: false, user: { id: 2, role: "TEACHER" } };
vi.mock("@/components/auth/use-auth", () => ({ useAuth: () => auth }));
vi.mock("@/lib/academics/client", () => ({
  loadSkillList: (...args: unknown[]) => mockLoadSkills(...args),
  loadCurriculumSubjectOfferingList: async () => ({ ok: true, status: 200, data: [activeOffering] }),
}));
vi.mock("@/lib/assessments/integrity-client", () => ({
  loadTeacherIntegrityPolicy: (...args: unknown[]) => mockLoadIntegrity(...args),
  updateTeacherIntegrityPolicy: (...args: unknown[]) => mockUpdateIntegrity(...args),
}));
vi.mock("@/lib/assessments/client", async () => ({
  ...await vi.importActual<typeof import("@/lib/assessments/client")>("@/lib/assessments/client"),
  loadAssessment: (...args: unknown[]) => mockLoadAssessment(...args),
  updateAssessment: (...args: unknown[]) => mockUpdate(...args),
  deleteQuestion: (...args: unknown[]) => mockDeleteQuestion(...args),
  publishAssessment: (...args: unknown[]) => mockPublish(...args),
  generateAiQuestionDrafts: (...args: unknown[]) => mockGenerate(...args),
  generateAssessmentQuestionDraftsFromDocument: vi.fn(),
  approveAiQuestionDraft: (...args: unknown[]) => mockApprove(...args),
  approveAiQuestionBatch: (...args: unknown[]) => mockBatch(...args),
}));
vi.mock("@/components/assessments/assessment-ai-question-assistant", async () => {
  const actual = await vi.importActual<typeof import("@/components/assessments/assessment-ai-question-assistant")>(
    "@/components/assessments/assessment-ai-question-assistant",
  );
  return {
    AssessmentAiQuestionAssistant: (props: ComponentProps<typeof actual.AssessmentAiQuestionAssistant>) => {
      if (integration.realAssistant) return <actual.AssessmentAiQuestionAssistant {...props} />;
      const { availableSkills, skillLoadState, onQuestionAdded, onBatchAdded } = props;
      return (
        <section>
          <button type="button">Upload learning material</button>
          <button type="button" onClick={() => onQuestionAdded(savedQuestion)}>
            Simulate AI approval
          </button>
          <button type="button" onClick={() => void onBatchAdded?.(2)}>Simulate batch approval</button>
          <output data-testid="assistant-skill-state">
            {skillLoadState}:{availableSkills.map((skill) => skill.name).join(",")}
          </output>
        </section>
      );
    },
  };
});
vi.mock(
  "@/components/assessments/assessment-question-authoring",
  async () => {
    const { AssessmentQuestionEditor } = await vi.importActual<
      typeof import("@/components/assessments/assessment-question-editor")
    >("@/components/assessments/assessment-question-editor");
    const actual = await vi.importActual<typeof import("@/components/assessments/assessment-question-authoring")>(
      "@/components/assessments/assessment-question-authoring",
    );
    return {
      AssessmentQuestionAuthoring: (props: ComponentProps<typeof actual.AssessmentQuestionAuthoring>) => {
        if (integration.realAuthoring) return <actual.AssessmentQuestionAuthoring {...props} />;
        const { assessment, availableSkills, skillLoadState, skillLoadError, onRetrySkillLoad, reloadAssessment, onPublish } = props;
        const question = assessment.questions[0];
        return (
          <section>
            <output data-testid="authoritative-question-ids">{assessment.questions.map((q) => q.id).join(",")}</output>
            <button type="button" onClick={() => void reloadAssessment?.(new AbortController().signal)}>Simulate question save</button>
            <button type="button" onClick={onPublish}>Simulate publish</button>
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
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  mockLoadAssessment.mockReset();
  mockLoadSkills.mockReset();
  mockGenerate.mockReset();
  mockApprove.mockReset();
  mockBatch.mockReset();
  mockUpdate.mockReset();
  mockPublish.mockReset();
  mockDeleteQuestion.mockReset();
  mockLoadIntegrity.mockReset();
  mockUpdateIntegrity.mockReset();
  push.mockReset();
  integration.realAssistant = false;
  integration.realAuthoring = false;
  auth.status = "authenticated";
  auth.isLoggingOut = false;
  auth.user = { id: 2, role: "TEACHER" };
  mockLoadSkills.mockResolvedValue({ ok: true, status: 200, data: [] });
});

describe("AssessmentEditPage curriculum context", () => {
  it("retries a recoverable background refresh without remounting the editor", async () => {
    mockLoadAssessment.mockResolvedValueOnce({ ok: true, status: 200, data: baseAssessment })
      .mockResolvedValueOnce({ ok: false, status: 503, error: null })
      .mockResolvedValueOnce({ ok: true, status: 200, data: { ...baseAssessment, title: "Refreshed assessment" } });
    render(<AssessmentEditPage assessmentId="1" created={false} />);
    fireEvent.click(await screen.findByRole("button", { name: "Simulate AI approval" }));
    const editor = screen.getByRole("button", { name: "Simulate AI approval" });
    const retry = await screen.findByRole("button", { name: "Retry draft refresh" });
    expect(editor).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Draft unavailable" })).not.toBeInTheDocument();
    fireEvent.click(retry);
    await waitFor(() => expect(mockLoadAssessment).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Retry draft refresh" })).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Simulate AI approval" })).toBe(editor);
  });

  it.each([401, 403, 404, "PUBLISHED"])("still fails closed for a background %s response", async (failure) => {
    mockLoadAssessment.mockResolvedValueOnce({ ok: true, status: 200, data: baseAssessment })
      .mockResolvedValueOnce(failure === "PUBLISHED"
        ? { ok: true, status: 200, data: { ...baseAssessment, status: "PUBLISHED" } }
        : { ok: false, status: failure, error: null });
    render(<AssessmentEditPage assessmentId="1" created={false} />);
    fireEvent.click(await screen.findByRole("button", { name: "Simulate AI approval" }));
    expect(await screen.findByRole("heading", { name: "Draft unavailable" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Simulate AI approval" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry draft refresh" })).not.toBeInTheDocument();
  });

  it.each(["503", "network"])("retains the real assistant's committed-but-lost batch after a background %s failure", async (failure) => {
    integration.realAssistant = true;
    const background = deferred<{ ok: false; status: number; error: null }>();
    const drafts = Array.from({ length: 3 }, (_, index) => ({
      draft_id: `draft-${index}`, prompt: `Reviewed question ${index + 1}?`, points: 1,
      explanation: "Teacher review required.", difficulty: "easy",
      skill: { id: 7, code: "SK-7", name: compatibleSkill.name },
      choices: ["First", "Second", "Third", "Fourth"].map((text, choice) => ({ text, is_correct: choice === 0 })),
    }));
    const questions: QuestionRecord[] = drafts.map((draft, index) => ({
      ...savedQuestion, id: 101 + index, position: index + 1, prompt: draft.prompt,
      choices: draft.choices.map((choice, position) => ({ ...choice, id: 201 + index * 4 + position, position: position + 1 })),
    }));
    mockLoadSkills.mockResolvedValue({ ok: true, status: 200, data: [compatibleSkill] });
    mockLoadAssessment.mockResolvedValueOnce({ ok: true, status: 200, data: baseAssessment })
      .mockReturnValueOnce(background.promise)
      .mockResolvedValueOnce({ ok: true, status: 200, data: { ...baseAssessment, questions, total_points: 3 } });
    mockGenerate.mockResolvedValue({ ok: true, status: 200, data: { source: "GEMINI", drafts } });
    mockApprove.mockResolvedValue({ ok: true, status: 201, data: questions[0] });
    // Model a committed server receipt whose first response was lost, then a 200 replay.
    let committedInput: AiQuestionBatchInput | null = null;
    mockBatch.mockImplementation(async (_id: number, input: AiQuestionBatchInput) => {
      if (!committedInput) {
        committedInput = structuredClone(input);
        throw new TypeError("Response lost after server commit");
      }
      expect(input).toEqual(committedInput);
      return { ok: true, status: 200, data: {
        operation_id: input.operation_id, assessment_id: 1, questions: questions.slice(1),
      } };
    });
    render(<AssessmentEditPage assessmentId="1" created={false} />);
    fireEvent.change(await screen.findByLabelText("Topic"), { target: { value: "Grammar" } });
    fireEvent.change(screen.getByLabelText("Number of drafts"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate drafts" }));
    await screen.findByText(drafts[0].prompt);
    fireEvent.click(screen.getAllByRole("button", { name: "Add to assessment" })[0]);
    await waitFor(() => expect(mockLoadAssessment).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole("button", { name: "Generate drafts" })).toBeEnabled());
    screen.getAllByRole("checkbox", { name: /I reviewed this question for bulk addition/ }).forEach((box) => fireEvent.click(box));
    fireEvent.click(screen.getByRole("button", { name: "Add All Reviewed to Assessment" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm add reviewed questions" }));
    await screen.findByText(/The outcome or refresh could not be confirmed/);
    const frozen = JSON.stringify(mockBatch.mock.calls[0][1]);
    await act(async () => {
      if (failure === "503") background.resolve({ ok: false, status: 503, error: null });
      else background.reject(new TypeError("Background refresh disconnected"));
      await background.promise.catch(() => undefined);
    });
    expect(screen.queryByRole("heading", { name: "Draft unavailable" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Draft with AI" })).toBeInTheDocument();
    expect(screen.getByText(/last loaded draft and batch retry information have been kept/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry draft refresh" })).toBeDisabled();
    expect(screen.getAllByRole("checkbox", { name: /I reviewed this question for bulk addition/ })).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Retry same batch operation" }));
    await screen.findByText(/2 questions added in one confirmed operation/);
    expect(mockBatch).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(mockBatch.mock.calls[1][1])).toBe(frozen);
    expect(mockApprove).toHaveBeenCalledTimes(1);
    expect(mockLoadAssessment).toHaveBeenCalledTimes(3);
    expect(screen.getByTestId("authoritative-question-ids")).toHaveTextContent("101,102,103");
    expect(screen.queryByText(/last loaded draft and batch retry information have been kept/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry same batch operation" })).not.toBeInTheDocument();
  });

  it("refreshes authoritative questions once per batch without appending receipt snapshots", async () => {
    const questions = [savedQuestion, { ...savedQuestion, id: 12, position: 2, prompt: "Current second question" }];
    mockLoadAssessment.mockResolvedValueOnce({ ok: true, status: 200, data: baseAssessment })
      .mockResolvedValueOnce({ ok: true, status: 200, data: { ...baseAssessment, questions, total_points: 2 } });
    render(<AssessmentEditPage assessmentId="1" created={false} />);
    fireEvent.click(await screen.findByRole("button", { name: "Simulate batch approval" }));
    await waitFor(() => expect(screen.getByTestId("authoritative-question-ids")).toHaveTextContent("11,12"));
    expect(mockLoadAssessment).toHaveBeenCalledTimes(2);
    expect(screen.getByText("2 questions added. Assessment refreshed.")).toBeInTheDocument();
    expect(screen.getAllByTestId("authoritative-question-ids")).toHaveLength(1);
  });
  it("renders saved identity, status and the selected active offering", async () => {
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
      screen.getByRole("heading", { name: "Assessment", level: 1 }),
    ).toBeInTheDocument();

    expect(await screen.findByRole("option", { name: "QA-FW — Grade 7 — English" })).toBeEnabled();
    expect(screen.getByText("Draft")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: /subject by grade/i })).toHaveValue("17");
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

    expect(await screen.findByRole("option", { name: /Inactive$/ })).toBeDisabled();
    expect(screen.getByText(/remains linked to the draft/i)).toBeInTheDocument();

    mockLoadAssessment.mockResolvedValue({
      ok: true,
      status: 200,
      data: { ...baseAssessment, id: 2, curriculum_subject: null },
    });
    rerender(<AssessmentEditPage assessmentId="2" created={false} />);

    expect(await screen.findByText(/legacy assessment is not linked/i)).toBeInTheDocument();
    expect(screen.getByLabelText("Subject")).toBeInTheDocument();
    expect(screen.getByLabelText("Grade level")).toBeInTheDocument();
  });
});

describe("AssessmentEditPage saved state and access", () => {
  const ok = (data: AssessmentDetail) => ({ ok: true as const, status: 200, data });

  it.each(["patch first", "refresh first"])(
    "keeps newer metadata from an overlapping authoritative refresh with %s",
    async (order) => {
      const patch = deferred<ReturnType<typeof ok>>();
      const read = deferred<ReturnType<typeof ok>>();
      mockLoadAssessment.mockResolvedValueOnce(ok(baseAssessment)).mockReturnValueOnce(read.promise);
      mockUpdate.mockReturnValue(patch.promise);
      render(<AssessmentEditPage assessmentId="1" created={false} />);
      const title = await screen.findByLabelText("Title");
      fireEvent.change(title, { target: { value: "First accepted title" } });
      fireEvent.submit(title.closest("form")!);
      fireEvent.click(screen.getByRole("button", { name: "Simulate AI approval" }));
      await waitFor(() => expect(mockLoadAssessment).toHaveBeenCalledTimes(2));

      // Two row writes within one millisecond, with a read after both commits.
      const first = ok({ ...baseAssessment, title: "First accepted title", updated_at: "2026-01-01T00:01:00.123401Z" });
      const later = ok({
        ...baseAssessment, title: "Later accepted title", updated_at: "2026-01-01T08:01:00.123402+08:00",
        questions: [savedQuestion], total_points: 1,
      });
      mockLoadAssessment.mockResolvedValueOnce(later);
      if (order === "patch first") {
        await act(async () => patch.resolve(first));
        await act(async () => read.resolve(later));
      } else {
        await act(async () => read.resolve(later));
        await act(async () => patch.resolve(first));
      }
      expect(screen.getByTestId("authoritative-question-ids")).toHaveTextContent("11");
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Later accepted title");
      expect(title).toHaveValue("Later accepted title");
      expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument();
      await waitFor(() => expect(screen.getByRole("button", { name: "Save details" })).toBeEnabled());
      expect(mockLoadAssessment).toHaveBeenCalledTimes(order === "patch first" ? 2 : 3);
    },
  );

  it("accepts current saved questions and points from a complete metadata confirmation", async () => {
    mockLoadAssessment.mockResolvedValue(ok(baseAssessment));
    mockUpdate.mockResolvedValue(ok({
      ...baseAssessment, title: "Metadata confirmed", updated_at: "2026-01-01T00:01:00Z",
      questions: [savedQuestion], total_points: 1,
    }));
    render(<AssessmentEditPage assessmentId="1" created={false} />);
    const title = await screen.findByLabelText("Title");
    fireEvent.change(title, { target: { value: "Metadata confirmed" } });
    fireEvent.submit(title.closest("form")!);
    await screen.findByText("Assessment details saved.");
    expect(screen.getByTestId("authoritative-question-ids")).toHaveTextContent("11");
    expect(screen.getByText("1 question · 1 point")).toBeInTheDocument();
    expect(mockLoadAssessment).toHaveBeenCalledTimes(1);
  });

  it.each(["equal", "invalid"] as const)(
    "preserves submitted input through a failed saved draft check with %s timestamps",
    async (kind) => {
      const version = kind === "equal" ? "2026-01-01T00:01:00Z" : "unknown-version";
      const submitted = { ...baseAssessment, title: "Teacher entered title", updated_at: version };
      const competing = { ...submitted, title: "Title from overlapping read" };
      const verified = {
        ...submitted, title: kind === "equal" ? submitted.title : "Verified competing title",
        description: "Verified server description",
      };
      const patch = deferred<ReturnType<typeof ok>>();
      const read = deferred<ReturnType<typeof ok>>();
      const retry = deferred<ReturnType<typeof ok>>();
      mockLoadAssessment.mockResolvedValueOnce(ok(baseAssessment)).mockReturnValueOnce(read.promise)
        .mockResolvedValueOnce({ ok: false, status: 503, fieldErrors: {}, nonFieldError: null })
        .mockReturnValueOnce(retry.promise);
      mockUpdate.mockReturnValueOnce(patch.promise);
      render(<AssessmentEditPage assessmentId="1" created={false} />);
      const title = await screen.findByLabelText("Title");
      const instructions = screen.getByLabelText("Instructions");
      const enteredTitle = kind === "equal" ? "  Teacher entered title  " : submitted.title;
      fireEvent.change(title, { target: { value: enteredTitle } });
      fireEvent.submit(title.closest("form")!);
      fireEvent.click(screen.getByRole("button", { name: "Simulate AI approval" }));
      await act(async () => read.resolve(ok(competing)));
      expect(screen.getByRole("heading", { name: competing.title })).toBeInTheDocument();
      expect(title).toHaveValue(enteredTitle);
      await act(async () => patch.resolve(ok(submitted)));

      const retryButton = await screen.findByRole("button", { name: "Retry saved draft check" });
      expect(title).toHaveValue(enteredTitle);
      expect(screen.getByText("Save received. The saved details still need to be verified.")).toBeInTheDocument();
      expect(screen.queryByText("A newer saved version was loaded.")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Save details" })).toBeDisabled();
      fireEvent.click(retryButton);
      fireEvent.change(instructions, { target: { value: "Typed during recovery" } });
      expect(title).toHaveValue(enteredTitle);
      await act(async () => retry.resolve(ok(verified)));

      expect(screen.getByRole("heading", { name: verified.title })).toBeInTheDocument();
      expect(screen.getByLabelText("Description")).toHaveValue(verified.description);
      expect(instructions).toHaveValue("Typed during recovery");
      if (kind === "invalid") {
        expect(title).toHaveValue(submitted.title);
        expect(screen.getByText(/saved draft changed while you were editing/i)).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "Use saved values for these fields" }));
      } else {
        expect(screen.queryByRole("button", { name: "Use saved values for these fields" })).not.toBeInTheDocument();
      }
      expect(title).toHaveValue(verified.title);
      expect(instructions).toHaveValue("Typed during recovery");
      expect(screen.getByRole("button", { name: "Save details" })).toBeEnabled();
      expect(mockLoadAssessment).toHaveBeenCalledTimes(4);
      expect(mockUpdate).toHaveBeenCalledTimes(1);
      mockUpdate.mockResolvedValueOnce(ok({ ...verified, instructions: "Typed during recovery" }));
      fireEvent.click(screen.getByRole("button", { name: "Save details" }));
      expect(mockUpdate).toHaveBeenLastCalledWith(1, expect.objectContaining({
        title: verified.title, description: verified.description, instructions: "Typed during recovery",
      }), expect.any(AbortSignal));
      await screen.findByText("Assessment details saved.");
    },
  );

  it.each(["submitted", "competing"] as const)(
    "keeps a post-submit return to the original title when verification confirms the %s title",
    async (confirmed) => {
      const initial = { ...baseAssessment, title: "Original title" };
      const submitted = { ...initial, title: "Submitted replacement", updated_at: "2026-01-01T00:01:00Z" };
      const competing = { ...submitted, title: "Title from overlapping read" };
      const verified = confirmed === "submitted" ? submitted : competing;
      const patch = deferred<ReturnType<typeof ok>>();
      const overlap = deferred<ReturnType<typeof ok>>();
      const retry = deferred<ReturnType<typeof ok>>();
      const failedRead = { ok: false, status: 503, fieldErrors: {}, nonFieldError: null };
      mockLoadAssessment.mockResolvedValueOnce(ok(initial)).mockReturnValueOnce(overlap.promise)
        .mockResolvedValueOnce(failedRead);
      if (confirmed === "competing") mockLoadAssessment.mockResolvedValueOnce(failedRead);
      mockLoadAssessment.mockReturnValueOnce(retry.promise);
      mockUpdate.mockReturnValueOnce(patch.promise);
      render(<AssessmentEditPage assessmentId="1" created={false} />);
      const title = await screen.findByLabelText("Title");
      fireEvent.change(title, { target: { value: submitted.title } });
      fireEvent.submit(title.closest("form")!);
      fireEvent.click(screen.getByRole("button", { name: "Simulate AI approval" }));
      await act(async () => overlap.resolve(ok(competing)));
      expect(screen.getByRole("heading", { name: competing.title })).toBeInTheDocument();
      await act(async () => patch.resolve(ok(submitted)));

      const retryButton = await screen.findByRole("button", { name: "Retry saved draft check" });
      const instructions = screen.getByLabelText("Instructions");
      const recoveryEdit = "A separate recovery edit";
      expect(title).toHaveValue(submitted.title);
      expect(screen.getByRole("button", { name: "Save details" })).toBeDisabled();
      fireEvent.change(title, { target: { value: initial.title } });
      fireEvent.change(instructions, { target: { value: recoveryEdit } });
      fireEvent.click(retryButton);
      if (confirmed === "competing") {
        const retryAgain = await screen.findByRole("button", { name: "Retry saved draft check" });
        expect(title).toHaveValue(initial.title);
        expect(instructions).toHaveValue(recoveryEdit);
        expect(screen.getByRole("button", { name: "Save details" })).toBeDisabled();
        fireEvent.click(retryAgain);
      }
      await act(async () => retry.resolve(ok(verified)));

      expect(screen.getByRole("heading", { name: verified.title })).toBeInTheDocument();
      expect(title).toHaveValue(initial.title);
      expect(instructions).toHaveValue(recoveryEdit);
      expect(mockLoadAssessment).toHaveBeenCalledTimes(confirmed === "competing" ? 5 : 4);
      expect(mockUpdate).toHaveBeenCalledTimes(1);
      const conflict = screen.queryByRole("button", { name: "Use saved values for these fields" });
      if (confirmed === "competing") {
        expect(conflict?.closest('[role="status"]')).toHaveTextContent("Title");
      } else {
        expect(conflict).not.toBeInTheDocument();
      }
      const save = screen.getByRole("button", { name: "Save details" });
      expect(save).toBeEnabled();
      mockUpdate.mockResolvedValueOnce(ok({ ...verified, title: initial.title, instructions: recoveryEdit }));
      fireEvent.click(save);
      await screen.findByText("Assessment details saved.");
      expect(mockUpdate).toHaveBeenLastCalledWith(1, expect.objectContaining({
        title: initial.title, instructions: recoveryEdit,
      }), expect.any(AbortSignal));
    },
  );

  it("uses the complete reload after actual question removal and rebases unedited metadata", async () => {
    integration.realAuthoring = true;
    const current = { ...baseAssessment, questions: [savedQuestion], total_points: 1 };
    const refreshed = {
      ...baseAssessment, title: "New title from another tab", instructions: "Updated server instructions",
      updated_at: "2026-01-01T00:01:00Z",
    };
    mockLoadAssessment.mockResolvedValueOnce(ok(current)).mockResolvedValueOnce(ok(refreshed));
    mockDeleteQuestion.mockResolvedValue({ ok: true, status: 204 });
    mockUpdate.mockResolvedValue(ok({ ...refreshed, description: "Locally edited description" }));
    render(<AssessmentEditPage assessmentId="1" created={false} />);
    const description = await screen.findByLabelText("Description");
    fireEvent.change(description, { target: { value: "Locally edited description" } });
    fireEvent.click(screen.getByRole("button", { name: "Remove question" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm removal" }));
    expect(await screen.findByRole("heading", { name: refreshed.title })).toBeInTheDocument();
    expect(description).toHaveValue("Locally edited description");
    expect(screen.getByLabelText("Instructions")).toHaveValue("Updated server instructions");
    expect(screen.getByText("0 questions · 0 points")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    expect(mockUpdate).toHaveBeenCalledWith(1, expect.objectContaining({
      title: refreshed.title,
      instructions: refreshed.instructions,
      description: "Locally edited description",
    }), expect.any(AbortSignal));
  });

  it.each(["patch first", "question first"])(
    "rechecks overlapping, different question snapshots once with %s",
    async (order) => {
      const patch = deferred<ReturnType<typeof ok>>();
      const read = deferred<ReturnType<typeof ok>>();
      const oldQuestions = [savedQuestion];
      const newQuestions = [...oldQuestions, { ...savedQuestion, id: 12, position: 2 }];
      const saved = { ...baseAssessment, title: "Saved metadata", updated_at: "2026-01-01T00:01:00Z" };
      mockLoadAssessment.mockResolvedValueOnce(ok(baseAssessment)).mockReturnValueOnce(read.promise)
        .mockResolvedValueOnce(ok({ ...saved, questions: newQuestions, total_points: 2 }));
      mockUpdate.mockReturnValue(patch.promise);
      render(<AssessmentEditPage assessmentId="1" created={false} />);
      const title = await screen.findByLabelText("Title");
      fireEvent.change(title, { target: { value: saved.title } });
      fireEvent.submit(title.closest("form")!);
      fireEvent.click(screen.getByRole("button", { name: "Simulate question save" }));
      const confirmation = ok({ ...saved, questions: oldQuestions, total_points: 1 });
      const questionRead = ok({ ...baseAssessment, questions: newQuestions, total_points: 2 });
      if (order === "patch first") {
        await act(async () => patch.resolve(confirmation));
        await act(async () => read.resolve(questionRead));
      } else {
        await act(async () => read.resolve(questionRead));
        await act(async () => patch.resolve(confirmation));
      }
      await waitFor(() => expect(mockLoadAssessment).toHaveBeenCalledTimes(3));
      await waitFor(() => expect(screen.getByRole("button", { name: "Save details" })).toBeEnabled());
      expect(screen.getByText("2 questions · 2 points")).toBeInTheDocument();
      expect(title).toHaveValue(saved.title);
    },
  );

  it("reports a failed reconciliation, preserves the tracking setting, and aborts a retry on identity change", async () => {
    const patch = deferred<ReturnType<typeof ok>>();
    const read = deferred<ReturnType<typeof ok>>();
    const retry = deferred<ReturnType<typeof ok>>();
    const tracked = { ok: true, status: 200, data: { tracking_enabled: true } };
    mockLoadIntegrity.mockResolvedValue({ ...tracked, data: { tracking_enabled: false } });
    mockUpdateIntegrity.mockResolvedValue(tracked);
    mockLoadAssessment.mockResolvedValueOnce(ok(baseAssessment)).mockReturnValueOnce(read.promise)
      .mockResolvedValueOnce({ ok: false, status: 503, fieldErrors: {}, nonFieldError: null })
      .mockReturnValueOnce(retry.promise)
      .mockResolvedValueOnce(ok({ ...baseAssessment, created_by: 5, title: "New identity draft" }));
    mockUpdate.mockReturnValue(patch.promise);
    const authValue = (id: number): AuthContextValue => ({
      status: "authenticated", user: { id, role: "TEACHER", username: "preview", first_name: "", last_name: "" },
      isLoggingOut: false, sessionError: null, acceptUser: vi.fn(), reloadSession: vi.fn(), logout: vi.fn(),
    });
    const element = (id: number) => (
      <AuthContext.Provider value={authValue(id)}><AssessmentEditPage assessmentId="1" created={false} /></AuthContext.Provider>
    );
    const view = render(element(2));
    const tracking = await screen.findByRole("checkbox", { name: "Track when students leave the assessment page" });
    await waitFor(() => expect(tracking).toBeEnabled());
    fireEvent.click(tracking);
    await waitFor(() => expect(tracking).toBeChecked());
    const title = screen.getByLabelText("Title");
    fireEvent.submit(title.closest("form")!);
    fireEvent.click(screen.getByRole("button", { name: "Simulate question save" }));
    const latest = { ...baseAssessment, title: "Title from overlapping read", questions: [savedQuestion], total_points: 1 };
    await act(async () => read.resolve(ok(latest)));
    await act(async () => patch.resolve(ok({ ...baseAssessment, title: "Saved before retry" })));
    expect(await screen.findByText(/could not verify the latest saved draft/i)).toBeInTheDocument();
    expect(screen.getByText("Save received. The saved details still need to be verified.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save details" })).toBeDisabled();
    expect(tracking).toBeChecked();
    expect(mockLoadIntegrity).toHaveBeenCalledTimes(1);
    expect(mockUpdateIntegrity).toHaveBeenCalledWith(1, { tracking_enabled: true }, expect.any(AbortSignal));
    expect(mockUpdate.mock.calls[0][1]).not.toHaveProperty("tracking_enabled");
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Retained while waiting" } });
    expect(screen.getByLabelText("Description")).toHaveValue("Retained while waiting");
    fireEvent.click(screen.getByRole("button", { name: "Retry saved draft check" }));
    await waitFor(() => expect(mockLoadAssessment).toHaveBeenCalledTimes(4));
    const retrySignal = mockLoadAssessment.mock.calls[3][1] as AbortSignal;
    auth.user = { id: 5, role: "TEACHER" };
    view.rerender(element(5));
    expect(retrySignal.aborted).toBe(true);
    await act(async () => retry.resolve(ok({ ...latest, title: "Obsolete retry" })));
    expect(await screen.findByRole("heading", { name: "New identity draft" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Obsolete retry" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Description")).not.toHaveValue("Retained while waiting");
    expect(screen.getByLabelText("Title")).toHaveValue("New identity draft");
    expect(screen.queryByText("Save received. The saved details still need to be verified.")).not.toBeInTheDocument();
  });

  it("keeps metadata and local question input mounted while navigating and reconciling a save", async () => {
    integration.realAuthoring = true;
    mockLoadAssessment.mockResolvedValue(ok({ ...baseAssessment, curriculum_subject: activeOffering }));
    mockUpdate.mockResolvedValue(ok({ ...baseAssessment, curriculum_subject: activeOffering, title: "Confirmed title" }));
    render(<AssessmentEditPage assessmentId="1" created />);
    expect(await screen.findByText("Draft ready for editing.")).toBeInTheDocument();
    const title = screen.getByLabelText("Title");
    fireEvent.change(title, { target: { value: "Entered title" } });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Assessment");
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add from Question Bank" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Upload learning material" })).toBeEnabled();
    const questions = screen.getByRole("link", { name: "Questions" });
    expect(document.querySelector(questions.getAttribute("href")!)).toBeInTheDocument();
    fireEvent.click(questions);
    fireEvent.click(screen.getByRole("button", { name: "Add blank question" }));
    const prompt = screen.getByLabelText("Question prompt");
    fireEvent.change(prompt, { target: { value: "Locally edited question" } });
    const review = screen.getByRole("link", { name: "Review and publish" });
    expect(document.querySelector(review.getAttribute("href")!)).toHaveTextContent("Publish readiness");
    fireEvent.click(review);
    fireEvent.click(screen.getByRole("link", { name: "Details and settings" }));
    expect(title).toHaveValue("Entered title");
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    await screen.findByText("Assessment details saved.");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Confirmed title");
    expect(title).toHaveValue("Confirmed title");
    expect(prompt).toBeInTheDocument();
    expect(prompt).toHaveValue("Locally edited question");
    expect(screen.getByRole("button", { name: "Check readiness" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Publish assessment" })).toBeDisabled();
  });

  it("keeps newer questions and totals when a metadata response arrives late", async () => {
    const update = deferred<ReturnType<typeof ok>>();
    const oneQuestion = { ...baseAssessment, questions: [savedQuestion], total_points: 1 };
    const twoQuestions = { ...oneQuestion, questions: [...oneQuestion.questions, {
      ...savedQuestion, id: 12, position: 2,
    }], total_points: 2 };
    const confirmed = { ...baseAssessment, title: "Changed metadata", updated_at: "2026-01-01T00:01:00Z" };
    mockLoadAssessment.mockResolvedValueOnce(ok(baseAssessment)).mockResolvedValueOnce(ok(oneQuestion))
      .mockResolvedValueOnce(ok(twoQuestions)).mockResolvedValue(ok({ ...confirmed, questions: twoQuestions.questions, total_points: 2 }));
    mockUpdate.mockReturnValue(update.promise);
    render(<AssessmentEditPage assessmentId="1" created={false} />);
    const title = await screen.findByLabelText("Title");
    fireEvent.change(title, { target: { value: "Changed metadata" } });
    fireEvent.click(screen.getByRole("button", { name: "Simulate question save" }));
    await screen.findByText("1 question · 1 point");
    expect(title).toHaveValue("Changed metadata");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Assessment");
    fireEvent.submit(title.closest("form")!);
    fireEvent.submit(title.closest("form")!);
    expect(mockUpdate).toHaveBeenCalledTimes(1);
    expect(title).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Simulate question save" }));
    await screen.findByText("2 questions · 2 points");
    await act(async () => update.resolve(ok({ ...oneQuestion, title: confirmed.title, updated_at: confirmed.updated_at })));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Changed metadata");
    expect(screen.getByTestId("authoritative-question-ids")).toHaveTextContent("11,12");
    expect(screen.getByText("2 questions · 2 points")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Save details" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Simulate question save" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Changed metadata");
  });

  it("merges a late AI refresh without rolling back confirmed metadata", async () => {
    const refresh = deferred<ReturnType<typeof ok>>();
    mockLoadAssessment.mockResolvedValueOnce(ok(baseAssessment)).mockReturnValueOnce(refresh.promise);
    mockUpdate.mockResolvedValue(ok({ ...baseAssessment, title: "New saved title", updated_at: "2026-01-01T00:01:00Z" }));
    render(<AssessmentEditPage assessmentId="1" created={false} />);
    fireEvent.click(await screen.findByRole("button", { name: "Simulate AI approval" }));
    await waitFor(() => expect(mockLoadAssessment).toHaveBeenCalledTimes(2));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "New saved title" } });
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    await screen.findByText("Assessment details saved.");
    await act(async () => refresh.resolve(ok({ ...baseAssessment, questions: [savedQuestion], total_points: 1 })));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("New saved title");
    expect(screen.getByText("1 question · 1 point")).toBeInTheDocument();
  });

  it("removes old editor state and ignores late save and publish results when the identity changes", async () => {
    const update = deferred<ReturnType<typeof ok>>();
    const publish = deferred<{ ok: true }>();
    mockLoadAssessment.mockResolvedValueOnce(ok(baseAssessment));
    mockLoadAssessment.mockResolvedValueOnce(ok({ ...baseAssessment, created_by: 5, title: "Other teacher draft" }));
    mockUpdate.mockReturnValue(update.promise);
    mockPublish.mockReturnValue(publish.promise);
    const view = render(<AssessmentEditPage assessmentId="1" created={false} />);
    const title = await screen.findByLabelText("Title");
    fireEvent.change(title, { target: { value: "Old teacher edits" } });
    fireEvent.submit(title.closest("form")!);
    fireEvent.click(screen.getByRole("button", { name: "Simulate publish" }));
    auth.user = { id: 5, role: "TEACHER" };
    view.rerender(<AssessmentEditPage assessmentId="1" created={false} />);
    expect(title).not.toBeInTheDocument();
    expect(mockUpdate.mock.calls[0][2].aborted).toBe(true);
    expect(mockPublish.mock.calls[0][1].aborted).toBe(true);
    await act(async () => {
      update.resolve(ok({ ...baseAssessment, title: "Late save" }));
      publish.resolve({ ok: true });
    });
    expect(await screen.findByRole("heading", { name: "Other teacher draft" })).toBeInTheDocument();
    expect(screen.queryByText("Late save")).not.toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it.each(["PUBLISHED", "CLOSED", "ARCHIVED", "wrong owner", "wrong ID"] as const)(
    "excludes a %s response even with the created query flag",
    async (state) => {
      const detail = state === "wrong owner" ? { ...baseAssessment, created_by: 55 } :
        state === "wrong ID" ? { ...baseAssessment, id: 11 } : { ...baseAssessment, status: state };
      mockLoadAssessment.mockResolvedValue(ok(detail));
      render(<AssessmentEditPage assessmentId="1" created />);
      expect(await screen.findByRole("heading", { name: "Draft unavailable" })).toBeInTheDocument();
      expect(screen.queryByLabelText("Title")).not.toBeInTheDocument();
      expect(screen.queryByText("Draft ready for editing.")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Upload learning material" })).not.toBeInTheDocument();
    },
  );

  it.each([401, 403, 404])("clears protected state after a metadata PATCH returns %i", async (status) => {
    mockLoadAssessment.mockResolvedValue(ok(baseAssessment));
    mockUpdate.mockResolvedValue({ ok: false, status, fieldErrors: {}, nonFieldError: null });
    render(<AssessmentEditPage assessmentId="1" created={false} />);
    fireEvent.submit((await screen.findByLabelText("Title")).closest("form")!);
    expect(await screen.findByRole("heading", { name: "Draft unavailable" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Title")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Simulate publish" })).not.toBeInTheDocument();
  });

  it.each(["logout", "unauthenticated", "role change", "resource change"])(
    "does not render the previous draft during %s",
    async (change) => {
      mockLoadAssessment.mockResolvedValueOnce(ok(baseAssessment)).mockReturnValueOnce(new Promise(() => {}));
      const view = render(<AssessmentEditPage assessmentId="1" created={false} />);
      expect(await screen.findByRole("heading", { name: "Assessment" })).toBeInTheDocument();
      if (change === "logout") auth.isLoggingOut = true;
      if (change === "unauthenticated") auth.status = "unauthenticated";
      if (change === "role change") auth.user.role = "ADMIN";
      view.rerender(<AssessmentEditPage assessmentId={change === "resource change" ? "2" : "1"} created={false} />);
      expect(screen.queryByLabelText("Title")).not.toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Assessment" })).not.toBeInTheDocument();
    },
  );
});
