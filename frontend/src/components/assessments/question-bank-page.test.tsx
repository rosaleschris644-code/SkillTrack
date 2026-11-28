import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  get: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  offerings: vi.fn(),
  skills: vi.fn(),
}));

vi.mock("@/lib/assessments/question-bank-client", () => ({
  listQuestionBankItems: mocks.list,
  getQuestionBankItem: mocks.get,
  createQuestionBankItem: mocks.create,
  updateQuestionBankItem: mocks.update,
  deleteQuestionBankItem: mocks.remove,
}));

vi.mock("@/lib/academics/client", () => ({
  loadCurriculumSubjectOfferingList: mocks.offerings,
  loadSkillList: mocks.skills,
}));

import { QuestionBankPage } from "@/components/assessments/question-bank-page";

const offering = {
  id: 11,
  framework: { id: 1, code: "K12", name: "K–12" },
  subject: { id: 3, name: "Science" },
  grade_level: { id: 4, name: "Grade 7", position: 7 },
  course_type: null,
  track: null,
  cluster: "",
  is_active: true,
};
const alternateOffering = {
  ...offering,
  id: 22,
  subject: { id: 5, name: "Mathematics" },
  grade_level: { id: 6, name: "Grade 8", position: 8 },
};
const skill = { id: 8, name: "Explain evidence" };
const alternateSkill = { id: 9, name: "Collect observations" };
const listItem = {
  id: 21,
  curriculum_subject: offering,
  question_type: "MCQ" as const,
  difficulty: "medium" as const,
  prompt: "Which observation best supports the claim?",
  points: 2,
  skills: [skill],
  created_at: "2026-10-05T09:00:00+08:00",
  updated_at: "2026-10-05T10:00:00+08:00",
};
const detail = {
  ...listItem,
  explanation: "Evidence must support the claim.",
  choices: [
    { position: 1, text: "Observation A", is_correct: true },
    { position: 2, text: "Observation B", is_correct: false },
  ],
  creation_request_id: "123e4567-e89b-12d3-a456-426614174000",
};
const alternateDetail = {
  ...detail,
  id: 22,
  prompt: "Which pattern supports this conclusion?",
};

function page(items = [listItem], pageNumber = 1, total = items.length) {
  return { ok: true as const, status: 200, data: { items, page: pageNumber, page_size: 10, total } };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.list.mockResolvedValue(page());
  mocks.offerings.mockResolvedValue({ ok: true, status: 200, data: [offering] });
  mocks.skills.mockResolvedValue({ ok: true, status: 200, data: [skill] });
  mocks.get.mockResolvedValue({ ok: true, status: 200, data: detail });
  mocks.create.mockResolvedValue({ ok: true, status: 201, data: detail });
  mocks.update.mockResolvedValue({ ok: true, status: 200, data: detail });
  mocks.remove.mockResolvedValue({ ok: true, status: 204, data: null });
});

async function completeNewQuestion(user: ReturnType<typeof userEvent.setup>, prompt: string) {
  await user.selectOptions(screen.getByLabelText("Curriculum subject"), "11");
  await user.type(screen.getByLabelText("Question prompt"), prompt);
  await user.type(screen.getByLabelText("Choice 1"), "Correct");
  await user.type(screen.getByLabelText("Choice 2"), "Incorrect");
  await user.click(await screen.findByRole("button", { name: "Explain evidence" }));
}

describe("QuestionBankPage list and filters", () => {
  it("shows initial loading and then a semantic populated list with long wrapping content", async () => {
    let resolveList!: (value: ReturnType<typeof page>) => void;
    mocks.list.mockReturnValueOnce(new Promise((resolve) => { resolveList = resolve; }));
    const { container } = render(<QuestionBankPage />);

    expect(screen.getByRole("status")).toHaveTextContent("Loading questions");
    resolveList(page());

    expect(await screen.findByRole("heading", { name: listItem.prompt })).toBeInTheDocument();
    expect(container.querySelector("ul li article")).toBeInTheDocument();
    expect(screen.getByText("Grade 7 · Science")).toBeInTheDocument();
    expect(screen.getAllByText("Explain evidence").length).toBeGreaterThan(0);
  });

  it("distinguishes an empty bank from no filtered results", async () => {
    mocks.list.mockResolvedValue(page([]));
    const user = userEvent.setup();
    render(<QuestionBankPage />);
    expect(await screen.findByText("Your Question Bank is empty.")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Search questions"), "atoms");
    await user.click(screen.getByRole("button", { name: "Search" }));
    expect(await screen.findByText("No questions match these filters.")).toBeInTheDocument();
  });

  it("shows a safe list error and retries", async () => {
    mocks.list.mockResolvedValueOnce({ ok: false, status: 503, error: null }).mockResolvedValueOnce(page());
    const user = userEvent.setup();
    render(<QuestionBankPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("temporarily unavailable");
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: listItem.prompt })).toBeInTheDocument();
  });

  it("forwards combined search and every required filter and resets pagination", async () => {
    const user = userEvent.setup();
    mocks.list.mockResolvedValue(page([listItem], 1, 25));
    render(<QuestionBankPage />);
    await screen.findByRole("heading", { name: listItem.prompt });
    await user.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(mocks.list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }), expect.any(AbortSignal)));

    await user.type(screen.getByLabelText("Search questions"), "claim");
    await user.click(screen.getByRole("button", { name: "Search" }));
    await user.selectOptions(screen.getByLabelText("Grade"), "4");
    await user.selectOptions(screen.getByLabelText("Subject"), "3");
    await user.selectOptions(screen.getByLabelText("Skill"), "8");
    await user.selectOptions(screen.getByLabelText("Type"), "MCQ");
    await user.selectOptions(screen.getByLabelText("Difficulty"), "unspecified");

    await waitFor(() => expect(mocks.list).toHaveBeenLastCalledWith({
      q: "claim",
      grade_level_id: 4,
      subject_id: 3,
      skill_id: 8,
      question_type: "MCQ",
      difficulty: "unspecified",
      page: 1,
      page_size: 10,
    }, expect.any(AbortSignal)));
  });

  it("preserves filters while moving through bounded pagination", async () => {
    mocks.list.mockResolvedValue(page([listItem], 1, 25));
    const user = userEvent.setup();
    render(<QuestionBankPage />);
    await screen.findByRole("heading", { name: listItem.prompt });
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    await user.selectOptions(screen.getByLabelText("Difficulty"), "hard");
    await user.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(mocks.list).toHaveBeenLastCalledWith(expect.objectContaining({ difficulty: "hard", page: 2 }), expect.any(AbortSignal)));
  });

  it("refetches unchanged empty and nonempty searches without leaving loading state", async () => {
    const user = userEvent.setup();
    render(<QuestionBankPage />);
    await screen.findByRole("heading", { name: listItem.prompt });
    await user.click(screen.getByRole("button", { name: "Search" }));
    await waitFor(() => expect(mocks.list).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("heading", { name: listItem.prompt })).toBeInTheDocument();

    await user.type(screen.getByLabelText("Search questions"), "claim");
    await user.click(screen.getByRole("button", { name: "Search" }));
    await waitFor(() => expect(mocks.list).toHaveBeenCalledTimes(3));
    await user.click(screen.getByRole("button", { name: "Search" }));
    await waitFor(() => expect(mocks.list).toHaveBeenCalledTimes(4));
    expect(screen.getByRole("heading", { name: listItem.prompt })).toBeInTheDocument();
  });
});

describe("QuestionBankPage mutations", () => {
  it("renders a named editor with fields in the shared body and actions in a separate footer", async () => {
    const user = userEvent.setup();
    render(<QuestionBankPage />);
    await screen.findByRole("heading", { name: listItem.prompt });
    await user.click(screen.getByRole("button", { name: "New question" }));

    const dialog = screen.getByRole("dialog", { name: "New question" });
    const content = within(dialog);
    const form = dialog.querySelector(":scope > form");
    const header = dialog.querySelector(':scope > [data-slot="dialog-header"]');
    const body = form?.querySelector(':scope > [data-slot="dialog-body"]');
    const footer = form?.querySelector(':scope > [data-slot="dialog-footer"]');

    expect(header).toContainElement(content.getByRole("heading", { name: "New question" }));
    expect(body).toContainElement(content.getByRole("combobox", { name: "Curriculum subject" }));
    expect(body).toContainElement(content.getByRole("textbox", { name: "Question prompt" }));
    expect(body).toContainElement(content.getByRole("group", { name: "Answer choices" }));

    const cancel = content.getByRole("button", { name: "Cancel" });
    const submit = content.getByRole("button", { name: "Create question" });
    expect(footer).toContainElement(cancel);
    expect(footer).toContainElement(submit);
    expect(cancel).toHaveAttribute("type", "button");
    expect(submit).toHaveAttribute("type", "submit");
    expect(submit).toHaveProperty("form", form);

    await user.click(cancel);
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("validates the create aggregate and submits a hidden stable UUID with contiguous choices", async () => {
    const user = userEvent.setup();
    render(<QuestionBankPage />);
    await screen.findByRole("heading", { name: listItem.prompt });
    await user.click(screen.getByRole("button", { name: "New question" }));
    expect(screen.queryByLabelText(/creation request/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Create question" }));
    const summary = screen.getByRole("alert");
    expect(summary).toHaveTextContent("correct the highlighted fields");
    await waitFor(() => expect(summary).toHaveFocus());
    const subject = screen.getByRole("combobox", { name: "Curriculum subject" });
    const prompt = screen.getByRole("textbox", { name: "Question prompt" });
    const choices = screen.getByRole("group", { name: "Answer choices" });
    const skills = screen.getByRole("group", { name: "Skills" });
    const hint = "Select the one correct answer.";
    const cases = [
      [subject, "Choose a curriculum subject."],
      [prompt, "Enter a question prompt."],
      [choices, "Enter text for every answer choice."],
      [skills, "Choose at least one skill."],
    ] as const;
    const errorIds = cases.map(([control, message]) => {
      const error = screen.getByText(message);
      expect(error).toHaveClass("text-destructive");
      expect(error.id).not.toBe("");
      expect(control).toHaveAttribute("aria-invalid", "true");
      expect(control.getAttribute("aria-describedby")?.split(/\s+/)).toContain(error.id);
      expect(control).toHaveAccessibleDescription(control === choices ? `${hint} ${message}` : message);
      return error.id;
    });
    expect(new Set(errorIds).size).toBe(errorIds.length);
    expect(mocks.create).not.toHaveBeenCalled();

    await completeNewQuestion(user, "A reusable prompt");
    for (const [control, message] of cases) {
      expect(control).not.toHaveAttribute("aria-invalid", "true");
      expect(screen.queryByText(message)).not.toBeInTheDocument();
      if (control === choices) {
        expect(control).toHaveAccessibleDescription(hint);
        expect(control).toHaveAttribute("aria-describedby", screen.getByText(hint).id);
      } else {
        expect(control).not.toHaveAttribute("aria-describedby");
      }
    }
    await user.click(screen.getByRole("button", { name: "Create question" }));

    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    const payload = mocks.create.mock.calls[0][0];
    expect(payload.creation_request_id).toMatch(/^[0-9a-f-]{36}$/i);
    expect(payload.choices).toEqual([
      { position: 1, text: "Correct", is_correct: true },
      { position: 2, text: "Incorrect", is_correct: false },
    ]);
    expect(await screen.findByText("Question created.")).toBeInTheDocument();
  });

  it("keeps the same create UUID after a safe error retry", async () => {
    mocks.create.mockResolvedValueOnce({ ok: false, status: 503, error: null }).mockResolvedValueOnce({ ok: true, status: 201, data: detail });
    const user = userEvent.setup();
    render(<QuestionBankPage />);
    await screen.findByRole("heading", { name: listItem.prompt });
    await user.click(screen.getByRole("button", { name: "New question" }));
    await completeNewQuestion(user, "Retry prompt");
    await user.click(screen.getByRole("button", { name: "Create question" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("temporarily unavailable");
    await user.click(screen.getByRole("button", { name: "Create question" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(2));
    expect(mocks.create.mock.calls[1][0].creation_request_id).toBe(mocks.create.mock.calls[0][0].creation_request_id);
  });

  it("generates a new hidden UUID for a genuinely new create operation", async () => {
    const user = userEvent.setup();
    render(<QuestionBankPage />);
    await screen.findByRole("heading", { name: listItem.prompt });
    await user.click(screen.getByRole("button", { name: "New question" }));
    await completeNewQuestion(user, "First new question");
    await user.click(screen.getByRole("button", { name: "Create question" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    const firstRequestId = mocks.create.mock.calls[0][0].creation_request_id;

    await user.click(screen.getByRole("button", { name: "New question" }));
    await completeNewQuestion(user, "Second new question");
    await user.click(screen.getByRole("button", { name: "Create question" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(2));
    expect(mocks.create.mock.calls[1][0].creation_request_id).not.toBe(firstRequestId);
  });

  it("loads detail for editing and sends only the mutable full aggregate", async () => {
    const user = userEvent.setup();
    render(<QuestionBankPage />);
    await user.click(await screen.findByRole("button", { name: /Edit.*Which observation/ }));
    expect(await screen.findByDisplayValue(detail.prompt)).toBeInTheDocument();
    const points = screen.getByRole("spinbutton", { name: "Points" });
    await user.clear(points);
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    const pointsError = screen.getByText("Enter a whole number from 1 through 100.");
    expect(pointsError.id).not.toBe("");
    expect(points).toHaveAttribute("aria-invalid", "true");
    expect(points).toHaveAttribute("aria-describedby", pointsError.id);
    expect(points).toHaveAccessibleDescription(pointsError.textContent);
    expect(mocks.update).not.toHaveBeenCalled();
    await user.type(points, String(detail.points));
    expect(points).not.toHaveAttribute("aria-invalid", "true");
    expect(points).not.toHaveAttribute("aria-describedby");
    expect(pointsError).not.toBeInTheDocument();
    await user.clear(screen.getByLabelText("Question prompt"));
    await user.type(screen.getByLabelText("Question prompt"), "Updated prompt");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(1));
    expect(mocks.update.mock.calls[0][0]).toBe(21);
    expect(mocks.update.mock.calls[0][1]).toEqual(expect.objectContaining({ prompt: "Updated prompt", question_type: "MCQ" }));
    expect(mocks.update.mock.calls[0][1]).not.toHaveProperty("id");
    expect(mocks.update.mock.calls[0][1]).not.toHaveProperty("creation_request_id");
    expect(mocks.update.mock.calls[0][1]).not.toHaveProperty("updated_at");
  });

  it("shows detail load errors explicitly and supports retry", async () => {
    mocks.get.mockResolvedValueOnce({ ok: false, status: 404, error: null }).mockResolvedValueOnce({ ok: true, status: 200, data: detail });
    const user = userEvent.setup();
    render(<QuestionBankPage />);
    await user.click(await screen.findByRole("button", { name: /Edit.*Which observation/ }));
    expect(await screen.findByText("This question is no longer available.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByDisplayValue(detail.prompt)).toBeInTheDocument();
  });

  it("ignores a closed edit request when a new create operation opens", async () => {
    let resolveDetail!: (value: { ok: true; status: number; data: typeof detail }) => void;
    mocks.get.mockReturnValueOnce(new Promise((resolve) => { resolveDetail = resolve; }));
    const user = userEvent.setup();
    render(<QuestionBankPage />);
    await user.click(await screen.findByRole("button", { name: /Edit.*Which observation/ }));
    await user.click(screen.getByRole("button", { name: "Close" }));
    await user.click(screen.getByRole("button", { name: "New question" }));
    resolveDetail({ ok: true, status: 200, data: detail });

    expect(await screen.findByLabelText("Question prompt")).toHaveValue("");
    expect(screen.getByLabelText("Curriculum subject")).toHaveValue("");
    expect(screen.queryByDisplayValue(detail.prompt)).not.toBeInTheDocument();
  });

  it("keeps the newer edit detail when an older request resolves late", async () => {
    let resolveFirst!: (value: { ok: true; status: number; data: typeof detail }) => void;
    let resolveSecond!: (value: { ok: true; status: number; data: typeof alternateDetail }) => void;
    mocks.list.mockResolvedValue(page([listItem, { ...listItem, id: 22, prompt: alternateDetail.prompt }]));
    mocks.get
      .mockReturnValueOnce(new Promise((resolve) => { resolveFirst = resolve; }))
      .mockReturnValueOnce(new Promise((resolve) => { resolveSecond = resolve; }));
    const user = userEvent.setup();
    render(<QuestionBankPage />);
    await user.click(await screen.findByRole("button", { name: /Edit.*Which observation/ }));
    await user.click(screen.getByRole("button", { name: "Close" }));
    await user.click(screen.getByRole("button", { name: /Edit.*Which pattern/ }));
    resolveSecond({ ok: true, status: 200, data: alternateDetail });
    expect(await screen.findByDisplayValue(alternateDetail.prompt)).toBeInTheDocument();
    resolveFirst({ ok: true, status: 200, data: detail });
    await waitFor(() => expect(screen.getByDisplayValue(alternateDetail.prompt)).toBeInTheDocument());
    expect(screen.queryByDisplayValue(detail.prompt)).not.toBeInTheDocument();
  });

  it("guards a pending edit and preserves the form after a safe save error", async () => {
    let resolveUpdate!: (value: { ok: false; status: number; error: null }) => void;
    mocks.update.mockReturnValue(new Promise((resolve) => { resolveUpdate = resolve; }));
    const user = userEvent.setup();
    render(<QuestionBankPage />);
    await user.click(await screen.findByRole("button", { name: /Edit.*Which observation/ }));
    await screen.findByDisplayValue(detail.prompt);
    const save = screen.getByRole("button", { name: "Save changes" });
    await user.click(save);
    expect(screen.getByRole("button", { name: "Saving…" })).toBeDisabled();
    expect(mocks.update).toHaveBeenCalledTimes(1);
    resolveUpdate({ ok: false, status: 503, error: null });
    expect(await screen.findByRole("alert")).toHaveTextContent("temporarily unavailable");
    expect(screen.getByDisplayValue(detail.prompt)).toBeInTheDocument();
  });

  it("drops incompatible historical skills after an offering change", async () => {
    mocks.offerings.mockResolvedValue({ ok: true, status: 200, data: [offering, alternateOffering] });
    mocks.skills.mockImplementation((_signal: AbortSignal, filters?: { curriculumSubjectId?: number }) => Promise.resolve({
      ok: true,
      status: 200,
      data: filters?.curriculumSubjectId === 22 ? [alternateSkill] : [skill],
    }));
    const user = userEvent.setup();
    render(<QuestionBankPage />);
    await user.click(await screen.findByRole("button", { name: /Edit.*Which observation/ }));
    await screen.findByDisplayValue(detail.prompt);
    await user.selectOptions(screen.getByLabelText("Curriculum subject"), "22");
    expect(screen.queryByRole("button", { name: "Explain evidence" })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Collect observations" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(1));
    expect(mocks.update.mock.calls[0][1]).toEqual(expect.objectContaining({
      curriculum_subject_id: 22,
      skill_ids: [9],
    }));
  });

  it("requires delete confirmation, supports cancellation, and removes after success", async () => {
    const user = userEvent.setup();
    render(<QuestionBankPage />);
    await user.click(await screen.findByRole("button", { name: /Delete.*Which observation/ }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/assessment copies already created elsewhere are not affected/i)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(mocks.remove).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: /Delete.*Which observation/ }));
    await user.dblClick(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete question" }));
    await waitFor(() => expect(mocks.remove).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("Question deleted.")).toBeInTheDocument();
  });

  it("keeps a failed delete actionable with a safe error", async () => {
    mocks.remove.mockResolvedValue({ ok: false, status: 500, error: null });
    const user = userEvent.setup();
    render(<QuestionBankPage />);
    await user.click(await screen.findByRole("button", { name: /Delete.*Which observation/ }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete question" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("could not delete");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("returns to the preceding filtered page after deleting its final row", async () => {
    mocks.list.mockImplementation((filters: { page: number; difficulty?: string }) => Promise.resolve(
      page(filters.page === 2 ? [listItem] : [{ ...listItem, id: 31, prompt: "Earlier page question" }], filters.page, 11),
    ));
    const user = userEvent.setup();
    render(<QuestionBankPage />);
    await screen.findByRole("heading", { name: "Earlier page question" });
    await user.selectOptions(screen.getByLabelText("Difficulty"), "hard");
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Page 2 of 2")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Delete.*Which observation/ }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete question" }));
    await waitFor(() => expect(mocks.list).toHaveBeenLastCalledWith(expect.objectContaining({
      page: 1,
      difficulty: "hard",
    }), expect.any(AbortSignal)));
  });
});
