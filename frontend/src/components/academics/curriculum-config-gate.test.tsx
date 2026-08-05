import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";

import { CurriculumConfigGate } from "@/components/academics/curriculum-config-gate";
import { MOCK_USERS, renderWithAuth } from "@/test/test-utils";

describe("CurriculumConfigGate", () => {
  it("renders its children for an administrator", () => {
    renderWithAuth(
      <CurriculumConfigGate>
        <p>Protected curriculum content</p>
      </CurriculumConfigGate>,
      { user: MOCK_USERS.ADMIN },
    );

    expect(screen.getByText("Protected curriculum content")).toBeInTheDocument();
    expect(
      screen.queryByText("Curriculum configuration is unavailable."),
    ).not.toBeInTheDocument();
  });

  it.each(["TEACHER", "STUDENT", "PARENT"] as const)(
    "renders the unavailable state instead of its children for role %s",
    (role) => {
      renderWithAuth(
        <CurriculumConfigGate>
          <p>Protected curriculum content</p>
        </CurriculumConfigGate>,
        { user: MOCK_USERS[role] },
      );

      expect(
        screen.getByText("Curriculum configuration is unavailable."),
      ).toBeInTheDocument();
      expect(
        screen.queryByText("Protected curriculum content"),
      ).not.toBeInTheDocument();
    },
  );

  it("renders the unavailable state when there is no authenticated user", () => {
    renderWithAuth(
      <CurriculumConfigGate>
        <p>Protected curriculum content</p>
      </CurriculumConfigGate>,
      { user: null },
    );

    expect(
      screen.getByText("Curriculum configuration is unavailable."),
    ).toBeInTheDocument();
  });
});
