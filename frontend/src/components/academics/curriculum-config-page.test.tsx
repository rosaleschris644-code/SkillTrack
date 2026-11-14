import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/lib/academics/client", () => ({
  loadGradeLevelList: vi.fn().mockResolvedValue({ ok: true, status: 200, data: [] }),
  loadSubjectList: vi.fn().mockResolvedValue({ ok: true, status: 200, data: [] }),
  loadCurriculumFrameworkList: vi
    .fn()
    .mockResolvedValue({ ok: true, status: 200, data: [] }),
  loadCurriculumSubjectList: vi
    .fn()
    .mockResolvedValue({ ok: true, status: 200, data: [] }),
  loadSkillConfigs: vi
    .fn()
    .mockResolvedValue({ ok: true, status: 200, data: [] }),
}));

import { CurriculumConfigPage } from "@/components/academics/curriculum-config-page";

describe("CurriculumConfigPage structure", () => {
  it("renders the Curriculum Configuration heading", async () => {
    render(<CurriculumConfigPage />);
    expect(
      screen.getByRole("heading", { name: "Curriculum Configuration" }),
    ).toBeInTheDocument();
  });

  it("renders a concise introduction with no school-specific claim", () => {
    render(<CurriculumConfigPage />);
    expect(
      screen.getByText(
        /Records are administrator-defined rather than tied to a school or preset curriculum/i,
      ),
    ).toBeInTheDocument();
  });

  it("uses a compact introduction and links back to the dashboard", () => {
    render(<CurriculumConfigPage />);

    const heading = screen.getByRole("heading", {
      name: "Curriculum Configuration",
    });
    expect(heading).toHaveClass("text-2xl", "sm:text-3xl");
    expect(heading.closest("section")).toHaveClass(
      "px-5",
      "py-5",
      "sm:px-6",
      "sm:py-6",
    );
    expect(
      screen.getByRole("link", { name: "Back to dashboard" }),
    ).toHaveAttribute("href", "/workspace");
  });

  it("renders five accessible tabs for the five resource sections", () => {
    render(<CurriculumConfigPage />);
    expect(screen.getByRole("tab", { name: /grade levels/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /^subjects$/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /curriculum programs/i })).toBeInTheDocument();
    expect(
      screen.getByRole("tab", { name: /subjects by grade/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /^skills$/i })).toBeInTheDocument();
    expect(screen.getAllByRole("tab")).toHaveLength(5);
  });

  it("defaults to the Grade Levels section", async () => {
    render(<CurriculumConfigPage />);
    expect(screen.getByRole("tab", { name: /grade levels/i })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await waitFor(() => {
      expect(
        screen.getByText("No grade levels have been configured yet."),
      ).toBeInTheDocument();
    });
  });

  it.each([
    ["Curriculum Programs", "No curriculum programs have been configured yet."],
    ["Subjects by Grade", "No subjects by grade have been configured yet."],
  ])("opens the renamed %s section", async (name, emptyMessage) => {
    const user = userEvent.setup();
    render(<CurriculumConfigPage />);
    const tab = screen.getByRole("tab", { name });
    await user.click(tab);
    expect(tab).toHaveAttribute("aria-selected", "true");
    expect(await screen.findByText(emptyMessage)).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /frameworks|curriculum offerings/i })).not.toBeInTheDocument();
  });

  it("switches sections on user interaction", async () => {
    const user = userEvent.setup();
    render(<CurriculumConfigPage />);

    await user.click(screen.getByRole("tab", { name: /^subjects$/i }));

    expect(screen.getByRole("tab", { name: /^subjects$/i })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await waitFor(() => {
      expect(
        screen.getByText("No subjects have been configured yet."),
      ).toBeInTheDocument();
    });
  });

  it("switches locally to the Skills section", async () => {
    const user = userEvent.setup();
    render(<CurriculumConfigPage />);

    await user.click(screen.getByRole("tab", { name: /^skills$/i }));

    expect(screen.getByRole("tab", { name: /^skills$/i })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await waitFor(() => {
      expect(screen.getByText("No skills have been configured yet.")).toBeInTheDocument();
    });
  });

  it("supports keyboard navigation between tabs", async () => {
    const user = userEvent.setup();
    render(<CurriculumConfigPage />);

    const gradeLevelsTab = screen.getByRole("tab", { name: /grade levels/i });
    gradeLevelsTab.focus();
    await user.keyboard("{ArrowRight}{Enter}");

    await waitFor(() => {
      expect(screen.getByRole("tab", { name: /^subjects$/i })).toHaveAttribute(
        "aria-selected",
        "true",
      );
    });
  });
});
