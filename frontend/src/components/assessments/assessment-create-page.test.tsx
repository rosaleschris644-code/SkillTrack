import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const push = vi.fn();
const mockLoadOfferings = vi.fn();
const mockCreateAssessment = vi.fn();
const mockUseAuth = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: push }) }));
vi.mock("@/components/auth/use-auth", () => ({ useAuth: () => mockUseAuth() }));
vi.mock("@/lib/academics/client", () => ({
  loadCurriculumSubjectOfferingList: (...args: unknown[]) =>
    mockLoadOfferings(...args),
  describeCurriculumListError: (status: number) =>
    status === 503
      ? "SkillTrack is temporarily unavailable. Please try again."
      : "We could not load this curriculum data. Please try again.",
}));
vi.mock("@/lib/assessments/client", () => ({
  createAssessment: (...args: unknown[]) => mockCreateAssessment(...args),
  updateAssessment: vi.fn(),
}));

import { AssessmentCreatePage } from "@/components/assessments/assessment-create-page";

const OFFERING_A = {
  id: 17,
  framework: { id: 1, code: "QA-FW", name: "QA Framework" },
  subject: { id: 2, name: "English" },
  grade_level: { id: 3, name: "Grade 7", position: 7 },
  course_type: "CORE",
  track: null,
  cluster: "",
  is_active: true,
};
const OFFERING_B = {
  ...OFFERING_A,
  id: 18,
  framework: { ...OFFERING_A.framework, code: "QA-FW-B" },
  subject: { ...OFFERING_A.subject, name: "Science" },
  grade_level: { ...OFFERING_A.grade_level, name: "Grade 8" },
};

function createdAssessment() {
  return {
    id: 91,
    created_by: 4,
    title: "New assessment",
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
}

beforeEach(() => {
  mockLoadOfferings.mockReset();
  mockCreateAssessment.mockReset();
  mockUseAuth.mockReset();
  mockUseAuth.mockReturnValue({ status: "authenticated", user: { id: 4, role: "TEACHER" } });
  push.mockReset();
});

describe("AssessmentCreatePage subject by grade flow", () => {
  it("returns to the assessment area without draft-only wording", async () => {
    mockLoadOfferings.mockResolvedValue({ ok: true, status: 200, data: [OFFERING_A] });

    render(<AssessmentCreatePage />);

    expect(
      screen.getByRole("link", { name: "Back to assessments" }),
    ).toHaveAttribute("href", "/workspace/assessments");
    expect(
      screen.queryByRole("link", { name: "Back to assessment drafts" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Assessment details" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Draft metadata")).not.toBeInTheDocument();
  });

  it("loads active offerings with an AbortSignal and disables controls while loading", async () => {
    mockLoadOfferings.mockReturnValue(new Promise(() => {}));
    render(<AssessmentCreatePage />);
    expect(mockLoadOfferings).toHaveBeenCalledWith(expect.any(AbortSignal));
    expect(screen.getByLabelText("Subject by grade")).toBeDisabled();
    expect(screen.getByRole("button", { name: /create draft/i })).toBeDisabled();
    expect(mockCreateAssessment).not.toHaveBeenCalled();
  });

  it("renders configured options and derives Subject and Grade Level", async () => {
    mockLoadOfferings.mockResolvedValue({ ok: true, status: 200, data: [OFFERING_A, OFFERING_B] });
    const user = userEvent.setup();
    render(<AssessmentCreatePage />);
    const selector = await screen.findByLabelText("Subject by grade");
    expect(within(selector).getByRole("option", { name: /QA-FW.*Grade 7.*English/ })).toBeInTheDocument();
    expect(screen.queryByLabelText("Subject")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Grade level")).toBeDisabled();
    await user.selectOptions(selector, "17");
    expect(screen.getByText(/English — Grade 7/)).toBeInTheDocument();
    await user.selectOptions(selector, "18");
    expect(screen.getByText(/Science — Grade 8/)).toBeInTheDocument();
  });

  it("requires an offering before submission", async () => {
    mockLoadOfferings.mockResolvedValue({ ok: true, status: 200, data: [OFFERING_A] });
    const user = userEvent.setup();
    render(<AssessmentCreatePage />);
    await screen.findByLabelText("Subject by grade");
    await user.type(screen.getByLabelText("Title"), "New assessment");
    await user.click(screen.getByRole("button", { name: /create draft/i }));
    expect(await screen.findByText("Select a subject by grade.")).toBeInTheDocument();
    expect(mockCreateAssessment).not.toHaveBeenCalled();
  });

  it("submits a numeric offering id without duplicated Subject or Grade fields", async () => {
    mockLoadOfferings.mockResolvedValue({ ok: true, status: 200, data: [OFFERING_A] });
    mockCreateAssessment.mockResolvedValue({ ok: true, status: 201, data: createdAssessment() });
    const user = userEvent.setup();
    render(<AssessmentCreatePage />);
    await user.type(screen.getByLabelText("Title"), "New assessment");
    await user.selectOptions(await screen.findByLabelText("Subject by grade"), "17");
    await user.type(screen.getByLabelText("Description"), "Description");
    await user.type(screen.getByLabelText("Instructions"), "Instructions");
    await user.type(screen.getByLabelText("Duration in minutes"), "30");
    await user.click(screen.getByRole("button", { name: /create draft/i }));
    await waitFor(() => expect(mockCreateAssessment).toHaveBeenCalledTimes(1));
    expect(mockCreateAssessment.mock.calls[0][0]).toEqual({
      title: "New assessment",
      description: "Description",
      instructions: "Instructions",
      duration_minutes: 30,
      curriculum_subject: 17,
      result_release_mode: "IMMEDIATE",
      randomize_delivery_order: false,
    });
    expect(push).toHaveBeenCalledWith("/workspace/assessments/91/edit?created=1");
  });

  it("shows empty and failed offering states, and retries successfully", async () => {
    mockLoadOfferings.mockResolvedValueOnce({ ok: true, status: 200, data: [] });
    const user = userEvent.setup();
    render(<AssessmentCreatePage />);
    expect(await screen.findByText(/administrator must configure/i)).toBeInTheDocument();
    expect(screen.getByLabelText("Subject by grade")).toBeDisabled();

    mockLoadOfferings.mockResolvedValueOnce({ ok: false, status: 503 });
    mockLoadOfferings.mockResolvedValueOnce({ ok: true, status: 200, data: [OFFERING_A] });
    // A separate render exercises the failure/retry state without mutating the first flow.
    render(<AssessmentCreatePage />);
    expect(await screen.findByText(/temporarily unavailable|load this curriculum/i)).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Retry" })[0]);
    expect(await screen.findByRole("option", { name: /QA-FW.*English/ })).toBeInTheDocument();
  });

  it("displays structured backend field errors beside the relevant fields", async () => {
    mockLoadOfferings.mockResolvedValue({ ok: true, status: 200, data: [OFFERING_A] });
    mockCreateAssessment.mockResolvedValue({
      ok: false,
      status: 400,
      fieldErrors: {
        curriculum_subject: "Select an active subject by grade.",
        subject: "Subject must match the selected subject by grade.",
        grade_level: "Grade level must match the selected subject by grade.",
      },
      nonFieldError: null,
    });
    const user = userEvent.setup();
    render(<AssessmentCreatePage />);
    await user.type(screen.getByLabelText("Title"), "New assessment");
    await user.selectOptions(await screen.findByLabelText("Subject by grade"), "17");
    await user.click(screen.getByRole("button", { name: /create draft/i }));
    expect(await screen.findByText("Select an active subject by grade.")).toBeInTheDocument();
    expect(screen.getAllByText("Subject must match the selected subject by grade.").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Grade level must match the selected subject by grade.").length).toBeGreaterThan(0);
  });

  it("prevents duplicate submissions while create is pending", async () => {
    mockLoadOfferings.mockResolvedValue({ ok: true, status: 200, data: [OFFERING_A] });
    mockCreateAssessment.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    render(<AssessmentCreatePage />);
    await user.type(screen.getByLabelText("Title"), "New assessment");
    await user.selectOptions(await screen.findByLabelText("Subject by grade"), "17");
    const submit = screen.getByRole("button", { name: /create draft/i });
    const form = submit.closest("form")!;
    await user.click(submit);
    await user.click(submit);
    fireEvent.submit(form);
    expect(mockCreateAssessment).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("Subject by grade")).toBeDisabled();
  });

  async function completeDetails() {
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Title"), "New assessment");
    await user.selectOptions(await screen.findByLabelText("Subject by grade"), "17");
    return user;
  }

  it("associates server errors with the actual controls and keeps entered details", async () => {
    mockLoadOfferings.mockResolvedValue({ ok: true, status: 200, data: [OFFERING_A] });
    mockCreateAssessment.mockResolvedValue({
      ok: false, status: 400,
      fieldErrors: { instructions: "Revise those instructions.", grade_level: "Grade mismatch." },
      nonFieldError: null,
    });
    render(<AssessmentCreatePage />);
    const user = await completeDetails();
    await user.type(screen.getByLabelText("Instructions"), "My draft instructions");
    await user.click(screen.getByRole("button", { name: "Create draft" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Please correct the highlighted fields.");
    expect(screen.getByLabelText("Instructions")).toHaveAccessibleDescription("Revise those instructions.");
    expect(screen.getByLabelText("Subject by grade")).toHaveAccessibleDescription("Grade mismatch.");
    expect(screen.getByLabelText("Instructions")).toHaveValue("My draft instructions");
    expect(screen.getByLabelText("Title")).toHaveValue("New assessment");
    expect(push).not.toHaveBeenCalled();
  });

  it("reports an interrupted mutation as uncertain and never retries automatically", async () => {
    mockLoadOfferings.mockResolvedValue({ ok: true, status: 200, data: [OFFERING_A] });
    mockCreateAssessment.mockRejectedValueOnce(new Error("Connection lost"));
    render(<AssessmentCreatePage />);
    const user = await completeDetails();
    await user.click(screen.getByRole("button", { name: "Create draft" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not confirm whether the draft was created/i);
    expect(screen.getByLabelText("Title")).toHaveValue("New assessment");
    expect(mockCreateAssessment).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
  });

  it("does not allow a second submit while navigation follows a confirmed creation", async () => {
    mockLoadOfferings.mockResolvedValue({ ok: true, status: 200, data: [OFFERING_A] });
    mockCreateAssessment.mockResolvedValue({ ok: true, status: 201, data: createdAssessment() });
    render(<AssessmentCreatePage />);
    const user = await completeDetails();
    const submit = screen.getByRole("button", { name: "Create draft" });
    const form = submit.closest("form")!;
    await user.click(submit);
    await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
    fireEvent.submit(form);
    expect(mockCreateAssessment).toHaveBeenCalledTimes(1);
  });

  it("clears the old teacher’s form and ignores an old successful response after account change", async () => {
    mockLoadOfferings
      .mockResolvedValueOnce({ ok: true, status: 200, data: [OFFERING_A] })
      .mockResolvedValueOnce({ ok: true, status: 200, data: [OFFERING_B] });
    let finishRequest: (result: unknown) => void = () => undefined;
    mockCreateAssessment.mockReturnValueOnce(new Promise((resolve) => { finishRequest = resolve; }));
    const view = render(<AssessmentCreatePage />);
    const user = await completeDetails();
    await user.click(screen.getByRole("button", { name: "Create draft" }));
    mockUseAuth.mockReturnValue({ status: "authenticated", user: { id: 5, role: "TEACHER" } });
    view.rerender(<AssessmentCreatePage />);
    expect(screen.getByLabelText("Title")).toHaveValue("");
    expect(await screen.findByRole("option", { name: /QA-FW-B/ })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Grade 7/ })).not.toBeInTheDocument();
    expect(mockCreateAssessment.mock.calls[0][1].aborted).toBe(true);
    await act(async () => finishRequest({ ok: true, status: 201, data: createdAssessment() }));
    expect(push).not.toHaveBeenCalled();
  });

  it.each([{ created_by: 5 }, { status: "PUBLISHED" }])("rejects an unexpected creation response %o", async (change) => {
    mockLoadOfferings.mockResolvedValue({ ok: true, status: 200, data: [OFFERING_A] });
    mockCreateAssessment.mockResolvedValue({
      ok: true, status: 201, data: { ...createdAssessment(), ...change },
    });
    render(<AssessmentCreatePage />);
    const user = await completeDetails();
    await user.click(screen.getByRole("button", { name: "Create draft" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not confirm whether the draft was created/i);
    expect(push).not.toHaveBeenCalled();
  });
});
