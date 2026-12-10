import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import Link from "next/link";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadTeacherSubmissionRecommendation: vi.fn(),
  loadTeacherSubmissionResultDetail: vi.fn(),
  generateSubmissionRecommendation: vi.fn(),
  regenerateTeacherRecommendation: vi.fn(),
  approveSubmissionRecommendationWithEdits: vi.fn(),
  rejectSubmissionRecommendation: vi.fn(),
}));

vi.mock("@/lib/assessments/client", () => mocks);

import { TeacherRecommendationPanel } from "@/components/assessments/teacher-recommendation-panel";
import { parseRecommendationContent, parseTeacherRecommendation, type RecommendationContent, type TeacherRecommendation, type TeacherResultDetail } from "@/lib/assessments/types";

const result: TeacherResultDetail = {
  id: 7, assessment_id: 2, assignment_id: 3, assessment_title: "Fictional fractions",
  student_id: 9, student_username: "fictional-learner", student_first_name: "Fictional", student_last_name: "Learner",
  attempt_number: 1, is_official: false, status: "SCORED", grading_pending: false,
  submitted_at: "2026-01-01T00:00:00Z", earned_points: 0, total_points: 10, percentage: 0,
  skill_breakdown: [], graded_essays: [], pending_answers: [],
};
const content: RecommendationContent = {
  summary: "Practise identifying evidence.",
  strengths: ["Clear claim"],
  focus_areas: ["Use more evidence"],
  recommended_actions: ["Annotate one paragraph"],
};
const pending: TeacherRecommendation = {
  id: 4, status: "PENDING_TEACHER_REVIEW", source: "GEMINI", generated_content: content,
  final_content: null, is_teacher_revised: false, reviewed_at: null,
  created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00.123456Z",
};
const newer: TeacherRecommendation = {
  ...pending, updated_at: "2026-01-01T08:00:00.123457+08:00",
  generated_content: { ...content, summary: "Review a newer fictional example." }, source: "RULE_BASED",
};
const approved = (final: RecommendationContent = content): TeacherRecommendation => ({
  ...pending, updated_at: "2026-01-01T00:00:00.123458Z", status: "APPROVED",
  reviewed_at: "2026-01-01T00:00:00.123458Z", final_content: final,
  is_teacher_revised: JSON.stringify(final) !== JSON.stringify(content),
});
const rejected: TeacherRecommendation = {
  ...pending, updated_at: "2026-01-01T00:00:00.123458Z", status: "REJECTED",
  reviewed_at: "2026-01-01T00:00:00.123458Z",
};
const ok = (data: unknown) => ({ ok: true, status: 200, data });
const failure = (status: number, code?: string) => ({ ok: false, status, error: code ? { code, detail: "Private error text" } : null });
const load = mocks.loadTeacherSubmissionRecommendation;
const approve = mocks.approveSubmissionRecommendationWithEdits;
const regenerate = mocks.regenerateTeacherRecommendation;
const generate = mocks.generateSubmissionRecommendation;
const reject = mocks.rejectSubmissionRecommendation;

function deferred() {
  let resolve!: (value: unknown) => void;
  const promise = new Promise((ready) => { resolve = ready; });
  return { resolve, promise };
}
function panel(allowed = true, accepted = result, onUnavailable = vi.fn()) {
  return <TeacherRecommendationPanel key={accepted.id} result={accepted} mutationsAllowed={allowed}
    onResultUnavailable={onUnavailable} onCheckLifecycle={vi.fn()} />;
}
const button = (name: string) => screen.getByRole("button", { name });
const click = (name: string) => fireEvent.click(button(name));
const findButton = (name: string) => screen.findByRole("button", { name });
async function openApproval() {
  fireEvent.click(await findButton("Review & approve"));
}
async function beginEditing(summary: string) {
  fireEvent.click(await findButton("Edit before approving"));
  fireEvent.change(screen.getByLabelText("Summary"), { target: { value: summary } });
}

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset());
  load.mockResolvedValue(ok(pending));
  mocks.loadTeacherSubmissionResultDetail.mockResolvedValue(ok(result));
  approve.mockResolvedValue(ok(approved()));
  reject.mockResolvedValue(ok(rejected));
  regenerate.mockResolvedValue(ok(newer));
});

describe("Teacher recommendation workspace", () => {
  it("opens approval with the reviewed content and cancels without a PATCH", async () => {
    render(panel());
    await openApproval();
    const region = screen.getByRole("region", { name: "Confirm approval" });
    expect(within(region).getByText(content.summary)).toBeVisible();
    expect(within(region).getByText(/Fictional Learner · Attempt 1/)).toBeVisible();
    expect(within(region).getByRole("heading", { name: "Confirm approval" })).toHaveFocus();
    expect(approve).not.toHaveBeenCalled();
    click("Cancel");
    expect(button("Review & approve")).toHaveFocus();
    expect(screen.getByText("0 of 10")).toBeVisible();
    expect(screen.getByText("0%")).toBeVisible();
  });

  it("sends exactly the unchanged reviewed content once after an exact read", async () => {
    const read = deferred();
    load.mockResolvedValueOnce(ok(pending)).mockReturnValueOnce(read.promise);
    render(panel());
    await openApproval();
    const confirm = button("Confirm approve");
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(load).toHaveBeenCalledTimes(2);
    expect(approve).not.toHaveBeenCalled();
    await act(async () => read.resolve(ok(pending)));
    expect(await screen.findByText("Teacher reviewed")).toBeVisible();
    expect(load).toHaveBeenLastCalledWith(2, 7, expect.any(AbortSignal));
    expect(approve).toHaveBeenCalledExactlyOnceWith(2, 7, content, expect.any(AbortSignal));
    expect(screen.queryByRole("button", { name: "Regenerate" })).not.toBeInTheDocument();
  });

  it("reconciles a newer microsecond revision and keeps edits separate until deliberately rebased", async () => {
    load.mockResolvedValueOnce(ok(pending)).mockResolvedValueOnce(ok(newer));
    render(panel());
    await beginEditing("My teacher draft");
    click("Review approval");
    click("Confirm approve");
    expect(await screen.findByText(newer.generated_content.summary)).toBeVisible();
    expect(screen.getByLabelText("Summary")).toHaveValue("My teacher draft");
    expect(screen.getByLabelText("Summary")).toBeDisabled();
    expect(approve).not.toHaveBeenCalled();
    click("Keep edits for this revision");
    expect(screen.getByLabelText("Summary")).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Confirm approve" })).not.toBeInTheDocument();
  });

  it("invalidates a terminal rejection when a newer revision is observed", async () => {
    load.mockResolvedValueOnce(ok(pending)).mockResolvedValueOnce(ok(newer));
    render(panel());
    fireEvent.click(await findButton("Review rejection"));
    expect(reject).not.toHaveBeenCalled();
    click("Confirm reject");
    expect(await screen.findByText(newer.generated_content.summary)).toBeVisible();
    expect(reject).not.toHaveBeenCalled();
  });

  it("cancels rejection and sends only the existing action on deliberate retry", async () => {
    render(panel());
    fireEvent.click(await findButton("Review rejection"));
    click("Cancel");
    expect(reject).not.toHaveBeenCalled();
    click("Review rejection");
    click("Confirm reject");
    expect(await screen.findByText("Rejected")).toBeVisible();
    expect(reject).toHaveBeenCalledExactlyOnceWith(2, 7, expect.any(AbortSignal));
    expect(screen.queryByText(content.summary)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Regenerate" })).not.toBeInTheDocument();
  });

  it.each([
    { ...newer, id: 18 },
    { ...pending, generated_content: newer.generated_content },
    { ...newer, updated_at: "2026-01-01T00:00:00.123455Z" },
    { ...pending, status: "APPROVED" },
    null,
  ])("rejects unrelated, contradictory, older or incompatible preflight evidence %#", async (value) => {
    load.mockResolvedValueOnce(ok(pending)).mockResolvedValueOnce(ok(value));
    render(panel());
    await openApproval();
    click("Confirm approve");
    expect(await screen.findByText(/draft could not be verified/)).toBeVisible();
    expect(approve).not.toHaveBeenCalled();
    expect(screen.getByText(content.summary)).toBeVisible();
  });

  it("trims Python whitespace and submits Unicode content with empty optional lists", async () => {
    render(panel());
    const summary = "🙂".repeat(400);
    await beginEditing("\u0085" + summary + "\u001c");
    click("Remove strengths 1");
    click("Remove focus areas 1");
    click("Review approval");
    const edited = { ...content, summary, strengths: [], focus_areas: [] };
    approve.mockResolvedValueOnce(ok(approved(edited)));
    click("Confirm approve");
    expect(await screen.findByText("Teacher revised")).toBeVisible();
    expect(approve).toHaveBeenCalledExactlyOnceWith(2, 7, edited, expect.any(AbortSignal));
  });

  it("validates item length, required fields and three stable entries", async () => {
    render(panel());
    await beginEditing(" ");
    click("Review approval");
    expect(screen.getByLabelText("Summary")).toHaveFocus();
    fireEvent.change(screen.getByLabelText("Summary"), { target: { value: "Valid summary" } });
    click("Add strength");
    expect(screen.getByLabelText("Strengths 2")).toHaveFocus();
    click("Add strength");
    expect(button("Add strength")).toBeDisabled();
    const third = screen.getByLabelText("Strengths 3");
    fireEvent.change(third, { target: { value: "Third entry" } });
    click("Remove strengths 2");
    expect(screen.getByLabelText("Strengths 2")).toBe(third);
    expect(third).toHaveFocus();
    const action = screen.getByLabelText("Recommended actions 1");
    fireEvent.change(action, { target: { value: "a".repeat(201) } });
    click("Review approval");
    expect(action).toHaveFocus();
    click("Remove recommended actions 1");
    expect(button("Add recommended action")).toHaveFocus();
    click("Review approval");
    expect(button("Add recommended action")).toHaveFocus();
    expect(approve).not.toHaveBeenCalled();
  });

  it("confirms replacement, preserves failed regeneration edits, and adopts a successful replacement", async () => {
    regenerate.mockResolvedValueOnce(failure(400, "recommendation.regeneration_failed"));
    render(panel());
    await beginEditing("Retain my summary.");
    click("Regenerate");
    click("Keep editing");
    expect(regenerate).not.toHaveBeenCalled();
    click("Regenerate");
    click("Regenerate and replace edits");
    expect(await screen.findByText(/replacement could not be generated/)).toBeVisible();
    expect(screen.getByLabelText("Summary")).toHaveValue("Retain my summary.");
    expect(screen.queryByText("Private error text")).not.toBeInTheDocument();
    click("Regenerate");
    click("Regenerate and replace edits");
    expect(await screen.findByText(newer.generated_content.summary)).toBeVisible();
    expect(screen.queryByLabelText("Summary")).not.toBeInTheDocument();
    expect(screen.getByText(/Rule-based fallback/)).toBeVisible();
  });

  it("validates exact access before showing generation and prevents duplicate generation", async () => {
    const generation = deferred();
    load.mockResolvedValueOnce(failure(404));
    generate.mockReturnValueOnce(generation.promise);
    render(panel());
    const start = await findButton("Generate recommendation");
    expect(mocks.loadTeacherSubmissionResultDetail).toHaveBeenCalledWith(2, 7, expect.any(AbortSignal));
    fireEvent.click(start);
    fireEvent.click(start);
    expect(generate).toHaveBeenCalledTimes(1);
    await act(async () => generation.resolve(ok(pending)));
    expect(await screen.findByText("Needs teacher review")).toBeVisible();
    expect(approve).not.toHaveBeenCalled();
  });

  it("does not equate a generic recommendation 404 with result access", async () => {
    const unavailable = vi.fn();
    load.mockResolvedValueOnce(failure(404));
    mocks.loadTeacherSubmissionResultDetail.mockResolvedValueOnce(ok({ ...result, attempt_number: 2 }));
    render(panel(true, result, unavailable));
    await waitFor(() => expect(unavailable).toHaveBeenCalledWith(404));
    expect(screen.queryByRole("button", { name: "Generate recommendation" })).not.toBeInTheDocument();
  });

  it.each([null, rejected, approved({ ...content, summary: "Different saved content." }), { ...approved(), id: 13 }, { ...approved(), final_content: null }])(
    "holds an uncertain approval after incompatible or missing receipt %#", async (receipt) => {
      approve.mockResolvedValueOnce(ok(receipt));
      render(panel());
      await openApproval();
      click("Confirm approve");
      expect(await findButton("Check saved recommendation")).toBeEnabled();
      expect(screen.queryByText("Approved")).not.toBeInTheDocument();
      expect(approve).toHaveBeenCalledTimes(1);
    },
  );

  it("checks an uncertain approval despite a failed lifecycle read and adopts a different saved approval honestly", async () => {
    const saved = approved({ ...content, summary: "A different authorized decision." });
    approve.mockRejectedValueOnce(new Error("Connection closed"));
    render(panel());
    const view = screen.getByRole("region", { name: "Recommendation review" });
    expect(view).toBeVisible();
    await openApproval();
    click("Confirm approve");
    load.mockResolvedValueOnce(failure(503)).mockResolvedValueOnce(ok(saved));
    await findButton("Check saved recommendation");
    click("Check saved recommendation");
    expect(await screen.findByText(/could not be verified. Check again/)).toBeVisible();
    click("Check saved recommendation");
    expect(await screen.findByText(saved.final_content!.summary)).toBeVisible();
    expect(screen.getByText(/contains different content/)).toBeVisible();
    expect(approve).toHaveBeenCalledTimes(1);
  });

  it("keeps an uncertain rejection recoverable with writes disabled by lifecycle", async () => {
    reject.mockResolvedValueOnce(failure(503));
    const { rerender } = render(panel());
    fireEvent.click(await findButton("Review rejection"));
    click("Confirm reject");
    await findButton("Check saved recommendation");
    rerender(panel(false));
    load.mockResolvedValueOnce(ok(rejected));
    click("Check saved recommendation");
    expect(await screen.findByText("Rejected")).toBeVisible();
    expect(reject).toHaveBeenCalledTimes(1);
  });

  it("reconciles an uncertain initial generation with qualified absence and no replay", async () => {
    load.mockResolvedValueOnce(failure(404)).mockResolvedValueOnce(failure(404));
    generate.mockResolvedValueOnce(failure(502));
    render(panel());
    fireEvent.click(await findButton("Generate recommendation"));
    fireEvent.click(await findButton("Check saved recommendation"));
    expect(await screen.findByText(/earlier request may still complete/)).toBeVisible();
    expect(button("Generate recommendation")).toBeEnabled();
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it("keeps compatible edits after an uncertain regeneration and a same-revision exact check", async () => {
    regenerate.mockRejectedValueOnce(new Error("offline"));
    render(panel());
    await beginEditing("Retain my input.");
    click("Regenerate");
    click("Regenerate and replace edits");
    fireEvent.click(await findButton("Check saved recommendation"));
    expect(await screen.findByText(/saved recommendation is pending/)).toBeVisible();
    expect(screen.getByLabelText("Summary")).toBeEnabled();
    expect(screen.getByLabelText("Summary")).toHaveValue("Retain my input.");
    expect(regenerate).toHaveBeenCalledTimes(1);
  });

  it("removes protected content on established access loss during preflight", async () => {
    const unavailable = vi.fn();
    load.mockResolvedValueOnce(ok(pending)).mockResolvedValueOnce(failure(403));
    render(panel(true, result, unavailable));
    await openApproval();
    click("Confirm approve");
    await waitFor(() => expect(unavailable).toHaveBeenCalledWith(403));
    expect(screen.queryByText(content.summary)).not.toBeInTheDocument();
    expect(approve).not.toHaveBeenCalled();
  });

  it("ignores an obsolete A response after an A to B to A transition", async () => {
    const stale = deferred();
    load.mockReturnValueOnce(stale.promise).mockResolvedValueOnce(ok(newer)).mockResolvedValueOnce(ok(pending));
    const { rerender } = render(panel());
    await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    rerender(panel(true, { ...result, id: 8, attempt_number: 2 }));
    expect(await screen.findByText(newer.generated_content.summary)).toBeVisible();
    rerender(panel());
    expect(await screen.findByText(content.summary)).toBeVisible();
    await act(async () => stale.resolve(ok(rejected)));
    expect(screen.queryByText("Rejected")).not.toBeInTheDocument();
  });

  it("guards ordinary return navigation while retaining input when the teacher cancels", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<><Link href="/workspace/assessments/assign/2/results">Back to results</Link>{panel()}</>);
    await beginEditing("Unsaved content");
    expect(fireEvent.click(screen.getByRole("link"))).toBe(false);
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("unsaved recommendation edits"));
    expect(screen.getByLabelText("Summary")).toHaveValue("Unsaved content");
    expect(fireEvent.click(screen.getByRole("link"), { ctrlKey: true })).toBe(true);
    expect(confirm).toHaveBeenCalledTimes(1);
    confirm.mockRestore();
  });
});

describe("recommendation wire parsing", () => {
  it.each([
    { ...pending, reviewed_at: pending.updated_at },
    { ...pending, final_content: content },
    { ...pending, is_teacher_revised: true },
    { ...approved(), is_teacher_revised: true },
    { ...approved(), reviewed_at: null },
    { ...rejected, final_content: content },
    { ...rejected, reviewed_at: "bad timestamp" },
  ])("rejects contradictory saved lifecycle shapes %#", (wire) => {
    expect(parseTeacherRecommendation(wire)).toBeNull();
  });
  it("accepts backend code-point limits and rejects invalid list content", () => {
    expect(parseRecommendationContent({ ...content, summary: "🙂".repeat(400) })).not.toBeNull();
    expect(parseRecommendationContent({ ...content, recommended_actions: ["\u0085"] })).toBeNull();
    expect(parseRecommendationContent({ ...content, recommended_actions: ["a".repeat(201)] })).toBeNull();
  });
});

describe("confirmation focus during lifecycle revalidation", () => {
  it.each([
    ["Review & approve", "Confirm approve"],
    ["Review rejection", "Confirm reject"],
  ])("returns focus from %s to Cancel when its terminal action is removed", async (open, action) => {
    const { rerender } = render(panel());
    fireEvent.click(await findButton(open));
    button(action).focus();
    rerender(panel(false));
    expect(screen.queryByRole("button", { name: action })).not.toBeInTheDocument();
    expect(button("Cancel")).toHaveFocus();
    rerender(panel());
    expect(button("Cancel")).toHaveFocus();
    expect(button(action)).toBeEnabled();
    expect(approve).not.toHaveBeenCalled();
    expect(reject).not.toHaveBeenCalled();
  });

  it.each(["Cancel", "Back to results"])("retains focus already on %s", async (name) => {
    const view = (allowed: boolean) => <>
      <Link href="/workspace/assessments/assign/2/results">Back to results</Link>
      {panel(allowed)}
    </>;
    const { rerender } = render(view(true));
    await openApproval();
    const target = screen.getByRole(name === "Cancel" ? "button" : "link", { name });
    target.focus();
    rerender(view(false));
    expect(target).toHaveFocus();
    expect(screen.getByRole("heading", { name: "Confirm approval" })).toBeVisible();
  });
});
