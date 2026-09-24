import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadAssignableAssessments: vi.fn(),
}));

vi.mock("@/lib/assessments/client", () => ({
  loadAssignableAssessments: (...args: unknown[]) =>
    mocks.loadAssignableAssessments(...args),
}));

import { AssessmentAssignList } from "@/components/assessments/assessment-assign-list";

const ASSESSMENTS = [
  {
    id: 11,
    title: "Earth systems review",
    subject: "Science",
    assigned_student_count: 1,
  },
  {
    id: 12,
    title: "Fractions practice",
    subject: "Mathematics",
    assigned_student_count: 3,
  },
];

beforeEach(() => {
  mocks.loadAssignableAssessments.mockReset();
});

describe("AssessmentAssignList", () => {
  it("renders compact semantic records with assessment metadata and contextual actions", async () => {
    mocks.loadAssignableAssessments.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: ASSESSMENTS,
    });
    render(<AssessmentAssignList />);

    const record = (await screen.findByText("Earth systems review")).closest(
      "li",
    )!;
    expect(record.querySelector("article")).toBeInTheDocument();
    expect(within(record).getByText("Science")).toBeInTheDocument();
    expect(within(record).getByText("1 student assigned")).toBeInTheDocument();
    expect(
      within(record).getByRole("group", {
        name: "Actions for Earth systems review",
      }),
    ).toBeInTheDocument();
    expect(
      within(record).getByRole("link", {
        name: /Manage assignments.*Earth systems review/,
      }),
    ).toHaveAttribute("href", "/workspace/assessments/assign/11");
    expect(
      within(record).getByRole("link", {
        name: /Review results.*Earth systems review/,
      }),
    ).toHaveAttribute("href", "/workspace/assessments/assign/11/results");
    expect(screen.getByText("2 assessments")).toBeInTheDocument();
  });

  it("keeps loading, empty, and retryable error behavior", async () => {
    mocks.loadAssignableAssessments.mockReturnValueOnce(new Promise(() => {}));
    const loading = render(<AssessmentAssignList />);
    expect(screen.getByText("Loading assignable assessments.")).toBeInTheDocument();
    loading.unmount();

    mocks.loadAssignableAssessments.mockReset();
    mocks.loadAssignableAssessments
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, status: 200, data: [] });
    const user = userEvent.setup();
    render(<AssessmentAssignList />);

    expect(
      await screen.findByText("SkillTrack is temporarily unavailable. Please try again."),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No published assessments yet.")).toBeInTheDocument();
    await waitFor(() =>
      expect(mocks.loadAssignableAssessments).toHaveBeenCalledTimes(2),
    );
  });
});
