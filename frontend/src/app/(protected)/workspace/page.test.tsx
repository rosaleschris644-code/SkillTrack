import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/components/workspace/workspace-shell", () => ({
  WorkspaceShell: () => <div data-testid="dashboard-shell" />,
}));

import WorkspacePage, { metadata } from "@/app/(protected)/workspace/page";

describe("Dashboard route", () => {
  it("keeps the /workspace page architecture and publishes Dashboard metadata", () => {
    render(<WorkspacePage />);

    expect(screen.getByTestId("dashboard-shell")).toBeInTheDocument();
    expect(metadata.title).toBe("Dashboard | SkillTrack");
    expect(metadata.description).toBe(
      "Open the role-aware SkillTrack dashboard for your available tools and summaries.",
    );
  });
});
