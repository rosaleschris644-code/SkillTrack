import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadAssignedAssessments: vi.fn(),
}));

vi.mock("@/lib/assessments/client", () => ({
  loadAssignedAssessments: (...args: unknown[]) =>
    mocks.loadAssignedAssessments(...args),
}));

import { StudentDashboardSummaryPanel } from "@/components/workspace/student-dashboard-summary";

beforeEach(() => mocks.loadAssignedAssessments.mockReset());

describe("StudentDashboardSummaryPanel actions", () => {
  it("keeps live metrics without repeating the assigned-assessment action", async () => {
    mocks.loadAssignedAssessments.mockResolvedValue({
      ok: true,
      status: 200,
      data: [
        {
          id: 1,
          assessment_id: 11,
          assessment_title: "Fractions Quiz",
          assessment_status: "PUBLISHED",
          assigned_at: "2026-09-21T00:00:00Z",
          is_submitted: false,
        },
        {
          id: 2,
          assessment_id: 12,
          assessment_title: "Reading Check",
          assessment_status: "CLOSED",
          assigned_at: "2026-09-22T00:00:00Z",
          is_submitted: true,
        },
      ],
    });

    render(<StudentDashboardSummaryPanel />);

    expect(await screen.findByText("Assigned to you")).toBeInTheDocument();
    expect(screen.getByText("Not submitted")).toBeInTheDocument();
    expect(screen.getByText("Not submitted").closest("div")).toHaveAttribute(
      "data-attention-metric",
      "true",
    );
    expect(screen.getByText("Submitted")).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "View assigned assessments" }),
    ).not.toBeInTheDocument();
  });

  it("keeps the empty guidance without a redundant destination action", async () => {
    mocks.loadAssignedAssessments.mockResolvedValue({
      ok: true,
      status: 200,
      data: [],
    });

    render(<StudentDashboardSummaryPanel />);

    expect(
      await screen.findByText("No assessments assigned yet."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "View assigned assessments" }),
    ).not.toBeInTheDocument();
  });
});
