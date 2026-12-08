import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { QuestionBankListItem } from "@/lib/assessments/question-bank";

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  detail: vi.fn(),
  add: vi.fn(),
  onInserted: vi.fn(),
}));

vi.mock("@/lib/assessments/question-bank-client", () => ({
  listQuestionBankItems: (...args: unknown[]) => mocks.list(...args),
  getQuestionBankItem: (...args: unknown[]) => mocks.detail(...args),
  addQuestionFromBank: (...args: unknown[]) => mocks.add(...args),
}));

import { QuestionBankSelectorDialog } from "@/components/assessments/question-bank-selector-dialog";

const item = {
  id: 7,
  curriculum_subject: {
    id: 17,
    framework: { id: 1, code: "K12", name: "K-12" },
    subject: { id: 2, name: "Science" },
    grade_level: { id: 3, name: "Grade 7", position: 7 },
    course_type: "CORE",
    track: null,
    cluster: "",
    is_active: true,
  },
  question_type: "MCQ" as const,
  difficulty: "medium" as const,
  prompt: "A very long reusable question prompt that must wrap safely without changing its meaning",
  points: 2,
  skills: [{ id: 5, name: "Evidence" }],
  created_at: "2026-10-05T01:00:00Z",
  updated_at: "2026-10-05T02:00:00Z",
};
const question = {
  id: 11,
  prompt: item.prompt,
  position: 2,
  points: 2,
  explanation: "",
  choices: [
    { id: 21, text: "Yes", position: 1, is_correct: true },
    { id: 22, text: "No", position: 2, is_correct: false },
  ],
  skills: [{ id: 5, name: "Evidence", is_active: true }],
};
const page = (items: QuestionBankListItem[] = [item]) => ({
  ok: true as const,
  status: 200,
  data: { items, page: 1, page_size: 50, total: items.length },
});

const other = { ...item, id: 8, difficulty: "hard" as const, prompt: "Compare two fictional readings", points: 3 };
const detail = (record: QuestionBankListItem = item, text = "Compare matching units") => ({
  ok: true as const,
  status: 200,
  data: { ...record, explanation: "The two readings use the same unit.", choices: [
    { position: 2, text: "Compare unrelated numbers", is_correct: false },
    { position: 1, text, is_correct: true },
  ] },
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.list.mockResolvedValue(page());
  mocks.detail.mockResolvedValue(detail());
  mocks.add.mockResolvedValue({ ok: true, status: 201, data: question });
});

function renderSelector(overrides: Partial<React.ComponentProps<typeof QuestionBankSelectorDialog>> = {}) {
  const props = {
    open: true,
    assessmentId: 4,
    curriculumSubjectId: 17,
    onOpenChange: vi.fn(),
    onInserted: vi.fn(),
    ...overrides,
  };
  return { ...render(<QuestionBankSelectorDialog {...props} />), props };
}

describe("QuestionBankSelectorDialog", () => {
  it("keeps the selected row and copy summary aligned with newer saved detail", async () => {
    const initial = { ...item, updated_at: "2026-10-05T02:00:00.000001Z" };
    const revised = { ...initial, prompt: "Revised synthetic question", points: 5,
      updated_at: "2026-10-05T02:00:00.000002Z" };
    let finishDetail!: (value: ReturnType<typeof detail>) => void;
    mocks.list.mockResolvedValueOnce(page([initial, other])).mockResolvedValueOnce(page([other]));
    mocks.detail.mockReturnValueOnce(new Promise((resolve) => { finishDetail = resolve; }))
      .mockResolvedValueOnce(detail(other)).mockResolvedValueOnce(detail(revised));
    const user = userEvent.setup();
    renderSelector();
    await user.click(await screen.findByRole("radio", { name: initial.prompt }));
    await user.click(screen.getByRole("button", { name: `Preview ${initial.prompt}` }));
    const add = screen.getByRole("button", { name: "Add selected question" });
    expect(add).toBeDisabled();
    await user.click(add);
    expect(mocks.add).not.toHaveBeenCalled();

    await act(async () => finishDetail(detail(revised, "Revised answer key")));
    expect(screen.getByText("Revised answer key")).toBeVisible();
    expect(screen.getByRole("radio", { name: revised.prompt })).toBeChecked();
    expect(screen.getByTitle(revised.prompt)).toBeVisible();
    expect(screen.getByText(/1 selected.*5 points/)).toBeVisible();
    expect(add).toBeEnabled();

    await user.click(screen.getByRole("button", { name: `Preview ${other.prompt}` }));
    expect(await screen.findByText("Compare matching units")).toBeVisible();
    expect(screen.getByTitle(revised.prompt)).toBeVisible();
    expect(screen.getByRole("radio", { name: other.prompt })).not.toBeChecked();
    await user.selectOptions(screen.getByLabelText("Difficulty"), "hard");
    expect(await screen.findByText(/1 selected.*5 points.*Outside current results/)).toBeVisible();
    expect(screen.getByTitle(revised.prompt)).toBeVisible();
    await user.click(add);
    expect(mocks.add).toHaveBeenCalledExactlyOnceWith(4, initial.id, expect.any(AbortSignal));
  });

  it("withholds copy when conflicting selected detail has no newer saved timestamp", async () => {
    mocks.detail.mockResolvedValue(detail({ ...item, prompt: "Conflicting synthetic question", points: 5 }));
    const user = userEvent.setup();
    renderSelector();
    await user.click(await screen.findByRole("radio", { name: item.prompt }));
    await user.click(screen.getByRole("button", { name: `Preview ${item.prompt}` }));
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(screen.queryByText("Conflicting synthetic question")).not.toBeInTheDocument();
    const add = screen.getByRole("button", { name: "Add selected question" });
    expect(add).toBeDisabled();
    await user.click(add);
    expect(mocks.add).not.toHaveBeenCalled();
  });

  it.each(["difficulty", "search"])("keeps a repeated %s dormant until its own response arrives", async (kind) => {
    let finishIntervening!: (value: { ok: false; status: number }) => void;
    let finishLatest!: (value: ReturnType<typeof page>) => void;
    mocks.list.mockResolvedValueOnce(page([item])).mockReturnValueOnce(new Promise((done) => { finishIntervening = done; }))
      .mockReturnValueOnce(new Promise((done) => { finishLatest = done; }));
    mocks.detail.mockResolvedValueOnce(detail(item, "Previous correct choice"));
    const user = userEvent.setup();
    renderSelector();
    await user.click(await screen.findByRole("radio", { name: item.prompt }));
    await user.click(screen.getByRole("button", { name: `Preview ${item.prompt}` }));
    expect(await screen.findByText("Previous correct choice")).toBeVisible();

    if (kind === "difficulty") {
      const difficulty = screen.getByLabelText("Difficulty");
      await user.selectOptions(difficulty, "hard");
      await user.selectOptions(difficulty, "");
    } else {
      const search = screen.getByRole("searchbox", { name: "Search questions" });
      await user.type(search, "different wording");
      await user.click(screen.getByRole("button", { name: "Search" }));
      await user.clear(search);
      await user.click(screen.getByRole("button", { name: "Search" }));
    }

    expect(mocks.list).toHaveBeenCalledTimes(3);
    expect(mocks.list.mock.calls[1][1].aborted).toBe(true);
    expect(screen.getByText(/Loading compatible questions/)).toBeVisible();
    expect(screen.queryByText("Previous correct choice")).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: item.prompt })).not.toBeInTheDocument();
    const add = screen.getByRole("button", { name: "Add selected question" });
    expect(add).toBeDisabled();
    await user.click(add);
    expect(mocks.add).not.toHaveBeenCalled();
    await act(async () => finishIntervening({ ok: false, status: 503 }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(add).toBeDisabled();
    await act(async () => finishLatest(page([item])));
    expect(screen.getByRole("radio", { name: item.prompt })).toBeChecked();
    expect(screen.queryByText("Previous correct choice")).not.toBeInTheDocument();
    expect(add).toBeEnabled();
  });

  it.each(["older", "same timestamp"])("holds a retained selection after %s conflicting detail and recovers on retry", async (kind) => {
    const initial = { ...item, updated_at: "2026-10-05T02:00:00.000001Z" };
    const revised = { ...initial, prompt: "Verified five-point question", points: 5,
      updated_at: "2026-10-05T10:00:00.000002+08:00" };
    const rejected = kind === "older" ? initial : { ...initial, updated_at: "2026-10-05T02:00:00.000002Z" };
    const recovered = kind === "older"
      ? { ...revised, prompt: "Newer six-point question", points: 6, updated_at: "2026-10-05T02:00:00.000003Z" }
      : { ...revised, updated_at: rejected.updated_at };
    let finishDetail!: (value: ReturnType<typeof detail>) => void;
    mocks.list.mockResolvedValueOnce(page([initial, other])).mockResolvedValueOnce(page([other]))
      .mockResolvedValueOnce(page([initial, other]));
    mocks.detail.mockResolvedValueOnce(detail(revised, "Revised correct answer"))
      .mockReturnValueOnce(new Promise((resolve) => { finishDetail = resolve; }))
      .mockResolvedValueOnce(detail(recovered));
    const user = userEvent.setup();
    renderSelector();
    await user.click(await screen.findByRole("radio", { name: initial.prompt }));
    await user.click(screen.getByRole("button", { name: `Preview ${initial.prompt}` }));
    expect(await screen.findByText("Revised correct answer")).toBeVisible();
    expect(screen.getByTitle(revised.prompt)).toBeVisible();
    await user.selectOptions(screen.getByLabelText("Difficulty"), "hard");
    expect(await screen.findByText(/1 selected.*5 points.*Checking selection/)).toBeVisible();
    const add = screen.getByRole("button", { name: "Add selected question" });
    expect(add).toBeDisabled();
    await act(async () => finishDetail(detail(rejected)));
    expect(screen.getByText(/1 selected.*5 points.*Could not verify selection/)).toBeVisible();
    expect(screen.getByTitle(revised.prompt)).toBeVisible();
    expect(screen.queryByTitle(initial.prompt)).not.toBeInTheDocument();
    expect(add).toBeDisabled();
    await user.click(add);
    expect(mocks.add).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Retry selection check" }));
    expect(await screen.findByText(new RegExp(`1 selected.*${recovered.points} points.*Outside current results`))).toBeVisible();
    expect(screen.getByTitle(recovered.prompt)).toBeVisible();
    expect(screen.queryByRole("radio", { name: initial.prompt })).not.toBeInTheDocument();
    expect(add).toBeEnabled();
    await user.click(add);
    expect(mocks.add).toHaveBeenCalledExactlyOnceWith(4, initial.id, expect.any(AbortSignal));
  });

  it("waits for fresh outside-result detail and keeps malformed detail ineligible", async () => {
    let finishDetail!: (value: { ok: false; status: number }) => void;
    mocks.list.mockResolvedValueOnce(page([item])).mockResolvedValueOnce(page([]));
    mocks.detail.mockReturnValueOnce(new Promise((done) => { finishDetail = done; }));
    const user = userEvent.setup();
    renderSelector();
    await user.click(await screen.findByRole("radio", { name: item.prompt }));
    await user.selectOptions(screen.getByLabelText("Difficulty"), "hard");
    const add = screen.getByRole("button", { name: "Add selected question" });
    expect(screen.getByText(/1 selected.*Checking selection/)).toBeVisible();
    expect(mocks.detail).toHaveBeenCalledExactlyOnceWith(item.id, expect.any(AbortSignal));
    expect(add).toBeDisabled();
    await act(async () => finishDetail({ ok: false, status: 502 }));
    expect(screen.getByText(/Could not verify selection/)).toBeVisible();
    expect(add).toBeDisabled();
    await user.click(add);
    expect(mocks.add).not.toHaveBeenCalled();
  });

  it("previews owned saved choices in order without changing selection or inserting", async () => {
    mocks.list.mockResolvedValue(page([item, other]));
    mocks.detail.mockResolvedValue(detail(other));
    const user = userEvent.setup();
    renderSelector();
    const selected = await screen.findByRole("radio", { name: item.prompt });
    await user.click(selected);
    const preview = screen.getByRole("button", { name: `Preview ${other.prompt}` });
    await user.click(preview);
    const heading = screen.getByRole("heading", { name: "Question preview" });
    expect(heading).toHaveFocus();
    const choices = within(await screen.findByRole("list", { name: "Saved answer choices" })).getAllByRole("listitem");
    expect(choices[0]).toHaveTextContent("Compare matching units");
    expect(choices[0]).toHaveTextContent("Correct answer");
    expect(choices[1]).not.toHaveTextContent("Correct answer");
    expect(screen.getByText("The two readings use the same unit.")).toBeInTheDocument();
    expect(selected).toBeChecked();
    expect(mocks.detail).toHaveBeenCalledExactlyOnceWith(8, expect.any(AbortSignal));
    expect(mocks.add).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Close preview" }));
    expect(preview).toHaveFocus();
  });

  it("aborts a superseded preview and ignores its late answer key", async () => {
    let resolveOld!: (value: ReturnType<typeof detail>) => void;
    mocks.list.mockResolvedValue(page([item, other]));
    mocks.detail.mockReturnValueOnce(new Promise((resolve) => { resolveOld = resolve; }))
      .mockResolvedValueOnce(detail(other, "Current answer"));
    const user = userEvent.setup();
    renderSelector();
    await user.click(await screen.findByRole("button", { name: `Preview ${item.prompt}` }));
    await user.click(screen.getByRole("button", { name: `Preview ${other.prompt}` }));
    expect(mocks.detail.mock.calls[0][1].aborted).toBe(true);
    expect(await screen.findByText("Current answer")).toBeInTheDocument();
    await act(async () => resolveOld(detail(item, "Obsolete answer")));
    expect(screen.queryByText("Obsolete answer")).not.toBeInTheDocument();
    expect(screen.getByText("Current answer")).toBeInTheDocument();
  });

  it("preserves one selection outside filtered results until explicitly cleared", async () => {
    mocks.list.mockResolvedValueOnce(page([item, other])).mockResolvedValueOnce(page([other]));
    const user = userEvent.setup();
    renderSelector();
    await user.click(await screen.findByRole("radio", { name: item.prompt }));
    await user.selectOptions(screen.getByLabelText("Difficulty"), "hard");
    expect(await screen.findByText("1 selected · 2 points · Outside current results")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: other.prompt })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Add selected question" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Clear selection" }));
    expect(screen.getByRole("button", { name: "Add selected question" })).toBeDisabled();
    expect(mocks.add).not.toHaveBeenCalled();
  });

  it("withholds incompatible detail and prevents copying the unavailable selection", async () => {
    const incompatible = detail(item, "Other offering answer");
    incompatible.data.curriculum_subject = { ...item.curriculum_subject, id: 18 };
    mocks.detail.mockResolvedValue(incompatible);
    const user = userEvent.setup();
    renderSelector();
    await user.click(await screen.findByRole("radio", { name: item.prompt }));
    await user.click(screen.getByRole("button", { name: `Preview ${item.prompt}` }));
    expect(await screen.findByRole("alert")).toHaveTextContent("no longer available");
    expect(screen.queryByText("Other offering answer")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close preview" }));
    expect(screen.getByRole("button", { name: "Add selected question" })).toBeDisabled();
    expect(mocks.add).not.toHaveBeenCalled();
  });
  it("loads only the destination offering and renders a selectable long prompt", async () => {
    let resolve!: (value: ReturnType<typeof page>) => void;
    mocks.list.mockReturnValueOnce(new Promise((done) => { resolve = done; }));
    renderSelector();
    expect(screen.getByRole("status")).toHaveTextContent("Loading compatible questions");
    resolve(page());
    expect(await screen.findByText(item.prompt)).toBeInTheDocument();
    expect(mocks.list).toHaveBeenCalledWith({
      curriculum_subject_id: 17,
      page: 1,
      page_size: 50,
    }, expect.any(AbortSignal));
    expect(screen.getByRole("radio", { name: new RegExp(item.prompt) })).toBeInTheDocument();
  });

  it("supports search and difficulty while preserving the offering filter", async () => {
    const user = userEvent.setup();
    renderSelector();
    await screen.findByText(item.prompt);
    await user.type(screen.getByLabelText("Search questions"), " evidence ");
    await user.click(screen.getByRole("button", { name: "Search" }));
    await user.selectOptions(screen.getByLabelText("Difficulty"), "hard");
    await waitFor(() => expect(mocks.list).toHaveBeenLastCalledWith({
      curriculum_subject_id: 17,
      q: "evidence",
      difficulty: "hard",
      page: 1,
      page_size: 50,
    }, expect.any(AbortSignal)));
  });

  it("guards duplicate insertion and returns the canonical ordinary question", async () => {
    let resolve!: (value: { ok: true; status: number; data: typeof question }) => void;
    mocks.add.mockReturnValueOnce(new Promise((done) => { resolve = done; }));
    const user = userEvent.setup();
    const { props } = renderSelector();
    await user.click(await screen.findByRole("radio", { name: new RegExp(item.prompt) }));
    const add = screen.getByRole("button", { name: "Add selected question" });
    await user.dblClick(add);
    expect(mocks.add).toHaveBeenCalledTimes(1);
    expect(mocks.add).toHaveBeenCalledWith(4, 7, expect.any(AbortSignal));
    expect(screen.getByRole("button", { name: "Adding…" })).toBeDisabled();
    resolve({ ok: true, status: 201, data: question });
    await waitFor(() => expect(props.onInserted).toHaveBeenCalledWith(question));
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
  });

  it("clears a successful selection and reloads before reopening the same offering", async () => {
    function ControlledSelector() {
      const [open, setOpen] = useState(true);
      return <>
        <button type="button" onClick={() => setOpen(true)}>Reopen selector</button>
        <QuestionBankSelectorDialog
          open={open}
          assessmentId={4}
          curriculumSubjectId={17}
          onOpenChange={setOpen}
          onInserted={mocks.onInserted}
        />
      </>;
    }
    const user = userEvent.setup();
    render(<ControlledSelector />);
    const radio = await screen.findByRole("radio", { name: new RegExp(item.prompt) });
    await user.click(radio);
    await user.click(screen.getByRole("button", { name: "Add selected question" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Add from Question Bank" })).not.toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Reopen selector" }));
    const reopenedRadio = await screen.findByRole("radio", { name: new RegExp(item.prompt) });
    expect(reopenedRadio).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Add selected question" })).toBeDisabled();
    await waitFor(() => expect(mocks.list.mock.calls.length).toBeGreaterThanOrEqual(2));
  });

  it("keeps bounded insert errors actionable without clearing selection", async () => {
    mocks.add.mockResolvedValue({
      ok: false,
      status: 409,
      error: {
        code: "question_bank.curriculum_mismatch",
        detail: "This Question Bank item does not match the assessment curriculum.",
      },
    });
    const user = userEvent.setup();
    renderSelector();
    const radio = await screen.findByRole("radio", { name: new RegExp(item.prompt) });
    await user.click(radio);
    await user.click(screen.getByRole("button", { name: "Add selected question" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("no longer matches");
    expect(radio).toBeChecked();
    expect(screen.getByRole("button", { name: "Add selected question" })).toBeEnabled();
  });

  it("distinguishes empty, filtered-empty, and retryable error states", async () => {
    mocks.list
      .mockResolvedValueOnce(page([]))
      .mockResolvedValueOnce(page([]))
      .mockResolvedValueOnce({ ok: false, status: 503, error: null })
      .mockResolvedValueOnce(page());
    const user = userEvent.setup();
    renderSelector();
    expect(await screen.findByText("No compatible Question Bank items yet.")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Search questions"), "missing");
    await user.click(screen.getByRole("button", { name: "Search" }));
    expect(await screen.findByText("No Question Bank items match this search or filter.")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Difficulty"), "hard");
    expect(await screen.findByRole("alert")).toHaveTextContent("temporarily unavailable");
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText(item.prompt)).toBeInTheDocument();
  });

  it("ignores an older offering response after the curriculum changes", async () => {
    let resolveOld!: (value: ReturnType<typeof page>) => void;
    let resolveNew!: (value: ReturnType<typeof page>) => void;
    mocks.list
      .mockReturnValueOnce(new Promise((done) => { resolveOld = done; }))
      .mockReturnValueOnce(new Promise((done) => { resolveNew = done; }));
    const { rerender, props } = renderSelector();
    rerender(<QuestionBankSelectorDialog {...props} curriculumSubjectId={18} />);
    const newer = { ...item, id: 8, prompt: "New offering question", curriculum_subject: { ...item.curriculum_subject, id: 18 } };
    resolveNew(page([newer]));
    expect(await screen.findByText(newer.prompt)).toBeInTheDocument();
    resolveOld(page());
    await waitFor(() => expect(screen.getByText(newer.prompt)).toBeInTheDocument());
    expect(screen.queryByText(item.prompt)).not.toBeInTheDocument();
  });

  it("does not reconcile an in-flight insertion after the destination offering changes", async () => {
    let resolveInsert!: (value: { ok: true; status: number; data: typeof question }) => void;
    mocks.add.mockReturnValueOnce(new Promise((done) => { resolveInsert = done; }));
    const user = userEvent.setup();
    const { rerender, props } = renderSelector();
    await user.click(await screen.findByRole("radio", { name: new RegExp(item.prompt) }));
    await user.click(screen.getByRole("button", { name: "Add selected question" }));
    const insertSignal = mocks.add.mock.calls[0]?.[2] as AbortSignal;

    rerender(
      <QuestionBankSelectorDialog
        {...props}
        open={false}
        curriculumSubjectId={18}
      />,
    );
    expect(insertSignal.aborted).toBe(true);
    resolveInsert({ ok: true, status: 201, data: question });
    await waitFor(() => expect(props.onInserted).not.toHaveBeenCalled());
  });
});
