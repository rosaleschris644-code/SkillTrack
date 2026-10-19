import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { SkillLevelGuide } from "./skill-level-guide";

describe("SkillLevelGuide", () => {
  it.each([
    ["0–59%", "Needs Improvement", "This skill needs further practice based on this assessment."],
    ["60–79%", "Developing", "This skill is developing; further practice can help."],
    ["80–100%", "Proficient", "This assessment shows proficient performance in this skill."],
  ])("explains the official %s band as %s", (range, level, explanation) => {
    render(<SkillLevelGuide />);
    const row = screen.getByRole("rowheader", { name: level }).closest("tr")!;
    expect(within(row).getByText(range)).toBeInTheDocument();
    expect(within(row).getByText(explanation)).toBeInTheDocument();
  });

  it("uses a compact native table with semantic headers and wrapping instead of color-only levels", () => {
    render(<SkillLevelGuide />);
    const guide = screen.getByRole("region", { name: "Skill level guide" });
    const table = within(guide).getByRole("table", { name: "Skill performance bands for this assessment" });
    expect(within(table).getAllByRole("columnheader").map((header) => header.textContent)).toEqual(["Percentage range", "Level", "Meaning"]);
    within(table).getAllByRole("columnheader").forEach((header) => expect(header).toHaveAttribute("scope", "col"));
    within(table).getAllByRole("rowheader").forEach((header) => {
      expect(header).toHaveAttribute("scope", "row");
      expect(header).toHaveClass("[overflow-wrap:anywhere]");
    });
    expect(within(table).getAllByRole("row")).toHaveLength(4);
    expect(table).toHaveClass("w-full", "table-fixed");
    expect(guide).toHaveClass("min-w-0", "max-w-full", "dark:border-sky-900/40");
  });

  it("explains reported skill points, the half-points example, attainable scores and rubric separation", () => {
    render(<SkillLevelGuide />);
    expect(screen.getByText(/Each skill’s level uses the percentage reported by SkillTrack/)).toHaveTextContent("points earned relative to the points available for that skill");
    expect(screen.getByText(/Example: 1\/2 points = 50%/)).toHaveTextContent("therefore Needs Improvement because it falls within the 0–59% range");
    expect(screen.getByText(/Not every percentage is attainable/)).toBeInTheDocument();
    expect(screen.getByText(/not lifetime mastery/)).toHaveTextContent("separate from essay grading rubrics and Teacher feedback");
  });
});
