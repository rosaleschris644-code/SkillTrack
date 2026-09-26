import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/components/academics/school-years-page", () => ({
  SchoolYearsPage: () => <p>School Years panel content</p>,
}));
vi.mock("@/components/academics/sections-section", () => ({
  SectionsSection: () => <p>Sections panel content</p>,
}));
vi.mock("@/components/academics/teaching-classes-section", () => ({
  TeachingClassesSection: () => <p>Classes panel content</p>,
}));
vi.mock("@/components/academics/teacher-class-assignments-section", () => ({
  TeacherClassAssignmentsSection: () => (
    <p>Teacher Assignments panel content</p>
  ),
}));
vi.mock("@/components/academics/student-enrollments-section", () => ({
  StudentEnrollmentsSection: () => <p>Student Roster panel content</p>,
}));

import { SchoolSetupPage } from "@/components/academics/school-setup-page";

describe("SchoolSetupPage", () => {
  it("renders one shared heading with School Years selected by default", () => {
    render(<SchoolSetupPage />);

    expect(
      screen.getAllByRole("heading", { name: "School Setup", level: 1 }),
    ).toHaveLength(1);
    expect(screen.getByRole("tab", { name: "School Years" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByText("School Years panel content")).toBeVisible();
  });

  it("uses a compact introduction and links back to the dashboard", () => {
    render(<SchoolSetupPage />);

    const heading = screen.getByRole("heading", { name: "School Setup" });
    expect(heading).toHaveClass("text-2xl", "sm:text-3xl");
    expect(heading.closest("section")).toHaveClass(
      "px-5",
      "py-5",
      "sm:px-6",
      "sm:py-6",
    );
    expect(
      screen.getByText(/Manage school years, sections, classes/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to dashboard" }),
    ).toHaveAttribute("href", "/workspace");
  });

  it("shows all five School Setup tabs", async () => {
    const user = userEvent.setup();
    render(<SchoolSetupPage />);

    await user.click(screen.getByRole("tab", { name: "Sections" }));

    expect(screen.getByText("Sections panel content")).toBeVisible();
    expect(screen.getByRole("tab", { name: "Classes" })).toBeInTheDocument();
    expect(
      screen.getByRole("tab", { name: "Teacher Assignments" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Student Roster" })).toBeInTheDocument();
  });

  it("switches locally to the Classes panel", async () => {
    const user = userEvent.setup();
    render(<SchoolSetupPage />);

    await user.click(screen.getByRole("tab", { name: "Classes" }));

    expect(screen.getByText("Classes panel content")).toBeVisible();
  });

  it("switches locally to the Teacher Assignments panel", async () => {
    const user = userEvent.setup();
    render(<SchoolSetupPage />);

    await user.click(
      screen.getByRole("tab", { name: "Teacher Assignments" }),
    );

    expect(screen.getByText("Teacher Assignments panel content")).toBeVisible();
  });

  it("switches locally to the Student Roster panel", async () => {
    const user = userEvent.setup();
    render(<SchoolSetupPage />);

    await user.click(screen.getByRole("tab", { name: "Student Roster" }));

    expect(screen.getByText("Student Roster panel content")).toBeVisible();
  });
});
