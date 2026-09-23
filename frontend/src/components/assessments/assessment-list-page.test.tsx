import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/assessments/assessment-list", () => ({
  AssessmentList: () => <div>Assessment list content</div>,
}));

import { AssessmentListPage } from "@/components/assessments/assessment-list-page";

describe("AssessmentListPage", () => {
  it("uses assessment-wide lifecycle terminology", () => {
    render(<AssessmentListPage />);

    expect(
      screen.getByRole("heading", { name: "Assessments" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Create assessments, manage published assignments, and review closed or archived results.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText("Assessment Drafts")).not.toBeInTheDocument();
  });
});
