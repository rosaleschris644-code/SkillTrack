import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/assessments/student-assignment-list", () => ({
  StudentAssignmentList: () => <div>Assigned assessment list content</div>,
}));

import { StudentAssignmentListPage } from "@/components/assessments/student-assignment-list-page";

describe("StudentAssignmentListPage", () => {
  it("uses a compact page introduction and links back to the dashboard", () => {
    render(<StudentAssignmentListPage />);

    const heading = screen.getByRole("heading", {
      name: "Your assigned assessments",
    });
    expect(heading.closest("section")).toHaveClass("border-b", "py-5");
    expect(
      screen.getByText(
        "Complete assigned assessments and review submitted results.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to dashboard" }),
    ).toHaveAttribute("href", "/workspace");
    expect(screen.queryByText("Assigned assessments")).not.toBeInTheDocument();
    expect(screen.getByText("Assigned assessment list content")).toBeInTheDocument();
  });
});
