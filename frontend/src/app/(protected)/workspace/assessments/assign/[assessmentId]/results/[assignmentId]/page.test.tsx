import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  mountCount: 0,
}));

vi.mock("@/components/workspace/workspace-shell", () => ({
  WorkspaceShell: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock("@/components/assessments/assessment-authoring-gate", () => ({
  AssessmentAuthoringGate: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock("@/components/assessments/assessment-result-detail-page", async () => {
  const { useState } = await import("react");
  return {
  AssessmentResultDetailPage: ({
    assessmentId,
    assignmentId,
    submissionId,
  }: {
    assessmentId: string;
    assignmentId: string;
    submissionId?: string;
  }) => {
    const [selectedSubmission] = useState(submissionId ?? "official");
    const [mount] = useState(() => ++mocks.mountCount);
    return (
      <output>
        assessment={assessmentId}; assignment={assignmentId}; submission={submissionId ?? "none"}; selected={selectedSubmission}; mount={mount}
      </output>
    );
  },
  };
});

import AssessmentResultDetailRoutePage from "@/app/(protected)/workspace/assessments/assign/[assessmentId]/results/[assignmentId]/page";

beforeEach(() => {
  mocks.mountCount = 0;
});

describe("AssessmentResultDetailRoutePage", () => {
  it("keeps the path assignment-keyed and passes a separate submissionId query value", async () => {
    render(
      await AssessmentResultDetailRoutePage({
        params: Promise.resolve({ assessmentId: "7", assignmentId: "42" }),
        searchParams: Promise.resolve({ submissionId: "99" }),
      }),
    );

    expect(screen.getByText(/assessment=7; assignment=42; submission=99/)).toBeInTheDocument();
  });

  it("keeps legacy assignment URLs free of a submission id", async () => {
    render(
      await AssessmentResultDetailRoutePage({
        params: Promise.resolve({ assessmentId: "7", assignmentId: "42" }),
        searchParams: Promise.resolve({}),
      }),
    );

    expect(screen.getByText(/assessment=7; assignment=42; submission=none/)).toBeInTheDocument();
  });

  it("remounts the result subtree when a normalized query-only selection changes", async () => {
    const first = await AssessmentResultDetailRoutePage({
      params: Promise.resolve({ assessmentId: "7", assignmentId: "42" }),
      searchParams: Promise.resolve({ submissionId: "99" }),
    });
    const view = render(first);
    expect(screen.getByText(/submission=99; selected=99; mount=1/)).toBeInTheDocument();

    view.rerender(
      await AssessmentResultDetailRoutePage({
        params: Promise.resolve({ assessmentId: "7", assignmentId: "42" }),
        searchParams: Promise.resolve({ submissionId: "100" }),
      }),
    );

    expect(screen.getByText(/submission=100; selected=100; mount=2/)).toBeInTheDocument();
  });
});
