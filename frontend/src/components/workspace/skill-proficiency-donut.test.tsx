import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { SkillProficiencyDonut } from "@/components/workspace/skill-proficiency-donut";
import type { SkillBreakdownEntry } from "@/lib/assessments/types";

const longName = "ProblemSolving".repeat(15);
const entries: SkillBreakdownEntry[] = [
  { skill_id: 8, skill_name: longName, earned: 0, possible: 5, percentage: 0, level: "Needs Improvement" },
  { skill_id: 3, skill_name: "Reasoning", earned: 4, possible: 5, percentage: 80, level: "Proficient" },
  { skill_id: 7, skill_name: "Vocabulary", earned: 3, possible: 5, percentage: 60, level: "Developing" },
  { skill_id: 5, skill_name: "Inference", earned: 5, possible: 5, percentage: 100, level: "Proficient" },
  { skill_id: 2, skill_name: "Patterns", earned: 3, possible: 5, percentage: 60, level: "Developing" },
  { skill_id: 1, skill_name: "Evidence", earned: 5, possible: 5, percentage: 100, level: "Proficient" },
];

describe("dashboard skill proficiency", () => {
  it("counts every scored record and discloses exact ordered details", async () => {
    const user = userEvent.setup();
    const { container } = render(<SkillProficiencyDonut skills={entries} emptyMessage="No skills" />);
    const counts = within(screen.getByLabelText("Skill proficiency counts"));
    expect(counts.getByText("Proficient").nextElementSibling).toHaveTextContent(/^3$/);
    expect(counts.getByText("Developing").nextElementSibling).toHaveTextContent(/^2$/);
    expect(counts.getByText("Needs Improvement").nextElementSibling).toHaveTextContent(/^1$/);
    expect(container.querySelector("[data-skill-ring]")).toHaveStyle("background: conic-gradient(var(--success) 0% 50%, var(--warning) 50% 83.33333333333334%, var(--destructive) 83.33333333333334% 100%)");
    const summary = screen.getByText("View individual skills (6)");
    expect(summary.closest("details")).not.toHaveAttribute("open");
    await user.tab();
    expect(summary).toHaveFocus();
    await user.click(summary);
    expect(summary.closest("details")).toHaveAttribute("open");
    const rows = within(screen.getByRole("list", { name: "Individual skills" })).getAllByRole("listitem");
    expect(rows).toHaveLength(entries.length);
    entries.forEach((skill, index) => {
      expect(rows[index]).toHaveTextContent(skill.skill_name);
      expect(rows[index]).toHaveTextContent(`${skill.earned} / ${skill.possible} points`);
      expect(rows[index]).toHaveTextContent(`${skill.percentage}%`);
      expect(rows[index]).toHaveTextContent(skill.level);
    });
    expect(screen.getByText(longName)).toHaveClass("[overflow-wrap:anywhere]");
    await user.click(summary);
    expect(summary.closest("details")).not.toHaveAttribute("open");
    expect(summary).toHaveFocus();
  });

  it.each([1, 3])("renders a full ring and all zero categories when %s skills share one level", (count) => {
    const { container } = render(<SkillProficiencyDonut skills={entries.filter((skill) => skill.level === "Proficient").slice(0, count)} emptyMessage="No skills" />);
    expect(container.querySelector("[data-skill-ring]")).toHaveStyle("background: var(--success)");
    expect(screen.getByText(count === 1 ? "scored skill" : "scored skills")).toBeInTheDocument();
    const counts = within(screen.getByLabelText("Skill proficiency counts"));
    expect(counts.getByText("Proficient").nextElementSibling).toHaveTextContent(String(count));
    expect(counts.getByText("Developing").nextElementSibling).toHaveTextContent(/^0$/);
    expect(counts.getByText("Needs Improvement").nextElementSibling).toHaveTextContent(/^0$/);
  });

  it("shows the caller's empty state without displaying a distribution", () => {
    const { container } = render(<SkillProficiencyDonut skills={[]} emptyMessage="No released skill scores" />);
    expect(screen.getByText("No released skill scores")).toBeInTheDocument();
    expect(container.querySelector("[data-skill-ring]")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Skill proficiency counts")).not.toBeInTheDocument();
  });
});
