import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  add: vi.fn(),
  onInserted: vi.fn(),
}));

vi.mock("@/lib/assessments/question-bank-client", () => ({
  listQuestionBankItems: (...args: unknown[]) => mocks.list(...args),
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
const page = (items = [item]) => ({
  ok: true as const,
  status: 200,
  data: { items, page: 1, page_size: 50, total: items.length },
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.list.mockResolvedValue(page());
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
