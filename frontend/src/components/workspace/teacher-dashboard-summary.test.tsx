import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadTeacherDashboardSummary: vi.fn(),
}));

vi.mock("@/lib/assessments/client", () => ({
  loadTeacherDashboardSummary: (...args: unknown[]) =>
    mocks.loadTeacherDashboardSummary(...args),
}));

import { TeacherDashboardSummaryPanel } from "@/components/workspace/teacher-dashboard-summary";

beforeEach(() => mocks.loadTeacherDashboardSummary.mockReset());

describe("TeacherDashboardSummaryPanel actions", () => {
  it("keeps metrics without repeating the primary Assessments action", async () => {
    mocks.loadTeacherDashboardSummary.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        assessments_total: 3,
        assessments_draft: 1,
        assessments_published: 2,
        assignments_total: 8,
        submissions_total: 5,
        recommendations_pending: 2,
      },
    });

    render(<TeacherDashboardSummaryPanel />);

    expect(await screen.findByText("Assessments")).toBeInTheDocument();
    expect(screen.getByText("1 draft, 2 published")).toBeInTheDocument();
    expect(screen.getByText("Students assigned")).toBeInTheDocument();
    expect(screen.getByText("Submitted results")).toBeInTheDocument();
    expect(screen.getByText("Recommendations awaiting review")).toBeInTheDocument();
    expect(screen.getByText("Recommendations awaiting review").closest("div")).toHaveAttribute(
      "data-attention-metric",
      "true",
    );
    expect(
      screen.queryByRole("link", { name: "Open assessments" }),
    ).not.toBeInTheDocument();
  });

  it("retains the contextual Assessments action in the empty state", async () => {
    mocks.loadTeacherDashboardSummary.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        assessments_total: 0,
        assessments_draft: 0,
        assessments_published: 0,
        assignments_total: 0,
        submissions_total: 0,
        recommendations_pending: 0,
      },
    });

    render(<TeacherDashboardSummaryPanel />);

    expect(await screen.findByText("No assessments yet.")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Open assessments" }),
    ).toHaveAttribute("href", "/workspace/assessments");
  });
});
