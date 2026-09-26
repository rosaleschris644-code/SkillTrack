import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mockLoadRequests = vi.fn();

vi.mock("@/lib/parent-portal/client", () => ({
  loadTeacherParentReportRequests: (...args: unknown[]) =>
    mockLoadRequests(...args),
}));

import { TeacherParentRequestsListPage } from "@/components/parent-portal/teacher-parent-requests-list-page";

const PARENT = {
  id: 4,
  username: "parent.user",
  first_name: "Pat",
  last_name: "Parent",
};

const STUDENT = {
  id: 2,
  username: "student.user",
  first_name: "Sam",
  last_name: "Student",
};

const REQUEST = {
  id: 41,
  status: "PENDING" as const,
  parent: PARENT,
  student: STUDENT,
  submission_id: 17,
  assessment_id: 5,
  assessment_title: "Fractions Quiz",
  submitted_at: "2026-01-01T00:00:00Z",
  created_at: "2026-01-02T00:00:00Z",
  reviewed_at: null,
};

beforeEach(() => {
  mockLoadRequests.mockReset();
});

describe("TeacherParentRequestsListPage", () => {
  it("uses a compact page introduction and links back to the dashboard", () => {
    mockLoadRequests.mockReturnValue(new Promise(() => {}));

    render(<TeacherParentRequestsListPage />);

    const heading = screen.getByRole("heading", {
      name: "Parent report requests",
    });
    expect(heading.closest("section")).toHaveClass("border-b", "py-5");
    expect(
      screen.getByText(
        "Review parent requests for read-only access to submitted learner results.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to dashboard" }),
    ).toHaveAttribute("href", "/workspace");
    expect(screen.queryByText("Parent requests")).not.toBeInTheDocument();
    expect(screen.getByText("Loading parent requests.")).toBeInTheDocument();
  });

  it("shows a loading state before data resolves", () => {
    mockLoadRequests.mockReturnValue(new Promise(() => {}));
    render(<TeacherParentRequestsListPage />);
    expect(
      screen.getByText("Loading parent requests."),
    ).toBeInTheDocument();
  });

  it("shows an empty state when there are no requests", async () => {
    mockLoadRequests.mockResolvedValue({ ok: true, status: 200, data: [] });
    render(<TeacherParentRequestsListPage />);
    expect(
      await screen.findByText(/no parents have requested/i),
    ).toBeInTheDocument();
  });

  it("renders parent identity, learner identity, assessment, and status", async () => {
    mockLoadRequests.mockResolvedValue({
      ok: true,
      status: 200,
      data: [REQUEST],
    });
    render(<TeacherParentRequestsListPage />);

    const row = (await screen.findByText("Fractions Quiz")).closest("li")!;
    expect(row.querySelector("article")).toBeInTheDocument();
    expect(within(row).getByText(/pat parent/i)).toBeInTheDocument();
    expect(within(row).getByText(/sam student/i)).toBeInTheDocument();
    expect(within(row).getByText("Pending")).toBeInTheDocument();
    expect(
      within(row).getByRole("link", {
        name: /review fractions quiz parent request from pat parent for sam student/i,
      }),
    ).toHaveAttribute("href", "/workspace/parent-requests/41");
  });

  it("falls back to @username when a parent or learner has no name on file", async () => {
    mockLoadRequests.mockResolvedValue({
      ok: true,
      status: 200,
      data: [
        {
          ...REQUEST,
          parent: { ...PARENT, first_name: "", last_name: "" },
          student: { ...STUDENT, first_name: "", last_name: "" },
        },
      ],
    });
    render(<TeacherParentRequestsListPage />);

    const identityLine = await screen.findByText(
      "Parent: @parent.user · Learner: @student.user",
    );
    expect(identityLine).toBeInTheDocument();
    expect(screen.queryByText(/^Parent: · Learner:/)).not.toBeInTheDocument();
  });

  it("shows an error state and supports retry", async () => {
    mockLoadRequests.mockResolvedValueOnce({ ok: false, status: 503 });
    mockLoadRequests.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: [REQUEST],
    });
    const user = userEvent.setup();

    render(<TeacherParentRequestsListPage />);

    expect(
      await screen.findByText(
        "SkillTrack is temporarily unavailable. Please try again.",
      ),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /try again/i }));

    expect(await screen.findByText("Fractions Quiz")).toBeInTheDocument();
  });
});
