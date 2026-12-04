import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AssessmentDetail } from "@/lib/assessments/types";

const mockLoadOfferings = vi.fn();
const mockCreateAssessment = vi.fn();
const mockUpdateAssessment = vi.fn();

vi.mock("@/lib/academics/client", () => ({
  loadCurriculumSubjectOfferingList: (...args: unknown[]) =>
    mockLoadOfferings(...args),
}));
vi.mock("@/lib/assessments/client", () => ({
  createAssessment: (...args: unknown[]) => mockCreateAssessment(...args),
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
  randomize_delivery_order: false,
  result_release_mode: "IMMEDIATE" as const,
  results_released_at: null,
  total_points: 0,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  questions: [],
};
const savedQuestion: AssessmentDetail["questions"][number] = {
  id: 1, question_type: "MCQ", prompt: "A saved question.", points: 1, position: 1,
  explanation: "", choices: [], skills: [], accepted_answer_groups: [], rubric_criteria: [],
};

beforeEach(() => {
  mockLoadOfferings.mockReset();
  mockUpdateAssessment.mockReset();
  mockCreateAssessment.mockReset();
  mockLoadOfferings.mockResolvedValue({
    ok: true,
    status: 200,
    data: [offeringA, offeringB],
  });
  mockUpdateAssessment.mockResolvedValue({ ok: true, status: 200, data: assessment });
  mockCreateAssessment.mockResolvedValue({ ok: true, status: 201, data: assessment });
});

describe("AssessmentMetadataForm curriculum mutation payloads", () => {
  function renderWithReconciliation(initial: AssessmentDetail) {
    const onSaved = vi.fn();
    const form = (data: AssessmentDetail, blocked = false) => (
      <AssessmentMetadataForm mode="edit" assessmentId={1} initialAssessment={data}
        onSaved={onSaved} editSaveBlocked={blocked} />
    );
    const view = render(form(initial));
    const refresh = (data: AssessmentDetail) => view.rerender(form(data));
    return {
      refresh,
      async receiveUnresolvedSave(receipt: AssessmentDetail, overlapping: AssessmentDetail) {
        mockUpdateAssessment.mockResolvedValueOnce({ ok: true, status: 200, data: receipt });
        onSaved.mockImplementationOnce(() => {
          view.rerender(form(overlapping, true));
          return { kind: "reconciling" };
        });
        fireEvent.click(screen.getByRole("button", { name: "Save details" }));
        await screen.findByText("Save received. The saved details still need to be verified.");
      },
    };
  }

  it.each(["linked", "legacy"])("gates a newly locked offering on a %s draft and retains other edits", async (kind) => {
    const initial = { ...assessment, curriculum_subject: kind === "linked" ? assessment.curriculum_subject : null };
    const onSaved = vi.fn();
    const form = (data: AssessmentDetail) => (
      <AssessmentMetadataForm mode="edit" assessmentId={1} initialAssessment={data} onSaved={onSaved} />
    );
    const view = render(form(initial));
    const selector = await screen.findByLabelText("Subject by grade");
    await waitFor(() => expect(selector).toBeEnabled());
    const description = screen.getByLabelText("Description");
    fireEvent.change(description, { target: { value: "Unrelated unsaved description" } });
    fireEvent.change(selector, { target: { value: "18" } });
    const locked = { ...initial, questions: [savedQuestion], total_points: 1 };
    view.rerender(form(locked));
    expect(selector).toBeDisabled();
    expect(selector).toHaveValue("18");
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    const error = "The draft has saved questions. Keep the saved curriculum to save your other edits.";
    expect(selector).toHaveAccessibleDescription(expect.stringContaining(error));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveFocus());
    expect(mockUpdateAssessment).not.toHaveBeenCalled();
    expect(description).toHaveValue("Unrelated unsaved description");

    fireEvent.click(screen.getByRole("button", { name: "Keep saved curriculum" }));
    expect(selector).toHaveValue(kind === "linked" ? "17" : "");
    if (kind === "legacy") {
      fireEvent.change(screen.getByLabelText("Subject", { exact: true }), { target: { value: "Legacy English" } });
    }
    mockUpdateAssessment.mockResolvedValue({
      ok: true, status: 200, data: { ...locked, description: "Unrelated unsaved description" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    await screen.findByText("Assessment details saved.");
    const payload = mockUpdateAssessment.mock.calls[0][1];
    expect(payload).not.toHaveProperty("curriculum_subject");
    expect(payload.description).toBe("Unrelated unsaved description");
    if (kind === "legacy") expect(payload.subject).toBe("Legacy English");
  });

  it("keeps a conflicting entry and allows accepting the saved version without clearing other edits", async () => {
    const onSaved = vi.fn();
    const form = (data: AssessmentDetail) => (
      <AssessmentMetadataForm mode="edit" assessmentId={1} initialAssessment={data} onSaved={onSaved} />
    );
    const view = render(form(assessment));
    const title = screen.getByLabelText("Title");
    const description = screen.getByLabelText("Description");
    fireEvent.change(title, { target: { value: "Entered title" } });
    fireEvent.change(description, { target: { value: "Entered description" } });
    view.rerender(form({ ...assessment, title: "Server title", instructions: "Server instructions" }));
    expect(title).toHaveValue("Entered title");
    expect(description).toHaveValue("Entered description");
    expect(screen.getByLabelText("Instructions")).toHaveValue("Server instructions");
    expect(screen.getByText(/saved draft changed while you were editing/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Use saved values for these fields" }));
    expect(title).toHaveValue("Server title");
    expect(description).toHaveValue("Entered description");
    expect(screen.queryByText(/saved draft changed while you were editing/i)).not.toBeInTheDocument();
  });

  it.each([
    { editedField: null, changedLabel: null, subject: "Latest legacy subject", grade_level: "Grade 8" },
    { editedField: "Subject", changedLabel: "Subject", subject: "Locally edited subject", grade_level: "Grade 8" },
    { editedField: "Grade level", changedLabel: "Grade level", subject: "Latest legacy subject", grade_level: "Grade 9" },
  ])("rebases hidden legacy fields independently with local edit $editedField", async ({
    editedField, changedLabel, subject, grade_level,
  }) => {
    const initial = { ...assessment, curriculum_subject: null };
    const latest = { ...initial, subject: "Latest legacy subject", grade_level: "Grade 8" };
    const description = "Keep the unrelated description edit";
    const onSaved = vi.fn();
    const form = (data: AssessmentDetail) => (
      <AssessmentMetadataForm mode="edit" assessmentId={1} initialAssessment={data} onSaved={onSaved} />
    );
    const view = render(form(initial));
    const selector = await screen.findByLabelText("Subject by grade");
    await waitFor(() => expect(selector).toBeEnabled());
    if (editedField) {
      fireEvent.change(screen.getByLabelText(editedField, { exact: true }), {
        target: { value: editedField === "Subject" ? subject : grade_level },
      });
    }
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: description } });
    fireEvent.change(selector, { target: { value: "18" } });
    view.rerender(form(latest));
    expect(selector).toHaveValue("18");
    expect(screen.queryByRole("button", { name: "Use saved values for these fields" })).not.toBeInTheDocument();

    fireEvent.change(selector, { target: { value: "" } });
    expect(screen.getByLabelText("Subject", { exact: true })).toHaveValue(subject);
    expect(screen.getByLabelText("Grade level", { exact: true })).toHaveValue(grade_level);
    expect(screen.getByLabelText("Description")).toHaveValue(description);
    const resolution = screen.queryByRole("button", { name: "Use saved values for these fields" });
    if (changedLabel) {
      expect(resolution?.closest('[role="status"]')).toHaveTextContent(changedLabel);
    } else {
      expect(resolution).not.toBeInTheDocument();
    }
    mockUpdateAssessment.mockResolvedValue({
      ok: true, status: 200, data: { ...latest, subject, grade_level, description },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    await screen.findByText("Assessment details saved.");
    const payload = mockUpdateAssessment.mock.calls[0][1];
    expect(payload).toMatchObject({ subject, grade_level, description });
    expect(payload).not.toHaveProperty("curriculum_subject");
  });

  it.each(["create", "edit"] as const)("uses current helper wording and exposes required context in %s", async (mode) => {
    render(<AssessmentMetadataForm mode={mode} assessmentId={mode === "edit" ? 1 : undefined}
      initialAssessment={mode === "edit" ? assessment : undefined} onSaved={vi.fn()} />);
    expect(await screen.findByRole("combobox", { name: "Subject by grade" })).toBeRequired();
    expect(screen.getByText("Subject and grade level come from the selected subject by grade.")).toBeInTheDocument();
    if (mode === "create") {
      expect(screen.getByText("Title and Subject by grade are required.")).toBeInTheDocument();
      expect(screen.getByLabelText("Title")).toBeRequired();
    }
    expect(screen.queryByText(/selected offering|Select an offering/)).not.toBeInTheDocument();
  });

  it("reconciles independent recovery edits and starts later submissions with fresh intent", async () => {
    const initial = { ...assessment, duration_minutes: null };
    const { receiveUnresolvedSave, refresh } = renderWithReconciliation(initial);
    const title = screen.getByLabelText("Title");
    const description = screen.getByLabelText("Description");
    const duration = screen.getByLabelText("Duration in minutes");
    const review = screen.getByLabelText("Correct-answer review");
    const immediate = screen.getByRole("radio", { name: /show results immediately/i });
    const manual = screen.getByRole("radio", { name: /release results after closing/i });
    const randomized = screen.getByRole("checkbox", { name: /randomize question and choice order/i });
    const receipt = {
      ...initial, title: "First submission", description: "Submitted description", duration_minutes: 20,
      randomize_delivery_order: true, result_release_mode: "MANUAL", answer_review_policy: "HIDDEN",
    } satisfies AssessmentDetail;
    const verified = {
      ...receipt, title: "Verified title", description: "Verified description", duration_minutes: 45,
      instructions: "Untouched field updated on the server", answer_review_policy: "IMMEDIATE",
    } satisfies AssessmentDetail;
    fireEvent.change(title, { target: { value: receipt.title } });
    fireEvent.change(description, { target: { value: receipt.description } });
    fireEvent.change(duration, { target: { value: "20" } });
    fireEvent.change(review, { target: { value: "HIDDEN" } });
    fireEvent.click(manual);
    fireEvent.click(randomized);
    await receiveUnresolvedSave(receipt, verified);

    fireEvent.change(title, { target: { value: "  Verified title  " } });
    fireEvent.change(description, { target: { value: initial.description } });
    fireEvent.change(duration, { target: { value: "" } });
    fireEvent.change(review, { target: { value: "IMMEDIATE" } });
    fireEvent.click(immediate);
    fireEvent.click(randomized);
    refresh(verified);
    expect(title).toHaveValue(verified.title);
    expect(description).toHaveValue(initial.description);
    expect(duration).toHaveValue(null);
    expect(review).toHaveValue("IMMEDIATE");
    expect(immediate).toBeChecked();
    expect(randomized).not.toBeChecked();
    expect(screen.getByLabelText("Instructions")).toHaveValue(verified.instructions);
    const resolution = screen.getByRole("button", { name: "Use saved values for these fields" });
    expect(resolution.closest('[role="status"]')).toHaveTextContent("Description, Duration");
    fireEvent.click(resolution);
    expect(description).toHaveValue(verified.description);
    expect(duration).toHaveValue(45);
    expect(immediate).toBeChecked();
    expect(randomized).not.toBeChecked();

    const saved = { ...verified, result_release_mode: "IMMEDIATE", randomize_delivery_order: false } satisfies AssessmentDetail;
    mockUpdateAssessment.mockResolvedValueOnce({ ok: true, status: 200, data: saved });
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    await screen.findByText("Assessment details saved.");
    const payload = mockUpdateAssessment.mock.calls[1][1];
    expect(payload).toEqual({
      title: verified.title, description: verified.description, instructions: verified.instructions,
      duration_minutes: 45, result_release_mode: "IMMEDIATE", randomize_delivery_order: false,
    });
    refresh(saved);
    expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument();

    const second = { ...saved, title: "Second submission" };
    const later = { ...second, description: "New description on the next attempt", randomize_delivery_order: true };
    fireEvent.change(title, { target: { value: second.title } });
    await receiveUnresolvedSave(second, { ...later, title: "Incidental second read" });
    fireEvent.change(title, { target: { value: "Another local title" } });
    fireEvent.change(title, { target: { value: second.title } });
    refresh(later);
    expect(title).toHaveValue(second.title);
    expect(description).toHaveValue(later.description);
    expect(randomized).toBeChecked();
    expect(screen.getByText("Saved details verified.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Use saved values for these fields" })).not.toBeInTheDocument();
    expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument();
  });

  it("preserves a recovery edit to a legacy subject hidden behind a provisional offering", async () => {
    const initial = { ...assessment, curriculum_subject: null };
    const { receiveUnresolvedSave, refresh } = renderWithReconciliation(initial);
    const selector = await screen.findByRole("combobox", { name: "Subject by grade" });
    await waitFor(() => expect(selector).toBeEnabled());
    const receipt = { ...initial, subject: "Submitted legacy subject" };
    const verified = { ...receipt, subject: "Verified legacy subject", grade_level: "Grade 8" };
    fireEvent.change(screen.getByLabelText("Subject", { exact: true }), { target: { value: receipt.subject } });
    await receiveUnresolvedSave(receipt, verified);
    fireEvent.change(screen.getByLabelText("Subject", { exact: true }), { target: { value: initial.subject } });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Separate recovery description" } });
    fireEvent.change(selector, { target: { value: "18" } });
    refresh(verified);
    expect(selector).toHaveValue("18");
    fireEvent.change(selector, { target: { value: "" } });
    expect(screen.getByLabelText("Subject", { exact: true })).toHaveValue(initial.subject);
    expect(screen.getByLabelText("Grade level", { exact: true })).toHaveValue("Grade 8");
    expect(screen.getByRole("button", { name: "Use saved values for these fields" }).closest('[role="status"]'))
      .toHaveTextContent("Subject");
    mockUpdateAssessment.mockResolvedValueOnce({
      ok: true, status: 200,
      data: { ...verified, subject: initial.subject, description: "Separate recovery description" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    await screen.findByText("Assessment details saved.");
    const payload = mockUpdateAssessment.mock.calls[1][1];
    expect(payload).toMatchObject({
      subject: initial.subject, grade_level: "Grade 8", description: "Separate recovery description",
    });
    expect(payload).not.toHaveProperty("curriculum_subject");
  });

  it("preserves an intentional return to the earlier linked offering after verification", async () => {
    const { receiveUnresolvedSave, refresh } = renderWithReconciliation(assessment);
    const selector = await screen.findByRole("combobox", { name: "Subject by grade" });
    await waitFor(() => expect(selector).toBeEnabled());
    const receipt = {
      ...assessment, curriculum_subject: offeringB, subject: offeringB.subject.name,
      grade_level: offeringB.grade_level.name,
    };
    fireEvent.change(selector, { target: { value: "18" } });
    await receiveUnresolvedSave(receipt, { ...receipt, description: "Overlapping server description" });
    fireEvent.change(selector, { target: { value: "17" } });
    refresh(receipt);

    expect(selector).toHaveValue("17");
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Use saved values for these fields" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    await screen.findByText("Assessment details saved.");
    const payload = mockUpdateAssessment.mock.calls[1][1];
    expect(payload.curriculum_subject).toBe(17);
    expect(payload).not.toHaveProperty("subject");
    expect(payload).not.toHaveProperty("grade_level");
  });

  it.each(["available", "empty", "error"])("saves unlinked legacy metadata with an optional selector when choices are %s", async (choices) => {
    const user = userEvent.setup();
    const legacy = { ...assessment, curriculum_subject: null };
    const onSaved = vi.fn();
    mockLoadOfferings.mockResolvedValue(choices === "error"
      ? { ok: false, status: 503 }
      : { ok: true, status: 200, data: choices === "empty" ? [] : [offeringA] });
    mockUpdateAssessment.mockResolvedValue({ ok: true, status: 200, data: legacy });
    render(<AssessmentMetadataForm mode="edit" assessmentId={1}
      initialAssessment={legacy} onSaved={onSaved} />);
    const selector = screen.getByRole("combobox", { name: "Subject by grade" });
    expect(selector).not.toBeRequired();
    expect(selector).toHaveAttribute("aria-required", "false");
    expect(selector).not.toHaveAttribute("required");
    expect(selector).toHaveValue("");
    if (choices !== "error") await waitFor(() => expect(selector).toBeEnabled());
    else await screen.findByRole("button", { name: "Retry" });
    if (choices === "error") expect(selector).toBeDisabled();
    expect(screen.getByRole("option", { name: "Keep legacy Subject and Grade Level" })).not.toHaveAttribute("disabled");
    await user.clear(screen.getByLabelText("Title"));
    await user.type(screen.getByLabelText("Title"), "Legacy title updated");
    await user.click(screen.getByRole("button", { name: "Save details" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(legacy));
    expect(mockUpdateAssessment).toHaveBeenCalledTimes(1);
    const payload = mockUpdateAssessment.mock.calls[0][1];
    expect(payload).toMatchObject({ title: "Legacy title updated", subject: "English", grade_level: "Grade 7" });
    expect(payload).not.toHaveProperty("curriculum_subject");
    expect(mockCreateAssessment).not.toHaveBeenCalled();
  });

  it("still validates the required legacy Subject without requiring a subject by grade", async () => {
    const user = userEvent.setup();
    render(<AssessmentMetadataForm mode="edit" assessmentId={1}
      initialAssessment={{ ...assessment, curriculum_subject: null }} onSaved={vi.fn()} />);
    await user.clear(screen.getByLabelText("Subject"));
    await user.click(screen.getByRole("button", { name: "Save details" }));
    expect((await screen.findAllByText("Enter a subject.")).length).toBeGreaterThan(0);
    expect(screen.getByRole("combobox", { name: "Subject by grade" })).not.toBeRequired();
    expect(screen.queryByText("Select a subject by grade.")).not.toBeInTheDocument();
    expect(mockUpdateAssessment).not.toHaveBeenCalled();
  });
  it.each(["IMMEDIATE", "HIDDEN"])("saves the Teacher's explicit answer-review policy %s", async (policy) => {
    const user = userEvent.setup();
    render(<AssessmentMetadataForm mode="edit" assessmentId={1} initialAssessment={assessment} onSaved={vi.fn()} />);
    expect(screen.getByLabelText("Correct-answer review")).toHaveValue("AFTER_CLOSE");
    await user.selectOptions(screen.getByLabelText("Correct-answer review"), policy);
    await user.click(screen.getByRole("button", { name: "Save details" }));
    expect(mockUpdateAssessment).toHaveBeenCalledWith(1, expect.objectContaining({ answer_review_policy: policy }), expect.any(AbortSignal));
  });
  it("defaults student delivery randomization off and sends the exact boolean", async () => {
    const user = userEvent.setup();
    render(<AssessmentMetadataForm mode="create" onSaved={vi.fn()} />);

    const randomize = screen.getByRole("checkbox", {
      name: "Randomize question and choice order",
    });
    expect(randomize).not.toBeChecked();
    await user.click(randomize);
    await user.selectOptions(screen.getByLabelText("Subject by grade"), "17");
    await user.type(screen.getByLabelText("Title"), "Randomized quiz");
    await user.click(screen.getByRole("button", { name: /create draft/i }));

    expect(mockCreateAssessment).toHaveBeenCalledWith(
      expect.objectContaining({ randomize_delivery_order: true }),
      expect.any(AbortSignal),
    );
  });

  it("preloads and can disable an enabled draft randomization setting", async () => {
    const user = userEvent.setup();
    render(
      <AssessmentMetadataForm
        mode="edit"
        assessmentId={assessment.id}
        initialAssessment={{ ...assessment, randomize_delivery_order: true }}
        onSaved={vi.fn()}
      />,
    );

    const randomize = await screen.findByRole("checkbox", {
      name: "Randomize question and choice order",
    });
    expect(randomize).toBeChecked();
    await user.click(randomize);
    await user.click(screen.getByRole("button", { name: /save details/i }));

    expect(mockUpdateAssessment).toHaveBeenCalledWith(
      assessment.id,
      expect.objectContaining({ randomize_delivery_order: false }),
      expect.any(AbortSignal),
    );
  });

  it("lets a draft select manual result release and sends it in the create payload", async () => {
    const user = userEvent.setup();
    render(<AssessmentMetadataForm mode="create" onSaved={vi.fn()} />);
    await user.click(await screen.findByRole("radio", { name: /release results after closing/i }));
    await user.selectOptions(screen.getByLabelText("Subject by grade"), "17");
    await user.type(screen.getByLabelText("Title"), "Manual quiz");
    expect(screen.getByText(/students and parents will not see results/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /create draft/i }));
    expect(mockCreateAssessment).toHaveBeenCalledWith(
      expect.objectContaining({ result_release_mode: "MANUAL" }),
      expect.any(AbortSignal),
    );
  });

  it("preloads a draft's configured manual result release", async () => {
    render(
      <AssessmentMetadataForm
        mode="edit"
        assessmentId={assessment.id}
        initialAssessment={{ ...assessment, result_release_mode: "MANUAL" }}
        onSaved={vi.fn()}
      />,
    );

    expect(
      await screen.findByRole("radio", { name: /release results after closing/i }),
    ).toBeChecked();
  });

  it("does not expose the result release selector after the draft lifecycle", async () => {
    render(
      <AssessmentMetadataForm
        mode="edit"
        assessmentId={assessment.id}
        initialAssessment={{ ...assessment, status: "PUBLISHED" }}
        onSaved={vi.fn()}
      />,
    );

    await screen.findByLabelText("Subject by grade");
    expect(screen.queryByRole("group", { name: "Result release" })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("radio", { name: /release results after closing/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("checkbox", {
        name: "Randomize question and choice order",
      }),
    ).not.toBeInTheDocument();
  });

  it("omits unchanged offering and derived fields", async () => {
    render(
      <AssessmentMetadataForm
        mode="edit"
        assessmentId={assessment.id}
        initialAssessment={assessment}
        onSaved={vi.fn()}
      />,
    );

    await screen.findByLabelText("Subject by grade");
    expect(
      screen.getByRole("checkbox", {
        name: "Randomize question and choice order",
      }),
    ).not.toBeChecked();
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
    expect(mockUpdateAssessment.mock.calls[0][1]).toEqual(
      expect.objectContaining({ randomize_delivery_order: false }),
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

    const selector = await screen.findByLabelText("Subject by grade");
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

  it("shows a subject by grade field error beside the selector", async () => {
    mockUpdateAssessment.mockResolvedValue({
      ok: false,
      status: 400,
      fieldErrors: {
        curriculum_subject: "Subject by grade cannot be changed after questions have been added.",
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

    await screen.findByLabelText("Subject by grade");
    await userEvent.setup().click(screen.getByRole("button", { name: /save details/i }));

    expect(
      await screen.findByText(/subject by grade cannot be changed/i),
    ).toBeInTheDocument();
  });

  it("retains inputs and focuses the summary for rejected settings and text fields", async () => {
    const onSaved = vi.fn();
    mockUpdateAssessment.mockResolvedValue({
      ok: false, status: 400, nonFieldError: "Review the draft settings.",
      fieldErrors: {
        description: "Revise the description.",
        instructions: "Add specific instructions.",
        result_release_mode: "Check the release policy.",
        randomize_delivery_order: "Check the delivery setting.",
      },
    });
    render(<AssessmentMetadataForm mode="edit" assessmentId={1} initialAssessment={assessment} onSaved={onSaved} />);
    const description = screen.getByLabelText("Description");
    fireEvent.change(description, { target: { value: "  Entered description  " } });
    fireEvent.change(screen.getByLabelText("Duration in minutes"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    const summary = await screen.findByText("Review the draft settings.");
    await waitFor(() => expect(summary.parentElement).toHaveFocus());
    expect(description).toHaveValue("  Entered description  ");
    expect(description).toHaveAccessibleDescription("Revise the description.");
    expect(screen.getByLabelText("Instructions")).toHaveAccessibleDescription("Add specific instructions.");
    expect(screen.getByRole("group", { name: "Result release" })).toHaveAccessibleDescription("Check the release policy.");
    expect(screen.getByRole("checkbox", { name: "Randomize question and choice order" }))
      .toHaveAccessibleDescription(/Check the delivery setting/);
    expect(mockUpdateAssessment.mock.calls[0][1]).toEqual({
      title: "Assessment", description: "Entered description", instructions: "Instructions",
      duration_minutes: null, result_release_mode: "IMMEDIATE", randomize_delivery_order: false,
    });
    expect(onSaved).not.toHaveBeenCalled();
  });

  it.each(["network", "proxy", "wrong ID", "wrong owner", "wrong lifecycle"])(
    "retains unsaved input for an unconfirmed %s outcome",
    async (outcome) => {
      const onSaved = vi.fn();
      if (outcome === "network") mockUpdateAssessment.mockRejectedValue(new TypeError("Connection lost"));
      else if (outcome === "proxy") mockUpdateAssessment.mockResolvedValue({
        ok: false, status: 502, fieldErrors: {}, nonFieldError: null,
      });
      else mockUpdateAssessment.mockResolvedValue({
        ok: true, status: 200,
        data: {
          ...assessment,
          id: outcome === "wrong ID" ? 2 : 1,
          created_by: outcome === "wrong owner" ? 3 : 2,
          status: outcome === "wrong lifecycle" ? "PUBLISHED" : "DRAFT",
        },
      });
      render(<AssessmentMetadataForm mode="edit" assessmentId={1} initialAssessment={assessment} onSaved={onSaved} />);
      const title = screen.getByLabelText("Title");
      fireEvent.change(title, { target: { value: "Entered title" } });
      fireEvent.submit(title.closest("form")!);
      expect(await screen.findByRole("alert")).toHaveTextContent("We could not confirm the save.");
      expect(title).toHaveValue("Entered title");
      expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
      expect(onSaved).not.toHaveBeenCalled();
      expect(mockUpdateAssessment).toHaveBeenCalledTimes(1);
    },
  );

  it.each(["0", "601", "3.5"])("validates duration %s without dispatching", async (value) => {
    render(<AssessmentMetadataForm mode="edit" assessmentId={1} initialAssessment={assessment} onSaved={vi.fn()} />);
    const duration = screen.getByLabelText("Duration in minutes");
    fireEvent.change(duration, { target: { value } });
    fireEvent.submit(duration.closest("form")!);
    expect(duration).toHaveAccessibleDescription(/Enter a whole number from 1 through 600/);
    expect(mockUpdateAssessment).not.toHaveBeenCalled();
  });
});
