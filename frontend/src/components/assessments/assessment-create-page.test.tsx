import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const push = vi.fn();
const mockLoadOfferings = vi.fn();
const mockCreateAssessment = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: push }) }));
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
  push.mockReset();
});

describe("AssessmentCreatePage curriculum offering flow", () => {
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
    expect(screen.getByLabelText("Curriculum offering")).toBeDisabled();
    expect(screen.getByRole("button", { name: /create draft/i })).toBeDisabled();
    expect(mockCreateAssessment).not.toHaveBeenCalled();
  });

  it("renders configured options and derives Subject and Grade Level", async () => {
    mockLoadOfferings.mockResolvedValue({ ok: true, status: 200, data: [OFFERING_A, OFFERING_B] });
    const user = userEvent.setup();
    render(<AssessmentCreatePage />);
    const selector = await screen.findByLabelText("Curriculum offering");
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
    await screen.findByLabelText("Curriculum offering");
    await user.type(screen.getByLabelText("Title"), "New assessment");
    await user.click(screen.getByRole("button", { name: /create draft/i }));
    expect(await screen.findByText("Select a curriculum offering.")).toBeInTheDocument();
    expect(mockCreateAssessment).not.toHaveBeenCalled();
  });

  it("submits a numeric offering id without duplicated Subject or Grade fields", async () => {
    mockLoadOfferings.mockResolvedValue({ ok: true, status: 200, data: [OFFERING_A] });
    mockCreateAssessment.mockResolvedValue({ ok: true, status: 201, data: createdAssessment() });
    const user = userEvent.setup();
    render(<AssessmentCreatePage />);
    await user.type(screen.getByLabelText("Title"), "New assessment");
    await user.selectOptions(await screen.findByLabelText("Curriculum offering"), "17");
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
    expect(screen.getByLabelText("Curriculum offering")).toBeDisabled();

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
        curriculum_subject: "Select an active curriculum offering.",
        subject: "Subject must match the selected curriculum offering.",
        grade_level: "Grade level must match the selected curriculum offering.",
      },
      nonFieldError: null,
    });
    const user = userEvent.setup();
    render(<AssessmentCreatePage />);
    await user.type(screen.getByLabelText("Title"), "New assessment");
    await user.selectOptions(await screen.findByLabelText("Curriculum offering"), "17");
    await user.click(screen.getByRole("button", { name: /create draft/i }));
    expect(await screen.findByText("Select an active curriculum offering.")).toBeInTheDocument();
    expect(screen.getAllByText("Subject must match the selected curriculum offering.").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Grade level must match the selected curriculum offering.").length).toBeGreaterThan(0);
  });

  it("prevents duplicate submissions while create is pending", async () => {
    mockLoadOfferings.mockResolvedValue({ ok: true, status: 200, data: [OFFERING_A] });
    mockCreateAssessment.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    render(<AssessmentCreatePage />);
    await user.type(screen.getByLabelText("Title"), "New assessment");
    await user.selectOptions(await screen.findByLabelText("Curriculum offering"), "17");
    const submit = screen.getByRole("button", { name: /create draft/i });
    await user.click(submit);
    await user.click(submit);
    expect(mockCreateAssessment).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("Curriculum offering")).toBeDisabled();
  });
});
