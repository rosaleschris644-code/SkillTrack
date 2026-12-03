import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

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
});
