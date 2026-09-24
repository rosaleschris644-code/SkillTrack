import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  approveRecommendation: vi.fn(),
  approveRecommendationWithEdits: vi.fn(),
  generateRecommendation: vi.fn(),
  loadTeacherRecommendation: vi.fn(),
  rejectRecommendation: vi.fn(),
}));

vi.mock("@/lib/assessments/client", () => ({
  approveRecommendation: (...args: unknown[]) => mocks.approveRecommendation(...args),
  approveRecommendationWithEdits: (...args: unknown[]) =>
    mocks.approveRecommendationWithEdits(...args),
  generateRecommendation: (...args: unknown[]) => mocks.generateRecommendation(...args),
  loadTeacherRecommendation: (...args: unknown[]) =>
    mocks.loadTeacherRecommendation(...args),
  rejectRecommendation: (...args: unknown[]) => mocks.rejectRecommendation(...args),
}));

import { TeacherRecommendationPanel } from "@/components/assessments/teacher-recommendation-panel";
import type { TeacherRecommendation } from "@/lib/assessments/types";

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

function renderPanel() {
  return render(<TeacherRecommendationPanel assessmentId={2} assignmentId={3} />);
}

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset());
  mocks.loadTeacherRecommendation.mockResolvedValue({
    ok: true,
    status: 200,
    data: pendingRecommendation,
  });
});

describe("TeacherRecommendationPanel review semantics", () => {
  it("uses clear review wording and preserves generated content for review", async () => {
    renderPanel();

    expect(
      await screen.findByRole("heading", { name: "Recommendation review" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Needs teacher review")).toBeInTheDocument();
    expect(screen.getByText(/Generated with Gemini/i)).toBeInTheDocument();
    expect(screen.getByText(content.summary)).toBeInTheDocument();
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
