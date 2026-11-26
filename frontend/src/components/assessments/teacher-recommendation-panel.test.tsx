import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  approveRecommendation: vi.fn(),
  approveRecommendationWithEdits: vi.fn(),
  approveSubmissionRecommendation: vi.fn(),
  approveSubmissionRecommendationWithEdits: vi.fn(),
  generateRecommendation: vi.fn(),
  generateSubmissionRecommendation: vi.fn(),
  loadTeacherRecommendation: vi.fn(),
  loadTeacherSubmissionRecommendation: vi.fn(),
  regenerateTeacherRecommendation: vi.fn(),
  rejectRecommendation: vi.fn(),
  rejectSubmissionRecommendation: vi.fn(),
}));

vi.mock("@/lib/assessments/client", () => ({
  approveRecommendation: (...args: unknown[]) => mocks.approveRecommendation(...args),
  approveRecommendationWithEdits: (...args: unknown[]) =>
    mocks.approveRecommendationWithEdits(...args),
  approveSubmissionRecommendation: (...args: unknown[]) =>
    mocks.approveSubmissionRecommendation(...args),
  approveSubmissionRecommendationWithEdits: (...args: unknown[]) =>
    mocks.approveSubmissionRecommendationWithEdits(...args),
  generateRecommendation: (...args: unknown[]) => mocks.generateRecommendation(...args),
  generateSubmissionRecommendation: (...args: unknown[]) =>
    mocks.generateSubmissionRecommendation(...args),
  loadTeacherRecommendation: (...args: unknown[]) =>
    mocks.loadTeacherRecommendation(...args),
  loadTeacherSubmissionRecommendation: (...args: unknown[]) =>
    mocks.loadTeacherSubmissionRecommendation(...args),
  regenerateTeacherRecommendation: (...args: unknown[]) =>
    mocks.regenerateTeacherRecommendation(...args),
  rejectRecommendation: (...args: unknown[]) => mocks.rejectRecommendation(...args),
  rejectSubmissionRecommendation: (...args: unknown[]) =>
    mocks.rejectSubmissionRecommendation(...args),
}));

import { TeacherRecommendationPanel } from "@/components/assessments/teacher-recommendation-panel";
import type { TeacherRecommendation } from "@/lib/assessments/types";
import { parseTeacherRecommendation } from "@/lib/assessments/types";

const content = {
  summary: "Practise identifying evidence.",
  strengths: ["Clear claim"],
  focus_areas: ["Use more evidence"],
  recommended_actions: ["Annotate one paragraph"],
};

const pendingRecommendation: TeacherRecommendation = {
  id: 4,
  status: "PENDING_TEACHER_REVIEW",
  source: "GEMINI",
  generated_content: content,
  final_content: null,
  is_teacher_revised: false,
  reviewed_at: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

function renderPanel({ submissionId }: { submissionId?: number } = {}) {
  return render(
    <TeacherRecommendationPanel
      mutationsAllowed
      assessmentId={2}
      {...(submissionId ? { submissionId } : { assignmentId: 3 })}
    />,
  );
}

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset());
  mocks.loadTeacherRecommendation.mockResolvedValue({
    ok: true,
    status: 200,
    data: pendingRecommendation,
  });
  mocks.loadTeacherSubmissionRecommendation.mockResolvedValue({
    ok: false,
    status: 404,
    error: null,
  });
});

describe("TeacherRecommendationPanel review semantics", () => {
  it.each([undefined, 7])("regenerates a pending draft without approving it (submission %s)", async (submissionId) => {
    const initial = { ok: true, status: 200, data: pendingRecommendation };
    mocks.loadTeacherSubmissionRecommendation.mockResolvedValue(initial);
    const replacement = {
      ...pendingRecommendation, source: "RULE_BASED",
      updated_at: "2026-01-02T00:00:00Z",
      generated_content: { ...content, summary: "Review new practice examples." },
    };
    let finish!: (value: unknown) => void;
    mocks.regenerateTeacherRecommendation.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    renderPanel({ submissionId });

    const regenerate = await screen.findByRole("button", { name: "Regenerate" });
    fireEvent.click(regenerate);
    fireEvent.click(regenerate);
    expect(mocks.regenerateTeacherRecommendation).toHaveBeenCalledExactlyOnceWith(
      2, submissionId ? { submissionId } : { assignmentId: 3 }, expect.any(AbortSignal),
    );
    expect(screen.getByText(content.summary)).toBeInTheDocument();
    expect(screen.getByText(/Regenerating recommendation/)).toBeInTheDocument();
    for (const name of ["Approve", "Edit before approving", "Reject", "Regenerate"]) {
      expect(screen.getByRole("button", { name })).toBeDisabled();
    }

    await act(async () => finish({ ok: true, status: 200, data: replacement }));
    expect(screen.getByText(replacement.generated_content.summary)).toBeInTheDocument();
    expect(screen.getByText(/Recommendation regenerated/)).toBeInTheDocument();
    expect(screen.getByText(/Generated with Rule-based fallback/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Approve" })).toBeEnabled();
    expect(mocks.approveRecommendation).not.toHaveBeenCalled();
    expect(mocks.approveSubmissionRecommendation).not.toHaveBeenCalled();
  });

  it("warns before replacing edits and preserves them when regeneration fails", async () => {
    mocks.regenerateTeacherRecommendation.mockResolvedValue({ ok: false, status: 503, error: null });
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: "Edit before approving" }));
    fireEvent.change(screen.getByLabelText("Summary"), { target: { value: "Unsaved teacher edits." } });
    fireEvent.click(screen.getByRole("button", { name: "Regenerate" }));
    expect(screen.getByText(/replace your unsaved edits/)).toBeInTheDocument();
    expect(mocks.regenerateTeacherRecommendation).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(screen.getByLabelText("Summary")).toHaveValue("Unsaved teacher edits.");
    fireEvent.click(screen.getByRole("button", { name: "Regenerate" }));
    fireEvent.click(screen.getByRole("button", { name: "Regenerate and replace edits" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Your current draft is still shown.");
    expect(screen.getByLabelText("Summary")).toHaveValue("Unsaved teacher edits.");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByText(content.summary)).toBeInTheDocument();
  });

  it.each(["edit", "reject"])("removes an open %s workflow when lifecycle permission is revoked", async (mode) => {
    const view = renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: mode === "edit" ? "Edit before approving" : "Reject" }));
    expect(screen.getByRole("button", { name: mode === "edit" ? "Save edits and approve" : "Confirm reject" })).toBeInTheDocument();

    view.rerender(<TeacherRecommendationPanel assessmentId={2} assignmentId={3} mutationsAllowed={false} />);

    expect(screen.getByText(content.summary)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /approve|reject|edit|regenerate/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Summary")).not.toBeInTheDocument();
    expect(mocks.approveRecommendationWithEdits).not.toHaveBeenCalled();
    expect(mocks.rejectRecommendation).not.toHaveBeenCalled();
  });
  it.each([ ["GROQ", "Groq"], ["CEREBRAS", "Cerebras"], ["CLOUDFLARE", "Cloudflare"] ] as const)(
    "parses %s and preserves explicit Teacher review with accurate attribution",
    async (source, label) => {
      const recommendation = { ...pendingRecommendation, source };
      expect(parseTeacherRecommendation(recommendation)).toEqual(recommendation);
      mocks.loadTeacherRecommendation.mockResolvedValue({ ok: true, status: 200, data: recommendation });
      renderPanel();
      expect(await screen.findByText(new RegExp(`Generated with ${label}`))).toBeInTheDocument();
      expect(screen.getByText("Needs teacher review")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Approve" })).toBeEnabled();
      expect(mocks.approveRecommendation).not.toHaveBeenCalled();
      expect(mocks.approveRecommendationWithEdits).not.toHaveBeenCalled();
    },
  );
  it("uses clear review wording and preserves generated content for review", async () => {
    renderPanel();

    expect(
      await screen.findByRole("heading", { name: "Recommendation review" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Needs teacher review")).toBeInTheDocument();
    expect(screen.getByText(/Generated with Gemini/i)).toBeInTheDocument();
    expect(screen.getByText(content.summary)).toBeInTheDocument();
    expect(mocks.loadTeacherRecommendation).toHaveBeenCalledWith(
      2,
      3,
      expect.any(AbortSignal),
    );
  });

  it("uses submission-specific recommendation routes for an exact attempt", async () => {
    mocks.generateSubmissionRecommendation.mockResolvedValue({
      ok: true,
      status: 201,
      data: pendingRecommendation,
    });
    renderPanel({ submissionId: 9 });

    fireEvent.click(await screen.findByRole("button", { name: "Generate recommendation" }));

    await waitFor(() =>
      expect(mocks.generateSubmissionRecommendation).toHaveBeenCalledWith(
        2,
        9,
        expect.any(AbortSignal),
      ),
    );
    expect(mocks.generateRecommendation).not.toHaveBeenCalled();
  });

  it("keeps rejection confirmation inline and allows cancellation", async () => {
    renderPanel();

    fireEvent.click(await screen.findByRole("button", { name: "Reject" }));
    const confirmation = screen.getByRole("group", {
      name: "Confirm rejection",
    });
    expect(confirmation).toHaveTextContent("This cannot be undone.");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("group", { name: "Confirm rejection" })).not.toBeInTheDocument();
    expect(mocks.rejectRecommendation).not.toHaveBeenCalled();
  });

  it("keeps the recommendation pending and shows the existing safe error after a rejected request fails", async () => {
    mocks.rejectRecommendation.mockResolvedValue({
      ok: false,
      status: 400,
      error: {
        code: "recommendation.invalid_content",
        detail: "The recommendation can no longer be rejected.",
      },
    });
    renderPanel();

    fireEvent.click(await screen.findByRole("button", { name: "Reject" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm reject" }));

    expect(
      await screen.findByRole("alert"),
    ).toHaveTextContent("The recommendation can no longer be rejected.");
    expect(screen.getByText("Needs teacher review")).toBeInTheDocument();
    expect(mocks.rejectRecommendation).toHaveBeenCalledTimes(1);
  });

  it("keeps approval single-dispatch while the existing request is pending", async () => {
    mocks.approveRecommendation.mockImplementation(
      () => new Promise(() => undefined),
    );
    renderPanel();

    const approve = await screen.findByRole("button", { name: "Approve" });
    fireEvent.click(approve);
    fireEvent.click(approve);

    expect(mocks.approveRecommendation).toHaveBeenCalledTimes(1);
    expect(approve).toBeDisabled();
  });

  it("shows a bounded review-specific message when submission approval is unavailable", async () => {
    mocks.loadTeacherSubmissionRecommendation.mockResolvedValue({
      ok: true,
      status: 200,
      data: pendingRecommendation,
    });
    mocks.approveSubmissionRecommendation.mockResolvedValue({
      ok: false,
      status: 503,
      error: null,
    });
    renderPanel({ submissionId: 9 });

    fireEvent.click(await screen.findByRole("button", { name: "Approve" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We could not save this recommendation review because SkillTrack is temporarily unavailable. Please try again.",
    );
    expect(screen.getByText("Needs teacher review")).toBeInTheDocument();
    expect(mocks.approveSubmissionRecommendation).toHaveBeenCalledTimes(1);
  });

  it("retains optional editing before sending the existing approval request", async () => {
    mocks.approveRecommendationWithEdits.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        ...pendingRecommendation,
        status: "APPROVED",
        final_content: content,
        reviewed_at: "2026-01-02T00:00:00Z",
      },
    });
    renderPanel();

    fireEvent.click(
      await screen.findByRole("button", { name: "Edit before approving" }),
    );
    fireEvent.change(screen.getByLabelText("Summary"), {
      target: { value: "Revised recommendation." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save edits and approve" }));

    await waitFor(() =>
      expect(mocks.approveRecommendationWithEdits).toHaveBeenCalledWith(
        2,
        3,
        expect.objectContaining({ summary: "Revised recommendation." }),
        expect.any(AbortSignal),
      ),
    );
  });

  it("keeps approved recommendations readable", async () => {
    mocks.loadTeacherRecommendation.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        ...pendingRecommendation,
        status: "APPROVED",
        final_content: content,
        reviewed_at: "2026-01-02T00:00:00Z",
      },
    });
    renderPanel();

    expect(await screen.findByText("Teacher reviewed")).toBeInTheDocument();
    expect(screen.getByText(content.summary)).toBeInTheDocument();
    expect(screen.getByText("Recommended actions")).toBeInTheDocument();
  });
});
