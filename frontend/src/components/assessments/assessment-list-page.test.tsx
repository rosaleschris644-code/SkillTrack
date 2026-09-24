import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/assessments/assessment-list", () => ({
  AssessmentList: () => <div>Assessment list content</div>,
}));

import { AssessmentListPage } from "@/components/assessments/assessment-list-page";

describe("AssessmentListPage", () => {
  it("uses a compact assessment header with the existing routes", () => {
    render(<AssessmentListPage />);

    expect(
      screen.getByRole("heading", { name: "Assessments" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Create, assign, and review assessments.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to dashboard" })).toHaveAttribute(
      "href",
      "/workspace",
    );
    expect(screen.getByRole("link", { name: "Create assessment" })).toHaveAttribute(
      "href",
      "/workspace/assessments/new",
    );
    expect(screen.getByRole("link", { name: "Manage assignments" })).toHaveAttribute(
      "href",
      "/workspace/assessments/assign",
    );
    expect(screen.queryByText("Assessment Drafts")).not.toBeInTheDocument();
    expect(screen.queryByText("Assessment authoring")).not.toBeInTheDocument();
  });
});
