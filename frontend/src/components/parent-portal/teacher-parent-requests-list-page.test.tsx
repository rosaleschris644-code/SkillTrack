import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mockLoadRequests = vi.fn();

vi.mock("@/lib/parent-portal/client", () => ({
  loadTeacherParentReportRequests: (...args: unknown[]) =>
    mockLoadRequests(...args),
}));

import { TeacherParentRequestsListPage } from "@/components/parent-portal/teacher-parent-requests-list-page";
import type { TeacherParentReportRequest } from "@/lib/parent-portal/types";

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

const REQUESTS: TeacherParentReportRequest[] = [
  { ...REQUEST, id: 41, assessment_title: "Zebra", parent: { ...PARENT, first_name: "Zoe" }, student: { ...STUDENT, first_name: "Charlie" } },
  { ...REQUEST, id: 42, assessment_title: "Bravo", parent: { ...PARENT, first_name: "Amy" }, student: { ...STUDENT, first_name: "Zoe" }, status: "REJECTED", created_at: "2026-01-03T00:00:00Z", reviewed_at: "2026-01-04T00:00:00Z" },
  { ...REQUEST, id: 43, assessment_title: "Alpha", parent: { ...PARENT, first_name: "Mia" }, student: { ...STUDENT, first_name: "Amy" }, status: "APPROVED", created_at: "2026-01-01T00:00:00Z", reviewed_at: "2026-01-04T00:00:00Z" },
];

function requestOrder(): number[] {
  return within(screen.getByRole("table", { name: "Parent report requests" }))
    .getAllByRole("link").map((link) => Number(link.getAttribute("href")?.split("/").pop()));
}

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

    const row = (await screen.findByText("Fractions Quiz")).closest("tr")!;
    expect(within(row).getAllByRole("cell")).toHaveLength(6);
    expect(within(row).getByText(/pat parent/i)).toBeInTheDocument();
    expect(within(row).getByText(/sam student/i)).toBeInTheDocument();
    expect(within(row).getByText("Pending")).toBeInTheDocument();
    expect(
      within(row).getByRole("link", {
        name: /review request: fractions quiz, parent pat parent, learner sam student/i,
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

    expect(await screen.findByText("@parent.user")).toBeInTheDocument();
    expect(screen.getByText("@student.user")).toBeInTheDocument();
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

  it("renders explicit status-specific actions without whole-row navigation", async () => {
    mockLoadRequests.mockResolvedValue({ ok: true, status: 200, data: REQUESTS });
    render(<TeacherParentRequestsListPage />);
    await screen.findByRole("table");
    for (const item of REQUESTS) {
      const row = screen.getByText(item.assessment_title).closest("tr")!;
      const action = within(row).getByRole("link");
      expect(action).toHaveTextContent(item.status === "PENDING" ? "Review request" : "View request");
      expect(action).toHaveAttribute("href", `/workspace/parent-requests/${item.id}`);
      expect(within(row).getAllByRole("link")).toHaveLength(1);
      expect(row.closest("a")).toBeNull();
    }
    expect(screen.queryByRole("button", { name: /^approve|^reject/i })).not.toBeInTheDocument();
    expect(requestOrder()).toEqual([42, 41, 43]);
  });

  it.each([
    ["assessment:asc", [43, 42, 41]], ["assessment:desc", [41, 42, 43]],
    ["parent:asc", [42, 43, 41]], ["parent:desc", [41, 43, 42]],
    ["student:asc", [43, 41, 42]], ["student:desc", [42, 41, 43]],
    ["status:asc", [43, 41, 42]], ["status:desc", [42, 41, 43]],
    ["created_at:asc", [43, 41, 42]], ["created_at:desc", [42, 41, 43]],
  ])("sorts the full request list by %s", async (sort, expected) => {
    mockLoadRequests.mockResolvedValue({ ok: true, status: 200, data: REQUESTS });
    const user = userEvent.setup();
    render(<TeacherParentRequestsListPage />);
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Sort requests"), sort);
    expect(requestOrder()).toEqual(expected);
    expect(mockLoadRequests).toHaveBeenCalledTimes(1);
  });

  it("exposes keyboard-operable sortable headers and matching aria-sort", async () => {
    mockLoadRequests.mockResolvedValue({ ok: true, status: 200, data: REQUESTS });
    const user = userEvent.setup();
    render(<TeacherParentRequestsListPage />);
    const table = await screen.findByRole("table");
    const headers = within(table).getAllByRole("columnheader");
    expect(headers).toHaveLength(6);
    expect(headers[4]).toHaveAttribute("aria-sort", "descending");
    const assessmentSort = within(headers[0]).getByRole("button", { name: "Assessment" });
    // Wide-mode header controls must not create invisible mobile tab stops.
    for (const button of within(table).getAllByRole("button")) {
      expect(button).toHaveClass("hidden", "@min-[64rem]:inline-flex");
    }
    expect(screen.getByLabelText("Sort requests")).toBeEnabled();
    assessmentSort.focus();
    await user.keyboard("{Enter}");
    expect(assessmentSort).toHaveFocus();
    expect(headers[0]).toHaveAttribute("aria-sort", "ascending");
    expect(headers[4]).toHaveAttribute("aria-sort", "none");
    expect(requestOrder()).toEqual([43, 42, 41]);
    await user.keyboard(" ");
    expect(headers[0]).toHaveAttribute("aria-sort", "descending");
    expect(requestOrder()).toEqual([41, 42, 43]);
    expect(screen.getByLabelText("Sort requests")).toHaveValue("assessment:desc");
  });

  it("combines search, status and sort locally and distinguishes no matches", async () => {
    mockLoadRequests.mockResolvedValue({ ok: true, status: 200, data: REQUESTS });
    const user = userEvent.setup();
    render(<TeacherParentRequestsListPage />);
    await screen.findByRole("table");
    await user.type(screen.getByLabelText("Search requests"), " zOe ");
    expect(requestOrder()).toEqual([42, 41]);
    await user.selectOptions(screen.getByLabelText("Status filter"), "PENDING");
    await user.selectOptions(screen.getByLabelText("Sort requests"), "assessment:asc");
    expect(requestOrder()).toEqual([41]);
    await user.selectOptions(screen.getByLabelText("Status filter"), "APPROVED");
    expect(screen.getByText("No requests match your search or filter.")).toBeInTheDocument();
    expect(screen.queryByText(/No parents have requested/)).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("0 of 3 requests shown");
    await user.click(screen.getByRole("button", { name: "Reset controls" }));
    expect(requestOrder()).toEqual([42, 41, 43]);
    expect(screen.getByLabelText("Search requests")).toHaveValue("");
    expect(screen.getByLabelText("Status filter")).toHaveValue("ALL");
    expect(screen.getByLabelText("Sort requests")).toHaveValue("created_at:desc");
    expect(mockLoadRequests).toHaveBeenCalledTimes(1);
  });

  it.each(["Fractions", "Pat", "Sam", "parent.user", "student.user"])("searches assessment and identities for %s", async (query) => {
    mockLoadRequests.mockResolvedValue({ ok: true, status: 200, data: [REQUEST] });
    render(<TeacherParentRequestsListPage />);
    await screen.findByRole("table");
    fireEvent.change(screen.getByLabelText("Search requests"), { target: { value: query } });
    expect(requestOrder()).toEqual([41]);
  });

  it("retains more than five records, breaks ties by ID and never mutates the API array", async () => {
    const records = Object.freeze([49, 42, 47, 43, 46, 41, 48, 44, 45].map((id) => Object.freeze({ ...REQUEST, id })));
    mockLoadRequests.mockResolvedValue({ ok: true, status: 200, data: records });
    const user = userEvent.setup();
    render(<TeacherParentRequestsListPage />);
    await screen.findByRole("table");
    const expected = [41, 42, 43, 44, 45, 46, 47, 48, 49];
    expect(requestOrder()).toEqual(expected);
    await user.selectOptions(screen.getByLabelText("Sort requests"), "assessment:desc");
    expect(requestOrder()).toEqual(expected);
    expect(records.map((item) => item.id)).toEqual([49, 42, 47, 43, 46, 41, 48, 44, 45]);
  });

  it("sorts dates by instants rather than timestamp spelling", async () => {
    mockLoadRequests.mockResolvedValue({ ok: true, status: 200, data: [
      { ...REQUEST, id: 1, created_at: "2026-01-02T10:00:00+08:00" },
      { ...REQUEST, id: 2, created_at: "2026-01-02T05:00:00Z" },
    ] });
    render(<TeacherParentRequestsListPage />);
    await screen.findByRole("table");
    expect(requestOrder()).toEqual([2, 1]);
  });

  it("uses a container-width breakpoint and retains long fields and request dates", async () => {
    const title = "LongAssessment".repeat(20);
    const name = "LongIdentity".repeat(15);
    mockLoadRequests.mockResolvedValue({ ok: true, status: 200, data: [{ ...REQUEST,
      assessment_title: title, parent: { ...PARENT, first_name: name },
    }] });
    render(<TeacherParentRequestsListPage />);
    const table = await screen.findByRole("table");
    expect(table.parentElement).toHaveClass("@container");
    expect(table).toHaveClass("block", "@min-[64rem]:table");
    const row = screen.getByText(title).closest("tr")!;
    expect(row).toHaveClass("grid", "@min-[64rem]:table-row");
    expect(screen.getByText(title)).toHaveClass("[overflow-wrap:anywhere]");
    expect(screen.getByText(`${name} Parent`)).toHaveClass("[overflow-wrap:anywhere]");
    expect(row.querySelector("time")).toHaveAttribute("datetime", REQUEST.created_at);
  });

  it.each([401, 403, 503])("preserves safe HTTP %s failures without request data", async (status) => {
    mockLoadRequests.mockResolvedValue({ ok: false, status });
    render(<TeacherParentRequestsListPage />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Search requests")).not.toBeInTheDocument();
  });

  it("aborts on unmount and safely ignores a late resolution", async () => {
    let resolve!: (result: unknown) => void;
    mockLoadRequests.mockReturnValue(new Promise((done) => { resolve = done; }));
    const view = render(<TeacherParentRequestsListPage />);
    const signal = mockLoadRequests.mock.calls[0][0] as AbortSignal;
    view.unmount();
    expect(signal.aborted).toBe(true);
    resolve({ ok: true, status: 200, data: [REQUEST] });
    await waitFor(() => expect(screen.queryByRole("table")).not.toBeInTheDocument());
  });
});
