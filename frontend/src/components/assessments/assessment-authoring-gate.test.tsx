import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";

import { AssessmentAuthoringGate } from "@/components/assessments/assessment-authoring-gate";
import { MOCK_USERS, renderWithAuth } from "@/test/test-utils";

describe("AssessmentAuthoringGate", () => {
  it("renders its children for a teacher", () => {
    renderWithAuth(
      <AssessmentAuthoringGate>
        <p>Protected assessment content</p>
      </AssessmentAuthoringGate>,
      { user: MOCK_USERS.TEACHER },
    );

    expect(
      screen.getByText("Protected assessment content"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Assessment authoring is unavailable."),
    ).not.toBeInTheDocument();
  });

  it.each(["ADMIN", "STUDENT", "PARENT"] as const)(
    "renders the unavailable state instead of its children for role %s, without mounting protected content",
    (role) => {
      renderWithAuth(
        <AssessmentAuthoringGate>
          <p>Protected assessment content</p>
        </AssessmentAuthoringGate>,
        { user: MOCK_USERS[role] },
      );

      expect(
        screen.getByText("Assessment authoring is unavailable."),
      ).toBeInTheDocument();
      expect(
        screen.queryByText("Protected assessment content"),
      ).not.toBeInTheDocument();
    },
  );

  it("renders the unavailable state when there is no authenticated user", () => {
    renderWithAuth(
      <AssessmentAuthoringGate>
        <p>Protected assessment content</p>
      </AssessmentAuthoringGate>,
      { user: null },
    );

    expect(
      screen.getByText("Assessment authoring is unavailable."),
    ).toBeInTheDocument();
  });
});
