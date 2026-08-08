import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const mockLoadDetail = vi.fn();

vi.mock("@/lib/parent-portal/client", () => ({
  loadParentReportRequestDetail: (...args: unknown[]) =>
    mockLoadDetail(...args),
}));

import { ParentReportDetailPage } from "@/components/parent-portal/parent-report-detail-page";

const STUDENT = {
  id: 2,
  username: "student.user",
  first_name: "Sam",
  last_name: "Student",
};

const BASE_DETAIL = {
  id: 41,
  submission_id: 17,
  assessment_id: 5,
  assessment_title: "Fractions Quiz",
  submitted_at: "2026-01-01T00:00:00Z",
  created_at: "2026-01-02T00:00:00Z",
  reviewed_at: null,
};

beforeEach(() => {
  mockLoadDetail.mockReset();
});

describe("ParentReportDetailPage", () => {
  it("shows only status for a PENDING request, never report contents", async () => {
    mockLoadDetail.mockResolvedValue({
      ok: true,
      status: 200,
      data: { ...BASE_DETAIL, status: "PENDING", report: null },
    });

    render(<ParentReportDetailPage requestId="41" />);

    expect(await screen.findByText("Pending")).toBeInTheDocument();
    expect(screen.queryByText(/skill breakdown/i)).not.toBeInTheDocument();
    expect(screen.queryByText("8")).not.toBeInTheDocument();
  });

  it("shows only status for a REJECTED request, never report contents", async () => {
    mockLoadDetail.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        ...BASE_DETAIL,
        status: "REJECTED",
        reviewed_at: "2026-01-03T00:00:00Z",
        report: null,
      },
    });

    render(<ParentReportDetailPage requestId="41" />);

    expect(await screen.findByText("Rejected")).toBeInTheDocument();
    expect(screen.queryByText(/skill breakdown/i)).not.toBeInTheDocument();
  });

  it("renders the full approved report: learner, score, skill breakdown, recommendation", async () => {
    mockLoadDetail.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        ...BASE_DETAIL,
        status: "APPROVED",
        reviewed_at: "2026-01-03T00:00:00Z",
        report: {
          learner: STUDENT,
          assessment_title: "Fractions Quiz",
          submitted_at: "2026-01-01T00:00:00Z",
          earned_points: 8,
          total_points: 10,
          percentage: 80,
          skill_breakdown: [
            {
              skill_id: 1,
              skill_name: "Fractions",
              earned: 8,
              possible: 10,
              percentage: 80,
              level: "Developing",
            },
          ],
          recommendation: {
            content: {
              summary: "Solid performance overall.",
              strengths: ["Addition"],
              focus_areas: ["Subtraction"],
              recommended_actions: ["Practice subtraction word problems."],
            },
            is_teacher_revised: true,
          },
        },
      },
    });

    render(<ParentReportDetailPage requestId="41" />);

    expect(await screen.findByText("Sam Student")).toBeInTheDocument();
    expect(screen.getByText("8")).toBeInTheDocument();
    expect(screen.getByText("10")).toBeInTheDocument();
    expect(screen.getByText("80%")).toBeInTheDocument();
    expect(screen.getByText("Fractions")).toBeInTheDocument();
    expect(
      screen.getByText("Solid performance overall."),
    ).toBeInTheDocument();
    expect(screen.getByText("Teacher revised")).toBeInTheDocument();
  });

  it("renders no recommendation section when none is approved", async () => {
    mockLoadDetail.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        ...BASE_DETAIL,
        status: "APPROVED",
        reviewed_at: "2026-01-03T00:00:00Z",
        report: {
          learner: STUDENT,
          assessment_title: "Fractions Quiz",
          submitted_at: "2026-01-01T00:00:00Z",
          earned_points: 8,
          total_points: 10,
          percentage: 80,
          skill_breakdown: [],
          recommendation: null,
        },
      },
    });

    render(<ParentReportDetailPage requestId="41" />);

    expect(await screen.findByText("Sam Student")).toBeInTheDocument();
    expect(
      screen.queryByText(/teacher recommendation/i),
    ).not.toBeInTheDocument();
  });

  it("shows an error state for a failed load", async () => {
    mockLoadDetail.mockResolvedValue({ ok: false, status: 404, error: null });

    render(<ParentReportDetailPage requestId="41" />);

    expect(
      await screen.findByText(
        "This report request is unavailable or does not belong to you.",
      ),
    ).toBeInTheDocument();
  });
});
