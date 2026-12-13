import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/assessments/student-assignment-list", () => ({
  StudentAssignmentList: ({ renderHeader }: { renderHeader: (count: number) => React.ReactNode }) => (
    <>{renderHeader(12)}<div>Assigned assessment list content</div></>
  ),
}));

import { StudentAssignmentListPage } from "@/components/assessments/student-assignment-list-page";

describe("StudentAssignmentListPage", () => {
  it("uses a compact page introduction and links back to the dashboard", () => {
    render(<StudentAssignmentListPage />);

    const heading = screen.getByRole("heading", {
      name: "Your assigned assessments",
    });
    expect(heading.closest("header")).toContainElement(screen.getByText("12 assessments"));
    expect(
      screen.getByText(
        "Complete assigned assessments and review submitted results.",
      ),
    ).toBeInTheDocument();
    const back = screen.getByRole("link", { name: "Back to dashboard" });
    expect(back).toHaveAttribute("href", "/workspace");
    expect(back).toHaveClass("border-input", "bg-control");
    expect(heading.closest("header")).toContainElement(back);
    expect(heading).toHaveClass("text-page-heading");
    expect(screen.queryByText("Assigned assessments")).not.toBeInTheDocument();
    expect(screen.getByText("Assigned assessment list content")).toBeInTheDocument();
  });
});
