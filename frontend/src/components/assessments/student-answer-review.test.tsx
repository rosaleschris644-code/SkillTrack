import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StudentAnswerReview } from "./student-answer-review";
import { parseAnswerReview } from "@/lib/assessments/answer-review";

const data = { assignment_id: 4, submission_id: 8, available: true,
  questions: [{ question_id: 2, prompt: "Canonical question", submitted: ["Wrong"], correct: [["Right"]] }] };
afterEach(() => vi.restoreAllMocks());
describe("Student answer review", () => {
  it("validates exact correlated contracts and rejects unavailable keys", () => {
    expect(parseAnswerReview(data, 4)).toEqual(data);
    expect(parseAnswerReview(data, 5)).toBeNull();
    expect(parseAnswerReview({ ...data, token: "private" }, 4)).toBeNull();
    expect(parseAnswerReview({ ...data, available: false }, 4)).toBeNull();
    expect(parseAnswerReview({ ...data, questions: [...data.questions, ...data.questions] }, 4)).toBeNull();
    expect(parseAnswerReview({ ...data, questions: [{ ...data.questions[0], is_correct: true }] }, 4)).toBeNull();
  });
  it("loads only on explicit action using no-store and displays permitted review", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json(data));
    render(<StudentAnswerReview assignmentId={4} submissionId={8} />);
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "View answer review" }));
    expect(await screen.findByText("Canonical question")).toBeInTheDocument();
    expect(screen.getByText("Right")).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith("/api/assessments/assigned/4/answer-review", expect.objectContaining({ cache: "no-store", credentials: "same-origin" }));
  });
  it("preserves review order, multiline answers and accepted alternatives", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({
      ...data,
      questions: [
        { question_id: 22, prompt: "First delivered question", submitted: ["First line\nSecond line", "Third answer"],
          correct: [["Option A", "Option B"], ["Option C"]] },
        { question_id: 3, prompt: "Second delivered question", submitted: [""], correct: [] },
      ],
    }));
    render(<StudentAnswerReview assignmentId={4} submissionId={8} />);
    fireEvent.click(screen.getByRole("button", { name: "View answer review" }));
    await screen.findByText("First delivered question");
    expect(screen.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent))
      .toEqual(["First delivered question", "Second delivered question"]);
    expect(screen.getByText("First line Second line").textContent).toBe("First line\nSecond line");
    expect(screen.getByText("Third answer")).toBeInTheDocument();
    expect(screen.getByText("Option A / Option B")).toBeInTheDocument();
    expect(screen.getByText("Option C")).toBeInTheDocument();
    expect(screen.getByText("No answer")).toBeInTheDocument();
    expect(screen.getByText(/No single answer key/)).toBeInTheDocument();
  });
  it("shows unavailable without keys, and aborts on unmount", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ assignment_id: 4, submission_id: null, available: false, questions: [] }));
    const view = render(<StudentAnswerReview assignmentId={4} submissionId={8} />);
    fireEvent.click(screen.getByRole("button", { name: "View answer review" }));
    expect(await screen.findByText("Correct-answer review is not currently available.")).toBeInTheDocument();
    view.unmount();
    expect((fetch.mock.calls[0][1]?.signal as AbortSignal).aborted).toBe(true);
  });
  it("isolates malformed, failed and mismatched-submission responses", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ ...data, submission_id: 9 }));
    render(<StudentAnswerReview assignmentId={4} submissionId={8} />);
    fireEvent.click(screen.getByRole("button", { name: "View answer review" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("could not be loaded");
    expect(screen.queryByText("Right")).not.toBeInTheDocument();
  });
});
