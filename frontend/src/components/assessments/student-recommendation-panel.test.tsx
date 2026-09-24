import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockLoadStudentRecommendation = vi.fn();

vi.mock("@/lib/assessments/client", () => ({
  loadStudentRecommendation: (...args: unknown[]) =>
    mockLoadStudentRecommendation(...args),
}));

import { StudentRecommendationPanel } from "@/components/assessments/student-recommendation-panel";

beforeEach(() => mockLoadStudentRecommendation.mockReset());

describe("StudentRecommendationPanel", () => {
  it("shows Teacher-approved recommendation content when available", async () => {
    mockLoadStudentRecommendation.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        content: {
          summary: "Practise identifying evidence.",
          strengths: ["Clear claim"],
          focus_areas: ["Use more evidence"],
          recommended_actions: ["Annotate one paragraph"],
        },
        is_teacher_revised: false,
      },
    });
    render(<StudentRecommendationPanel assignmentId={4} />);

    expect(
      await screen.findByRole("heading", { name: "Teacher recommendation" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Teacher reviewed")).toBeInTheDocument();
    expect(screen.getByText("Practise identifying evidence.")).toBeInTheDocument();
  });

  it("does not expose a recommendation when no approved recommendation is available", async () => {
    mockLoadStudentRecommendation.mockResolvedValue({
      ok: false,
      status: 404,
      error: null,
    });
    render(<StudentRecommendationPanel assignmentId={4} />);

    await waitFor(() => expect(mockLoadStudentRecommendation).toHaveBeenCalled());
    expect(
      screen.queryByRole("heading", { name: "Teacher recommendation" }),
    ).not.toBeInTheDocument();
  });
});
