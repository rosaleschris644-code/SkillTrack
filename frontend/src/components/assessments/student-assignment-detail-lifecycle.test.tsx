import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadDetail: vi.fn(),
  loadResult: vi.fn(),
}));

vi.mock("@/lib/assessments/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/assessments/client")>();
  return {
    ...actual,
    loadAssignedAssessmentDetail: (...args: unknown[]) => mocks.loadDetail(...args),
    loadAssignedAssessmentResult: (...args: unknown[]) => mocks.loadResult(...args),
  };
});
vi.mock("@/components/assessments/student-assessment-take-form", () => ({
  StudentAssessmentTakeForm: () => <div>Take form rendered</div>,
}));
vi.mock("@/components/assessments/student-assessment-result", () => ({
  StudentAssessmentResult: () => <div>Result rendered</div>,
}));
vi.mock("@/components/assessments/student-recommendation-panel", () => ({
  StudentRecommendationPanel: () => <div>Recommendation rendered</div>,
}));

import { StudentAssignmentDetailPage } from "@/components/assessments/student-assignment-detail-page";

const detail = (status: "PUBLISHED" | "CLOSED" | "ARCHIVED") => ({
  id: 9,
  title: "Lifecycle quiz",
  description: "",
  instructions: "",
  status,
  duration_minutes: null,
  total_points: 0,
  questions: [],
});

const notSubmittedResult = {
  ok: false as const,
  status: 404,
  error: {
    code: "submission.not_found",
    detail: "This assessment has not been submitted yet.",
  },
};

const scoredResult = {
  id: 1,
  assignment_id: 4,
  assessment_id: 9,
  assessment_title: "Lifecycle quiz",
  status: "SCORED",
  submitted_at: "2026-09-21T00:00:00Z",
  earned_points: 1,
  total_points: 1,
  percentage: 100,
  skill_breakdown: [],
};

beforeEach(() => {
  mocks.loadDetail.mockReset();
  mocks.loadResult.mockReset();
  mocks.loadResult.mockResolvedValue(notSubmittedResult);
});

describe("StudentAssignmentDetailPage lifecycle gate", () => {
  it("renders the take form only while the assessment is published", async () => {
    mocks.loadDetail.mockResolvedValueOnce({ ok: true, status: 200, data: detail("PUBLISHED") });
    render(<StudentAssignmentDetailPage assignmentId="4" />);
    expect(await screen.findByText("Take form rendered")).toBeInTheDocument();
  });

  it("shows a stable closed state without take form or retry", async () => {
    mocks.loadDetail.mockResolvedValueOnce({ ok: true, status: 200, data: detail("CLOSED") });
    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(await screen.findByRole("heading", { name: "Assessment closed" })).toBeInTheDocument();
    expect(screen.getByText(/can no longer be started or submitted/i)).toBeInTheDocument();
    expect(screen.getByText(/closed and no longer accepts submissions/i)).toBeInTheDocument();
    expect(screen.queryByText("Take form rendered")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /try again/i })).not.toBeInTheDocument();
  });

  it("keeps an existing result visible despite scheduling denial", async () => {
    mocks.loadResult.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: scoredResult,
    });
    mocks.loadDetail.mockResolvedValueOnce({
      ok: false,
      status: 403,
      error: {
        code: "assignment.deadline_passed",
        detail: "The deadline for this assessment has passed.",
      },
    });
    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(await screen.findByText("Result rendered")).toBeInTheDocument();
    expect(screen.getByText("Recommendation rendered")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Assessment closed" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Deadline passed" })).not.toBeInTheDocument();
  });

  it.each(["CLOSED", "ARCHIVED"] as const)(
    "keeps a submitted %s assessment available as a historical result",
    async (status) => {
      mocks.loadResult.mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: scoredResult,
      });
      mocks.loadDetail.mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: detail(status),
      });

      render(<StudentAssignmentDetailPage assignmentId="4" />);

      expect(await screen.findByText("Result rendered")).toBeInTheDocument();
      expect(screen.getByText("Recommendation rendered")).toBeInTheDocument();
      expect(screen.queryByText("Take form rendered")).not.toBeInTheDocument();
      expect(
        screen.queryByRole("heading", {
          name: status === "CLOSED" ? "Assessment closed" : "Assessment archived",
        }),
      ).not.toBeInTheDocument();
    },
  );

  it("shows a safe archived state for an unsubmitted direct detail URL", async () => {
    mocks.loadDetail.mockResolvedValueOnce({ ok: true, status: 200, data: detail("ARCHIVED") });
    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(await screen.findByRole("heading", { name: "Assessment archived" })).toBeInTheDocument();
    expect(screen.getByText(/archived and can no longer be started or submitted/i)).toBeInTheDocument();
    expect(screen.queryByText("Take form rendered")).not.toBeInTheDocument();
    screen
      .getAllByRole("link", { name: /back to assigned assessments/i })
      .forEach((link) => expect(link).toHaveAttribute("href", "/workspace/assigned"));
  });

  it.each([
    [
      "assignment.not_open",
      "Not available yet",
      "This assessment is not available yet. Try again after it opens.",
    ],
    [
      "assignment.deadline_passed",
      "Deadline passed",
      "The deadline for this assessment has passed. You can no longer submit answers.",
    ],
  ])(
    "shows the safe scheduling state for %s",
    async (code, heading, message) => {
      mocks.loadDetail.mockResolvedValueOnce({
        ok: false,
        status: 403,
        error: { code, detail: "Safe transport detail is not rendered." },
      });

      render(<StudentAssignmentDetailPage assignmentId="4" />);

      expect(
        await screen.findByRole("heading", { name: heading }),
      ).toBeInTheDocument();
      expect(screen.getByText(message)).toBeInTheDocument();
      expect(screen.queryByText("Take form rendered")).not.toBeInTheDocument();
      screen
        .getAllByRole("link", { name: /back to assigned assessments/i })
        .forEach((link) =>
          expect(link).toHaveAttribute("href", "/workspace/assigned"),
        );
      expect(
        screen.getByRole("button", { name: "Try again" }),
      ).toBeInTheDocument();
      expect(
        screen.queryByText("Safe transport detail is not rendered."),
      ).not.toBeInTheDocument();
    },
  );

  it("keeps an unrelated 403 on the generic authorization path", async () => {
    mocks.loadDetail.mockResolvedValueOnce({
      ok: false,
      status: 403,
      error: { code: "permission.denied", detail: "Private backend policy." },
    });

    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(
      await screen.findByRole("heading", { name: "Assessment unavailable" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Assigned assessments are available only to students."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Private backend policy.")).not.toBeInTheDocument();
    expect(screen.queryByText("Take form rendered")).not.toBeInTheDocument();
  });

  it("does not treat a scheduling code on the wrong HTTP status as scheduling denial", async () => {
    mocks.loadDetail.mockResolvedValueOnce({
      ok: false,
      status: 404,
      error: {
        code: "assignment.not_open",
        detail: "This assessment is not available yet.",
      },
    });

    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(
      await screen.findByRole("heading", { name: "Assessment unavailable" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("This assessment is unavailable or was not assigned to you."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Not available yet" }),
    ).not.toBeInTheDocument();
  });

  it.each([
    [401, "Your session has expired. Sign in again."],
    [
      503,
      "SkillTrack is temporarily unavailable. Please try again.",
    ],
    [502, "We could not load this assessment. Please try again."],
  ])("preserves safe detail failure handling for HTTP %s", async (status, message) => {
    mocks.loadDetail.mockResolvedValueOnce({ ok: false, status, error: null });

    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByText("Take form rendered")).not.toBeInTheDocument();
  });

  it("preserves generic network failure handling", async () => {
    mocks.loadDetail.mockRejectedValueOnce(new Error("Private network detail"));

    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(
      await screen.findByText("We could not load this assessment. Please try again."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Private network detail")).not.toBeInTheDocument();
  });

  it("preserves loading feedback while parallel requests are pending", () => {
    mocks.loadDetail.mockReturnValueOnce(new Promise(() => undefined));
    mocks.loadResult.mockReturnValueOnce(new Promise(() => undefined));

    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(screen.getByRole("status")).toHaveTextContent("Loading assessment.");
  });

  it("can retry successfully after the assignment opens", async () => {
    mocks.loadDetail
      .mockResolvedValueOnce({
        ok: false,
        status: 403,
        error: {
          code: "assignment.not_open",
          detail: "This assessment is not available yet.",
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: detail("PUBLISHED"),
      });

    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(
      await screen.findByRole("heading", { name: "Not available yet" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(screen.getByRole("status")).toHaveTextContent("Loading assessment.");
    expect(await screen.findByText("Take form rendered")).toBeInTheDocument();
    expect(mocks.loadDetail).toHaveBeenCalledTimes(2);
    expect(mocks.loadResult).toHaveBeenCalledTimes(2);
  });
});
