import { act, fireEvent, render as renderRaw, screen, waitFor, within } from "@testing-library/react";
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
import { AuthContext } from "@/components/auth/auth-provider";
import { MOCK_USERS, renderWithAuth } from "@/test/test-utils";
import type { QuestionBankCreateInput, QuestionBankMutableInput } from "@/lib/assessments/question-bank";

const render = (ui: React.ReactElement) => renderWithAuth(ui, { user: MOCK_USERS.TEACHER });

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
  mocks.create.mockImplementation(async (input: QuestionBankCreateInput) => created(input));
  mocks.update.mockImplementation(async (id: number, input: QuestionBankMutableInput) => ({
    ok: true, status: 200, data: { ...saved(input, id), updated_at: "2026-10-05T10:00:01+08:00" },
  }));
  mocks.remove.mockResolvedValue({ ok: true, status: 204, data: null });
});

function saved(input: QuestionBankMutableInput, id = detail.id) {
  return { ...detail, id, curriculum_subject: input.curriculum_subject_id === 22 ? alternateOffering : offering,
    difficulty: input.difficulty, prompt: input.prompt, explanation: input.explanation, points: input.points,
    choices: input.choices, skills: input.skill_ids.map((skillId) => skillId === 9 ? alternateSkill : skill) };
}

function created(input: QuestionBankCreateInput) {
  return { ok: true, status: 201, data: { ...saved(input), creation_request_id: input.creation_request_id } };
}

async function openDelete(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("button", { name: /Actions for Which observation/ }));
  await user.click(await screen.findByRole("menuitem", { name: /Delete.*Which observation/ }));
}

async function completeNewQuestion(user: ReturnType<typeof userEvent.setup>, prompt: string) {
  await user.selectOptions(screen.getByLabelText("Curriculum subject"), "11");
  fireEvent.change(screen.getByLabelText("Question prompt"), { target: { value: prompt } });
  fireEvent.change(screen.getByLabelText("Choice 1"), { target: { value: "Correct" } });
  fireEvent.change(screen.getByLabelText("Choice 2"), { target: { value: "Incorrect" } });
  await user.click(await screen.findByRole("checkbox", { name: "Explain evidence" }));
}

describe("QuestionBankPage list and filters", () => {
  it("shows initial loading and then a semantic populated list with long wrapping content", async () => {
    let resolveList!: (value: ReturnType<typeof page>) => void;
    mocks.list.mockReturnValueOnce(new Promise((resolve) => { resolveList = resolve; }));
    const { container } = render(<QuestionBankPage />);

    expect(screen.getByRole("status")).toHaveTextContent("Loading questions");
    resolveList(page());

    expect(await screen.findByRole("heading", { name: listItem.prompt })).toBeInTheDocument();
    expect(container.querySelector("table tbody tr")).toBeInTheDocument();
    expect(screen.getByText("Grade 7 · Science")).toBeInTheDocument();
    expect(screen.getAllByText("Explain evidence").length).toBeGreaterThan(0);
  });

  it("distinguishes an empty bank from no filtered results", async () => {
    mocks.list.mockResolvedValue(page([]));
    const user = userEvent.setup();
    render(<QuestionBankPage />);
    expect(await screen.findByText("Your Question Bank is empty.")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Search questions or explanations"), "atoms");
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
    mocks.list.mockImplementation(async (filters: { page: number }) => page([listItem], filters.page, 25));
    render(<QuestionBankPage />);
    await screen.findByRole("heading", { name: listItem.prompt });
    await user.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(mocks.list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }), expect.any(AbortSignal)));

    await user.type(screen.getByLabelText("Search questions or explanations"), "claim");
    await user.click(screen.getByRole("button", { name: "Search" }));
    await user.selectOptions(screen.getByLabelText("Grade"), "4");
    await user.selectOptions(screen.getByLabelText("Subject"), "3");
    await user.selectOptions(screen.getByLabelText("Skill"), "8");
    await user.click(screen.getByText("More filters"));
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
    mocks.list.mockImplementation(async (filters: { page: number }) => page([listItem], filters.page, 25));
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

    await user.type(screen.getByLabelText("Search questions or explanations"), "claim");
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
    const cases = [
      [subject, "Choose an active curriculum subject."],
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
      expect(control).toHaveAccessibleDescription(message);
      return error.id;
    });
    expect(new Set(errorIds).size).toBe(errorIds.length);
    expect(mocks.create).not.toHaveBeenCalled();

    await completeNewQuestion(user, "A reusable prompt");
    for (const [control, message] of cases) {
      expect(control).not.toHaveAttribute("aria-invalid", "true");
      expect(screen.queryByText(message)).not.toBeInTheDocument();
      expect(control).not.toHaveAttribute("aria-describedby");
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
    mocks.create.mockResolvedValueOnce({ ok: false, status: 503, error: null });
    const user = userEvent.setup();
    render(<QuestionBankPage />);
    await screen.findByRole("heading", { name: listItem.prompt });
    await user.click(screen.getByRole("button", { name: "New question" }));
    await completeNewQuestion(user, "Retry prompt");
    await user.click(screen.getByRole("button", { name: "Create question" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("creation could not be confirmed");
    expect(screen.getByLabelText("Question prompt")).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Retry exact creation" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(2));
    expect(mocks.create.mock.calls[1][0]).toEqual(mocks.create.mock.calls[0][0]);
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
    expect(await screen.findByRole("alert")).toHaveTextContent("update could not be confirmed");
    expect(screen.getByDisplayValue(detail.prompt)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Check saved question" })).toBeEnabled();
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
    expect(screen.queryByRole("checkbox", { name: "Explain evidence" })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("checkbox", { name: "Collect observations" }));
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
    await openDelete(user);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/existing assessment copies are not affected/i)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(mocks.remove).not.toHaveBeenCalled();

    await openDelete(user);
    await user.dblClick(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete question" }));
    await waitFor(() => expect(mocks.remove).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("Question deleted.")).toBeInTheDocument();
  });

  it("keeps a failed delete actionable with a safe error", async () => {
    mocks.remove.mockResolvedValue({ ok: false, status: 500, error: null });
    const user = userEvent.setup();
    render(<QuestionBankPage />);
    await openDelete(user);
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete question" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("deletion could not be confirmed");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("returns to the preceding filtered page after deleting its final row", async () => {
    let deleted = false;
    mocks.remove.mockImplementation(async () => { deleted = true; return { ok: true, status: 204, data: null }; });
    mocks.list.mockImplementation(async (filters: { page: number; difficulty?: string }) =>
      page(filters.page === 2 ? (deleted ? [] : [listItem]) : [{ ...listItem, id: 31, prompt: "Earlier page question" }], filters.page, deleted ? 10 : 11));
    const user = userEvent.setup();
    render(<QuestionBankPage />);
    await screen.findByRole("heading", { name: "Earlier page question" });
    await user.selectOptions(screen.getByLabelText("Difficulty"), "hard");
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Page 2 of 2")).toBeInTheDocument();
    await openDelete(user);
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete question" }));
    await waitFor(() => expect(mocks.list).toHaveBeenLastCalledWith(expect.objectContaining({
      page: 1,
      difficulty: "hard",
    }), expect.any(AbortSignal)));
  });
});

describe("standalone preview and authority", () => {
  it("loads only the chosen detail, shows saved choices, and rereads before editing", async () => {
    const user = userEvent.setup();
    render(<QuestionBankPage />);
    const trigger = await screen.findByRole("button", { name: detail.prompt });
    expect(mocks.get).not.toHaveBeenCalled();
    mocks.get.mockResolvedValueOnce({ ok: true, status: 200, data: { ...detail, choices: [...detail.choices].reverse() } });
    await user.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "Question preview" });
    expect(await within(dialog).findByText(detail.explanation)).toBeVisible();
    const entries = within(dialog).getAllByRole("listitem");
    expect(entries[0]).toHaveTextContent("Observation A");
    expect(entries[0]).toHaveTextContent("Correct answer");
    expect(entries[1]).toHaveTextContent("Observation B");
    await user.click(within(dialog).getByRole("button", { name: "Edit question" }));
    expect(await screen.findByDisplayValue(detail.prompt)).toBeVisible();
    expect(mocks.get.mock.calls.map(([id]) => id)).toEqual([detail.id, detail.id]);
  });

  it("rejects another item's answer key and closes a held exact read", async () => {
    const user = userEvent.setup();
    let complete!: (value: unknown) => void;
    mocks.get.mockResolvedValueOnce({ ok: true, status: 200, data: alternateDetail })
      .mockReturnValueOnce(new Promise((resolve) => { complete = resolve; }));
    render(<QuestionBankPage />);
    const trigger = await screen.findByRole("button", { name: detail.prompt });
    await user.click(trigger);
    expect(await screen.findByRole("alert")).toHaveTextContent("could not be verified");
    expect(screen.queryByText(detail.explanation)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await user.click(screen.getByRole("button", { name: "Close preview" }));
    expect(mocks.get.mock.calls[1][1].aborted).toBe(true);
    await act(async () => complete({ ok: true, status: 200, data: detail }));
    expect(screen.queryByText(detail.explanation)).not.toBeInTheDocument();
  });

  it("discards a held list denial on Teacher A to B to A and applies current denial only", async () => {
    const user = userEvent.setup();
    const view = (id: number) => <AuthContext.Provider value={{
      status: "authenticated", user: { ...MOCK_USERS.TEACHER, id }, isLoggingOut: false,
      sessionError: null, acceptUser: vi.fn(), reloadSession: vi.fn(), logout: vi.fn(),
    }}><QuestionBankPage /></AuthContext.Provider>;
    let past!: (value: unknown) => void;
    mocks.list.mockReturnValueOnce(new Promise((resolve) => { past = resolve; }));
    const tree = renderRaw(view(31));
    tree.rerender(view(32));
    await screen.findByRole("button", { name: detail.prompt });
    tree.rerender(view(31));
    await screen.findByRole("button", { name: detail.prompt });
    await act(async () => past({ ok: false, status: 403 }));
    mocks.get.mockResolvedValueOnce({ ok: false, status: 401 });
    await user.click(screen.getByRole("button", { name: detail.prompt }));
    expect(await screen.findByRole("heading", { name: "Question Bank unavailable" })).toHaveFocus();
    expect(screen.queryByText(detail.prompt)).not.toBeInTheDocument();
  });

  it("rejects duplicate rows and contradictory page receipts", async () => {
    const user = userEvent.setup();
    mocks.list.mockResolvedValueOnce(page([listItem, listItem])).mockResolvedValueOnce(page([listItem], 2, 12));
    render(<QuestionBankPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("could not be verified");
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("could not be verified");
    expect(screen.queryByText(listItem.prompt)).not.toBeInTheDocument();
  });

  it("clears the applied query and filters and retries failed curriculum metadata", async () => {
    const user = userEvent.setup();
    mocks.offerings.mockResolvedValueOnce({ ok: false, status: 503 });
    render(<QuestionBankPage />);
    await screen.findByRole("button", { name: detail.prompt });
    await user.click(await screen.findByRole("button", { name: "Retry filter options" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Grade" }), "4");
    await user.type(screen.getByRole("searchbox"), "claim{Enter}");
    expect(mocks.list.mock.lastCall?.[0]).toMatchObject({ q: "claim", grade_level_id: 4 });
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(mocks.list.mock.lastCall?.[0]).toEqual({ page: 1, page_size: 10 });
    expect(screen.getByRole("searchbox")).toHaveValue("");
  });
});

describe("standalone draft safeguards", () => {
  it("keeps stable choice inputs and requires a deliberate replacement for the removed correct answer", async () => {
    const user = userEvent.setup();
    render(<QuestionBankPage />);
    await user.click(await screen.findByRole("button", { name: "New question" }));
    await completeNewQuestion(user, "Which fraction is largest?");
    const existing = screen.getByLabelText("Choice 2");
    await user.click(screen.getByRole("button", { name: "Add choice" }));
    expect(screen.getByLabelText("Choice 3")).toHaveFocus();
    await user.type(screen.getByLabelText("Choice 3"), "Another");
    await user.click(screen.getByRole("button", { name: "Remove choice 1" }));
    expect(existing).toBe(screen.getByLabelText("Choice 1"));
    expect(existing).toHaveFocus();
    expect(existing).toHaveValue("Incorrect");
    expect(screen.getByRole("radio", { name: "Mark choice 1 correct" })).not.toBeChecked();
    await user.click(screen.getByRole("button", { name: "Create question" }));
    expect(await screen.findByText("Choose exactly one correct answer.")).toBeVisible();
    expect(mocks.create).not.toHaveBeenCalled();
    await user.click(screen.getByRole("radio", { name: "Mark choice 2 correct" }));
    await user.click(screen.getByRole("button", { name: "Add choice" }));
    await user.click(screen.getByRole("button", { name: "Remove choice 3" }));
    expect(screen.getByRole("radio", { name: "Mark choice 2 correct" })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Create question" }));
    expect(await screen.findByText("Question created.")).toBeVisible();
  });

  it("protects dirty cancellation and retries a skill failure with the draft intact", async () => {
    const user = userEvent.setup();
    mocks.skills.mockImplementation(async (_: AbortSignal, query?: unknown) => query && mocks.skills.mock.calls.length === 2
      ? { ok: false, status: 503 } : { ok: true, status: 200, data: [skill] });
    render(<QuestionBankPage />);
    await user.click(await screen.findByRole("button", { name: "New question" }));
    await user.type(screen.getByLabelText("Question prompt"), "Keep this prompt");
    await user.selectOptions(screen.getByLabelText("Curriculum subject"), "11");
    await user.click(await screen.findByRole("button", { name: "Retry skills" }));
    expect(await screen.findByRole("checkbox", { name: skill.name })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(await screen.findByRole("button", { name: "Keep editing" })).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(screen.getByLabelText("Question prompt")).toHaveValue("Keep this prompt");
  });

  it("holds an incompatible create receipt instead of announcing a save", async () => {
    mocks.create.mockResolvedValueOnce({ ok: true, status: 201, data: detail });
    const user = userEvent.setup();
    render(<QuestionBankPage />);
    await user.click(await screen.findByRole("button", { name: "New question" }));
    await completeNewQuestion(user, "Independent question");
    await user.click(screen.getByRole("button", { name: "Create question" }));
    expect(await screen.findByRole("button", { name: "Retry exact creation" })).toBeEnabled();
    expect(screen.queryByText("Question created.")).not.toBeInTheDocument();
    expect(mocks.create).toHaveBeenCalledTimes(1);
  });

  it("reconciles an uncertain edit via exact read without replay", async () => {
    mocks.update.mockResolvedValueOnce({ ok: false, status: 503 });
    const user = userEvent.setup();
    render(<QuestionBankPage />);
    await user.click(await screen.findByRole("button", { name: /Edit.*Which observation/ }));
    const prompt = await screen.findByLabelText("Question prompt");
    await user.clear(prompt);
    await user.type(prompt, "New wording");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    const check = await screen.findByRole("button", { name: "Check saved question" });
    mocks.get.mockResolvedValueOnce({
      ok: true, status: 200, data: { ...detail, prompt: "New wording", updated_at: "2026-10-05T10:00:01+08:00" },
    });
    await user.click(check);
    expect(await screen.findByText("The saved question matches your changes.")).toBeVisible();
    expect(mocks.update).toHaveBeenCalledTimes(1);
    expect(mocks.get.mock.calls.map(([id]) => id)).toEqual([21, 21, 21]);
  });

  it("checks uncertain deletion without replaying or attributing success", async () => {
    mocks.remove.mockResolvedValueOnce({ ok: false, status: 503 });
    const user = userEvent.setup();
    render(<QuestionBankPage />);
    await openDelete(user);
    await user.click(screen.getByRole("button", { name: "Delete question" }));
    const check = await screen.findByRole("button", { name: "Check saved question" });
    mocks.get.mockResolvedValueOnce({ ok: false, status: 404 });
    await user.click(check);
    expect(await screen.findByText("This question is no longer available.")).toBeVisible();
    expect(screen.queryByText("Question deleted.")).not.toBeInTheDocument();
    expect(mocks.get.mock.lastCall?.[0]).toBe(21);
    expect(mocks.remove).toHaveBeenCalledTimes(1);
  });
});

it("ignores an obsolete list response when returning to the same filter", async () => {
  let older!: (value: unknown) => void;
  mocks.list.mockResolvedValueOnce(page())
    .mockReturnValueOnce(new Promise((resolve) => { older = resolve; }))
    .mockResolvedValueOnce(page([alternateDetail]))
    .mockResolvedValueOnce(page([listItem]));
  const user = userEvent.setup();
  render(<QuestionBankPage />);
  await screen.findByRole("button", { name: detail.prompt });
  await user.selectOptions(screen.getByRole("combobox", { name: "Difficulty" }), "hard");
  await user.selectOptions(screen.getByRole("combobox", { name: "Difficulty" }), "easy");
  await screen.findByRole("button", { name: alternateDetail.prompt });
  await user.selectOptions(screen.getByRole("combobox", { name: "Difficulty" }), "hard");
  await screen.findByRole("button", { name: detail.prompt });
  await act(async () => older({ ok: false, status: 403 }));
  expect(screen.getByRole("button", { name: detail.prompt })).toBeVisible();
});

it("keeps the current compatible skills when an older offering response resolves on A to B to A", async () => {
  let older!: (value: unknown) => void;
  let readsForA = 0;
  mocks.offerings.mockResolvedValue({ ok: true, status: 200, data: [offering, alternateOffering] });
  mocks.skills.mockImplementation((_signal: AbortSignal, query?: { curriculumSubjectId?: number }) => {
    if (query?.curriculumSubjectId === 11 && ++readsForA === 1) return new Promise((resolve) => { older = resolve; });
    return Promise.resolve({ ok: true, status: 200, data: query?.curriculumSubjectId === 22 ? [alternateSkill] : [skill] });
  });
  const user = userEvent.setup();
  render(<QuestionBankPage />);
  await user.click(await screen.findByRole("button", { name: "New question" }));
  const subject = screen.getByLabelText("Curriculum subject");
  await user.selectOptions(subject, "11");
  await user.selectOptions(subject, "22");
  await screen.findByRole("checkbox", { name: alternateSkill.name });
  await user.selectOptions(subject, "11");
  await screen.findByRole("checkbox", { name: skill.name });
  await act(async () => older({ ok: true, status: 200, data: [alternateSkill] }));
  expect(screen.queryByRole("checkbox", { name: alternateSkill.name })).not.toBeInTheDocument();
});

describe("QuestionBankPage edit revision consistency", () => {
  const accepted = { ...detail, updated_at: "2026-10-05T10:00:00.000002+08:00" };
  const older = "2026-10-05T02:00:00.000001Z";
  const equivalent = "2026-10-05T02:00:00.000002Z";
  const newer = "2026-10-05T02:00:00.000003Z";
  const intended = "Which revision matches the evidence?";
  const matching = { ...accepted, prompt: intended };

  function read(data: typeof detail) {
    return { ok: true, status: 200, data };
  }

  async function submitEdit(user: ReturnType<typeof userEvent.setup>, prompt = intended) {
    await user.click(await screen.findByRole("button", { name: /Edit.*Which observation/ }));
    await screen.findByRole("checkbox", { name: skill.name });
    fireEvent.change(screen.getByRole("textbox", { name: "Question prompt" }), { target: { value: prompt } });
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(mocks.update).toHaveBeenCalledOnce();
  }

  function expectUnresolved() {
    expect(screen.queryByText("The saved question matches your changes.")).not.toBeInTheDocument();
    expect(screen.queryByText("Question updated.")).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Edit question" })).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Question prompt" })).toHaveValue(intended);
    expect(screen.getByRole("button", { name: "Check saved question" })).toBeEnabled();
    expect(mocks.update).toHaveBeenCalledOnce();
    expect(mocks.list).toHaveBeenCalledOnce();
  }

  beforeEach(() => {
    mocks.get.mockResolvedValue(read(accepted));
  });

  it.each([["older", older], ["equal with conflicting content", equivalent]])(
    "retains the unresolved draft after an %s recovery read matching the intended edit",
    async (_label, revision) => {
      mocks.update.mockResolvedValueOnce({ ok: false, status: 503 });
      mocks.get.mockResolvedValueOnce(read(accepted)).mockResolvedValueOnce(read(accepted))
        .mockResolvedValueOnce(read({ ...matching, updated_at: revision }))
        .mockResolvedValueOnce(read({ ...matching, updated_at: revision }))
        .mockResolvedValueOnce(read({ ...matching, updated_at: newer }));
      const user = userEvent.setup();
      render(<QuestionBankPage />);
      await submitEdit(user);

      for (let check = 0; check < 2; check++) {
        await user.click(screen.getByRole("button", { name: "Check saved question" }));
        expectUnresolved();
        expect(screen.getByRole("alert")).toHaveTextContent("saved revision is inconsistent");
      }

      await user.click(screen.getByRole("button", { name: "Check saved question" }));
      expect(await screen.findByText("The saved question matches your changes.")).toBeVisible();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(mocks.update).toHaveBeenCalledOnce();
      expect(mocks.get.mock.calls.map(([id]) => id)).toEqual([21, 21, 21, 21, 21]);
    },
  );

  it.each([
    ["older", older],
    ["equal with conflicting content", equivalent],
    ["unsupported precision", "2026-10-05T02:00:00.0000021Z"],
    ["invalid calendar date", "2027-02-30T02:00:00.000003Z"],
  ])("keeps a matching but %s PATCH receipt unresolved", async (_label, revision) => {
    mocks.update.mockResolvedValueOnce(read({ ...matching, updated_at: revision }));
    const user = userEvent.setup();
    render(<QuestionBankPage />);
    await submitEdit(user);

    expectUnresolved();
    expect(screen.getByRole("alert")).toHaveTextContent("returned revision is inconsistent");
    expect(mocks.get).toHaveBeenCalledTimes(2);
  });

  it("accepts an offset-equivalent preflight and a one-microsecond newer matching PATCH receipt", async () => {
    mocks.get.mockResolvedValueOnce(read(accepted))
      .mockResolvedValueOnce(read({ ...accepted, updated_at: equivalent }));
    mocks.update.mockResolvedValueOnce(read({ ...matching, updated_at: newer }));
    const user = userEvent.setup();
    render(<QuestionBankPage />);
    await submitEdit(user);
    expect(await screen.findByText("Question updated.")).toBeVisible();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it.each(["receipt", "recovery"])("accepts a compatible equal-revision %s for an unchanged edit", async (path) => {
    if (path === "receipt") {
      mocks.update.mockResolvedValueOnce(read({ ...accepted, updated_at: equivalent }));
    } else {
      mocks.update.mockResolvedValueOnce({ ok: false, status: 503 });
      mocks.get.mockResolvedValueOnce(read(accepted)).mockResolvedValueOnce(read(accepted))
        .mockResolvedValueOnce(read({ ...accepted, updated_at: equivalent }));
    }
    const user = userEvent.setup();
    render(<QuestionBankPage />);
    await submitEdit(user, accepted.prompt);
    if (path === "recovery") await user.click(screen.getByRole("button", { name: "Check saved question" }));
    expect(await screen.findByText(path === "receipt" ? "Question updated." : "The saved question matches your changes.")).toBeVisible();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(mocks.update).toHaveBeenCalledOnce();
  });

  it("keeps newer differing saved content for deliberate review and rejects a subsequent older preflight", async () => {
    mocks.update.mockResolvedValueOnce({ ok: false, status: 503 });
    mocks.get.mockResolvedValueOnce(read(accepted)).mockResolvedValueOnce(read(accepted))
      .mockResolvedValueOnce(read({ ...accepted, prompt: "Another saved revision", updated_at: newer }))
      .mockResolvedValueOnce(read(accepted));
    const user = userEvent.setup();
    render(<QuestionBankPage />);
    await submitEdit(user);

    await user.click(screen.getByRole("button", { name: "Check saved question" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The saved question differs from your changes");
    expect(screen.queryByText("The saved question matches your changes.")).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Question prompt" })).toHaveValue(intended);
    expect(mocks.update).toHaveBeenCalledOnce();

    await user.click(screen.getByRole("button", { name: "Keep my edits for review" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("saved revision could not be verified");
    expect(screen.getByRole("textbox", { name: "Question prompt" })).toHaveValue(intended);
    expect(mocks.update).toHaveBeenCalledOnce();
  });
});
