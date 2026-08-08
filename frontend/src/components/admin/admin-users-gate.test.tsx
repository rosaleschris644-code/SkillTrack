import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";

import { AdminUsersGate } from "@/components/admin/admin-users-gate";
import { MOCK_USERS, renderWithAuth } from "@/test/test-utils";

describe("AdminUsersGate", () => {
  it("renders its children for an administrator", () => {
    renderWithAuth(
      <AdminUsersGate>
        <p>Protected user administration content</p>
      </AdminUsersGate>,
      { user: MOCK_USERS.ADMIN },
    );

    expect(
      screen.getByText("Protected user administration content"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("User administration is unavailable."),
    ).not.toBeInTheDocument();
  });

  it.each(["TEACHER", "STUDENT", "PARENT"] as const)(
    "renders the unavailable state instead of its children for role %s, without mounting protected content",
    (role) => {
      renderWithAuth(
        <AdminUsersGate>
          <p>Protected user administration content</p>
        </AdminUsersGate>,
        { user: MOCK_USERS[role] },
      );

      expect(
        screen.getByText("User administration is unavailable."),
      ).toBeInTheDocument();
      expect(
        screen.queryByText("Protected user administration content"),
      ).not.toBeInTheDocument();
    },
  );

  it("renders the unavailable state when there is no authenticated user", () => {
    renderWithAuth(
      <AdminUsersGate>
        <p>Protected user administration content</p>
      </AdminUsersGate>,
      { user: null },
    );

    expect(
      screen.getByText("User administration is unavailable."),
    ).toBeInTheDocument();
  });
});
