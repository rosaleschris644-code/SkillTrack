import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";

import { SchoolSetupGate } from "@/components/academics/school-setup-gate";
import { MOCK_USERS, renderWithAuth } from "@/test/test-utils";

describe("SchoolSetupGate", () => {
  it("renders School Setup for an administrator", () => {
    renderWithAuth(
      <SchoolSetupGate>
        <p>Protected School Setup</p>
      </SchoolSetupGate>,
      { user: MOCK_USERS.ADMIN },
    );

    expect(screen.getByText("Protected School Setup")).toBeInTheDocument();
    expect(screen.queryByText("School setup is unavailable.")).not.toBeInTheDocument();
  });

  it.each(["TEACHER", "STUDENT", "PARENT"] as const)(
    "does not mount School Setup content for role %s",
    (role) => {
      renderWithAuth(
        <SchoolSetupGate>
          <p>Protected School Setup</p>
        </SchoolSetupGate>,
        { user: MOCK_USERS[role] },
      );

      expect(screen.getByText("School setup is unavailable.")).toBeInTheDocument();
      expect(screen.queryByText("Protected School Setup")).not.toBeInTheDocument();
    },
  );
});
