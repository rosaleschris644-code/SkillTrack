import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
import { AssessmentAssignListPage } from "@/components/assessments/assessment-assign-list-page";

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

const SORT_ASSESSMENTS = [...ASSESSMENTS, {
  id: 13, title: "Algebra basics", subject: "Science", assigned_student_count: 12,
}];

function assessmentOrder(): number[] {
  const table = screen.getByRole("table", { name: "Assignable assessments" });
  return within(table).getAllByRole("link", { name: /Manage assignments/ })
    .map((link) => Number(link.getAttribute("href")?.split("/").pop()));
}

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
      "tr",
    )!;
    expect(within(record).getAllByRole("cell")).toHaveLength(4);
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

  it.each([
    ["title:asc", [13, 11, 12]], ["title:desc", [12, 11, 13]],
    ["subject:asc", [12, 11, 13]], ["subject:desc", [11, 13, 12]],
    ["assigned_student_count:asc", [11, 12, 13]], ["assigned_student_count:desc", [13, 12, 11]],
  ])("sorts all returned records using %s", async (sort, expected) => {
    mocks.loadAssignableAssessments.mockResolvedValue({ ok: true, status: 200, data: SORT_ASSESSMENTS });
    const user = userEvent.setup();
    render(<AssessmentAssignList />);
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Sort assessments"), sort);
    expect(assessmentOrder()).toEqual(expected);
    expect(mocks.loadAssignableAssessments).toHaveBeenCalledTimes(1);
  });

  it.each(["EARTH", "science", "Fractions"])("searches titles and subjects locally for %s", async (query) => {
    mocks.loadAssignableAssessments.mockResolvedValue({ ok: true, status: 200, data: ASSESSMENTS });
    render(<AssessmentAssignList />);
    await screen.findByRole("table");
    fireEvent.change(screen.getByLabelText("Search assessments"), { target: { value: ` ${query} ` } });
    expect(assessmentOrder()).toEqual(query === "Fractions" ? [12] : [11]);
    expect(mocks.loadAssignableAssessments).toHaveBeenCalledTimes(1);
  });

  it("derives subject options from the entire loaded dataset, not search results", async () => {
    mocks.loadAssignableAssessments.mockResolvedValue({ ok: true, status: 200, data: [
      ...ASSESSMENTS, { id: 99, title: "Circuits", subject: "Robotics", assigned_student_count: 0 },
    ] });
    const user = userEvent.setup();
    render(<AssessmentAssignList />);
    await screen.findByRole("table");
    const filter = screen.getByLabelText("Subject filter");
    expect(within(filter).getAllByRole("option").map((option) => option.textContent)).toEqual([
      "All subjects", "Mathematics", "Robotics", "Science",
    ]);
    await user.selectOptions(filter, "subject:Robotics");
    expect(assessmentOrder()).toEqual([99]);
    expect(screen.getByText("0 students assigned")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Search assessments"), "Circuits");
    expect(within(filter).getAllByRole("option")).toHaveLength(4);
    expect(mocks.loadAssignableAssessments).toHaveBeenCalledTimes(1);
  });

  it("combines search, subject and sort, retains the full total and resets no matches", async () => {
    mocks.loadAssignableAssessments.mockResolvedValue({ ok: true, status: 200, data: SORT_ASSESSMENTS });
    const user = userEvent.setup();
    render(<AssessmentAssignList />);
    await screen.findByRole("table");
    expect(assessmentOrder()).toEqual([13, 11, 12]);
    await user.selectOptions(screen.getByLabelText("Subject filter"), "subject:Science");
    await user.selectOptions(screen.getByLabelText("Sort assessments"), "assigned_student_count:desc");
    expect(assessmentOrder()).toEqual([13, 11]);
    expect(screen.getByText("3 assessments")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("2 of 3 assessments shown");
    await user.type(screen.getByLabelText("Search assessments"), "Earth");
    expect(assessmentOrder()).toEqual([11]);
    await user.selectOptions(screen.getByLabelText("Subject filter"), "subject:Mathematics");
    expect(screen.getByText("No matching assessments")).toBeInTheDocument();
    expect(screen.queryByText("No published assessments yet.")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("0 of 3 assessments shown");
    await user.click(screen.getByRole("button", { name: "Reset controls" }));
    expect(assessmentOrder()).toEqual([13, 11, 12]);
    expect(screen.getByLabelText("Search assessments")).toHaveValue("");
    expect(screen.getByLabelText("Subject filter")).toHaveValue("ALL");
    expect(screen.getByLabelText("Sort assessments")).toHaveValue("title:asc");
    expect(mocks.loadAssignableAssessments).toHaveBeenCalledTimes(1);
  });

  it("sorts a complete immutable list with stable ID tie-breaking in every mode", async () => {
    const originalIds = [19, 12, 17, 13, 16, 11, 18, 14, 15];
    const data = Object.freeze(originalIds.map((id) => Object.freeze({ ...ASSESSMENTS[0], id })));
    mocks.loadAssignableAssessments.mockResolvedValue({ ok: true, status: 200, data });
    const user = userEvent.setup();
    render(<AssessmentAssignList />);
    await screen.findByRole("table");
    for (const value of ["title:asc", "title:desc", "subject:asc", "subject:desc", "assigned_student_count:asc", "assigned_student_count:desc"]) {
      await user.selectOptions(screen.getByLabelText("Sort assessments"), value);
      expect(assessmentOrder()).toEqual([11, 12, 13, 14, 15, 16, 17, 18, 19]);
    }
    expect(data.map((item) => item.id)).toEqual(originalIds);
    expect(screen.getByRole("status")).toHaveTextContent("9 of 9 assessments shown");
  });

  it("keeps blank and literal ALL subjects distinct from All subjects", async () => {
    mocks.loadAssignableAssessments.mockResolvedValue({ ok: true, status: 200, data: [
      { ...ASSESSMENTS[0], subject: "" }, { ...ASSESSMENTS[1], subject: "ALL" },
    ] });
    const user = userEvent.setup();
    render(<AssessmentAssignList />);
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Subject filter"), "subject:");
    expect(assessmentOrder()).toEqual([11]);
    await user.selectOptions(screen.getByLabelText("Subject filter"), "subject:ALL");
    expect(assessmentOrder()).toEqual([12]);
  });

  it("uses one operational page heading and retains back navigation", async () => {
    mocks.loadAssignableAssessments.mockResolvedValue({ ok: true, status: 200, data: ASSESSMENTS });
    render(<AssessmentAssignListPage />);
    await screen.findByRole("table", { name: "Assignable assessments" });
    expect(screen.getAllByRole("heading", { level: 1 })).toEqual([
      screen.getByRole("heading", { level: 1, name: "Assignable assessments" }),
    ]);
    expect(screen.getByText("Manage student assignments for your published assessments.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to assessments" })).toHaveAttribute("href", "/workspace/assessments");
  });

  it("uses sortable column headers, keyboard controls and container-responsive records", async () => {
    const title = "LongAssessmentTitle".repeat(14);
    const subject = "LongSubject".repeat(15);
    mocks.loadAssignableAssessments.mockResolvedValue({ ok: true, status: 200, data: [
      { ...ASSESSMENTS[0], title, subject }, ASSESSMENTS[1],
    ] });
    const user = userEvent.setup();
    render(<AssessmentAssignList />);
    const table = await screen.findByRole("table", { name: "Assignable assessments" });
    const headers = within(table).getAllByRole("columnheader");
    expect(headers).toHaveLength(4);
    expect(headers[0]).toHaveAttribute("aria-sort", "ascending");
    const countSort = within(headers[2]).getByRole("button", { name: "Students Assigned" });
    countSort.focus();
    await user.keyboard("{Enter}");
    expect(countSort).toHaveFocus();
    expect(headers[2]).toHaveAttribute("aria-sort", "ascending");
    expect(headers[0]).toHaveAttribute("aria-sort", "none");
    expect(assessmentOrder()).toEqual([11, 12]);
    await user.keyboard(" ");
    expect(headers[2]).toHaveAttribute("aria-sort", "descending");
    expect(assessmentOrder()).toEqual([12, 11]);
    expect(screen.getByLabelText("Sort assessments")).toHaveValue("assigned_student_count:desc");
    // CSS-free jsdom verifies layout contracts, not actual browser measurements.
    expect(table.parentElement).toHaveClass("@container");
    expect(table).toHaveClass("block", "@min-[56rem]:table");
    for (const button of within(table).getAllByRole("button")) {
      expect(button).toHaveClass("hidden", "@min-[56rem]:inline-flex");
    }
    const heading = screen.getByRole("heading", { name: title });
    expect(heading).toHaveClass("[overflow-wrap:anywhere]");
    const row = heading.closest("tr")!;
    expect(row).toHaveClass("grid", "@min-[56rem]:table-row");
    expect(within(row).getAllByRole("cell")[1]).toHaveClass("[overflow-wrap:anywhere]");
    expect(within(row).getAllByRole("link")).toHaveLength(2);
    expect(within(row).getByRole("link", { name: new RegExp(`Manage assignments.*${title}`) })).toHaveAttribute("id", "assignable-assessment-11-manage");
    const actions = within(row).getByRole("group", { name: `Actions for ${title}` });
    expect(actions).toHaveClass("flex-col", "@min-[68rem]:flex-row", "@min-[68rem]:justify-end");
    expect(within(actions).getByRole("link", { name: `Manage assignments for ${title}` })).toHaveAttribute("href", "/workspace/assessments/assign/11");
    expect(within(actions).getByRole("link", { name: `Review results for ${title}` })).toHaveAttribute("href", "/workspace/assessments/assign/11/results");
  });

  it.each([401, 403, 503])("preserves safe HTTP %s errors", async (status) => {
    mocks.loadAssignableAssessments.mockResolvedValue({ ok: false, status });
    render(<AssessmentAssignList />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Search assessments")).not.toBeInTheDocument();
  });

  it("uses permission wording for current denial and recovers through retry", async () => {
    mocks.loadAssignableAssessments.mockResolvedValueOnce({ ok: false, status: 403 })
      .mockResolvedValueOnce({ ok: true, status: 200, data: ASSESSMENTS });
    const user = userEvent.setup();
    render(<AssessmentAssignListPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Your account does not have permission to access these assessments.");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByRole("table");
    expect(assessmentOrder()).toEqual([11, 12]);
  });

  it("handles rejected requests and retry without treating the failure as an empty list", async () => {
    mocks.loadAssignableAssessments.mockRejectedValueOnce(new TypeError("network"))
      .mockResolvedValueOnce({ ok: true, status: 200, data: ASSESSMENTS });
    const user = userEvent.setup();
    render(<AssessmentAssignList />);
    expect(await screen.findByRole("alert")).toHaveTextContent("We could not load your assignable assessments.");
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(assessmentOrder()).toEqual([11, 12]);
  });

  it("aborts an unmounted request and ignores its stale response after a new mount", async () => {
    let resolve!: (value: unknown) => void;
    const oldResponse = new Promise((done) => { resolve = done; });
    mocks.loadAssignableAssessments.mockReturnValueOnce(oldResponse)
      .mockResolvedValueOnce({ ok: true, status: 200, data: [ASSESSMENTS[1]] });
    const first = render(<AssessmentAssignList />);
    const signal = mocks.loadAssignableAssessments.mock.calls[0][0] as AbortSignal;
    first.unmount();
    expect(signal.aborted).toBe(true);
    render(<AssessmentAssignList />);
    await screen.findByRole("table");
    resolve({ ok: true, status: 200, data: [ASSESSMENTS[0]] });
    await oldResponse;
    expect(assessmentOrder()).toEqual([12]);
    expect(screen.queryByText("Earth systems review")).not.toBeInTheDocument();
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
