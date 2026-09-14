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

  it("renders read-only explanatory text with no school-specific claim", () => {
    render(<CurriculumConfigPage />);
    expect(
      screen.getByText(
        /Nothing here is tied to a specific school or official curriculum preset/i,
      ),
    ).toBeInTheDocument();
  });

  it("renders five accessible tabs for the five resource sections", () => {
    render(<CurriculumConfigPage />);
    expect(screen.getByRole("tab", { name: /grade levels/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /subjects/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /frameworks/i })).toBeInTheDocument();
    expect(
      screen.getByRole("tab", { name: /curriculum offerings/i }),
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

  it("switches sections on user interaction", async () => {
    const user = userEvent.setup();
    render(<CurriculumConfigPage />);

    await user.click(screen.getByRole("tab", { name: /subjects/i }));

    expect(screen.getByRole("tab", { name: /subjects/i })).toHaveAttribute(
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
      expect(screen.getByRole("tab", { name: /subjects/i })).toHaveAttribute(
        "aria-selected",
        "true",
      );
    });
  });
});
