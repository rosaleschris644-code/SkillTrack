import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/components/workspace/workspace-shell", () => ({
  WorkspaceShell: ({ children }: { children: React.ReactNode }) => <div data-testid="workspace">{children}</div>,
}));
vi.mock("@/components/admin/admin-users-gate", () => ({
  AdminUsersGate: ({ children }: { children: React.ReactNode }) => <div data-testid="admin-gate">{children}</div>,
}));
vi.mock("@/components/admin/admin-parent-learner-links-page", () => ({
  AdminParentLearnerLinksPage: () => <div data-testid="parent-links-page" />,
}));

import ParentLearnerLinksPage, { metadata } from "@/app/(protected)/workspace/users/parent-links/page";

describe("Admin Parent/Learner Links route", () => {
  it("composes the shared workspace, Admin gate, and page", () => {
    render(<ParentLearnerLinksPage />);
    expect(screen.getByTestId("workspace")).toContainElement(screen.getByTestId("admin-gate"));
    expect(screen.getByTestId("admin-gate")).toContainElement(screen.getByTestId("parent-links-page"));
    expect(metadata.title).toBe("Parent & Learner Links | SkillTrack");
  });
});
