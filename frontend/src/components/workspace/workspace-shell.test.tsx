import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  usePathname: () => "/workspace",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

import { WorkspaceShell } from "@/components/workspace/workspace-shell";
import { MOCK_USERS, renderWithAuth } from "@/test/test-utils";

describe("WorkspaceShell curriculum navigation", () => {
  it("shows the Curriculum link for an administrator", () => {
    renderWithAuth(
      <WorkspaceShell>
        <div>child content</div>
      </WorkspaceShell>,
      { user: MOCK_USERS.ADMIN },
    );

    expect(
      screen.getByRole("link", { name: /curriculum/i }),
    ).toBeInTheDocument();
  });

  it.each(["TEACHER", "STUDENT", "PARENT"] as const)(
    "hides the Curriculum link for role %s",
    (role) => {
      renderWithAuth(
        <WorkspaceShell>
          <div>child content</div>
        </WorkspaceShell>,
        { user: MOCK_USERS[role] },
      );

      expect(
        screen.queryByRole("link", { name: /curriculum/i }),
      ).not.toBeInTheDocument();
    },
  );
});
