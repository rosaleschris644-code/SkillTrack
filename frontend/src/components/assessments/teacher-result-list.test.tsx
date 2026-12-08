import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { TeacherResultList } from "@/components/assessments/teacher-result-list";
import type { TeacherResultListItem } from "@/lib/assessments/types";

function result(overrides: Partial<TeacherResultListItem> = {}): TeacherResultListItem {
  return {
    assignment_id: 50, submission_id: 101, assessment_id: 6, assessment_title: "Science quiz",
    student_id: 10, student_username: "terry.zulu", student_first_name: "Terry", student_last_name: "Zulu",
    status: "SCORED", submitted_at: "2026-10-19T10:00:00Z", earned_points: 1, total_points: 10,
    percentage: 10, attempt_number: 1, is_official: false, grading_pending: false,
    ...overrides,
  };
}

const RESULTS = [result(), result({
  assignment_id: 60, submission_id: 202, student_id: 20,
  student_username: "amy.alpha", student_first_name: "Amy", student_last_name: "Alpha",
  submitted_at: "2026-10-19T20:00:00Z", earned_points: 10, percentage: 100, is_official: true,
}), result({
  assignment_id: 70, submission_id: 303, student_id: 30,
  student_username: "sam.bravo", student_first_name: "Sam", student_last_name: "Bravo",
  submitted_at: "2026-10-19T15:00:00Z", earned_points: 7, percentage: null,
  status: "SUBMITTED", grading_pending: true, attempt_number: 2,
})];

function rows(): HTMLElement[] {
  return within(screen.getByRole("table", { name: "Submitted results" })).getAllByRole("row").slice(1);
}

function submissionOrder(): number[] {
  return rows().map((row) => Number(new URL(within(row).getByRole("link").getAttribute("href")!, "http://localhost").searchParams.get("submissionId")));
}

const fetchMock = vi.fn();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });
afterEach(() => vi.unstubAllGlobals());

describe("TeacherResultList", () => {
  it("renders identities, exact scores, official/attempt labels and submission-specific actions", () => {
    render(<TeacherResultList assessmentId={6} results={RESULTS} />);
    expect(screen.getByText("Amy Alpha")).toBeInTheDocument();
    expect(screen.getByText("amy.alpha")).toBeInTheDocument();
    expect(screen.getByText("Score 1 / 10")).toBeInTheDocument();
    expect(screen.getByText("Percentage 10%")).toBeInTheDocument();
    expect(screen.getByText("Score 10 / 10")).toBeInTheDocument();
    expect(screen.getByText("Percentage 100%")).toBeInTheDocument();
    expect(screen.getByText("Official result")).toBeInTheDocument();
    expect(screen.getByText("Attempt 2")).toBeInTheDocument();
    const pendingRow = screen.getByText("Sam Bravo").closest("tr")!;
    expect(within(pendingRow).getByText("Awaiting teacher review")).toBeInTheDocument();
    expect(within(pendingRow).queryByText(/Score \d|Percentage/)).not.toBeInTheDocument();
    const reviewLink = screen.getByRole("link", { name: "Review Attempt 2 answers for Sam Bravo" });
    expect(reviewLink).toHaveTextContent("Review answers");
    expect(reviewLink).toHaveAttribute("href", "/workspace/assessments/assign/6/results/70?submissionId=303");
    const scoredLink = screen.getByRole("link", { name: "View Attempt 1 result for Amy Alpha" });
    expect(scoredLink).toHaveTextContent("View result");
    expect(scoredLink).toHaveAttribute("href", "/workspace/assessments/assign/6/results/60?submissionId=202");
    for (const link of [reviewLink, scoredLink]) {
      expect(link).toHaveClass("border-input", "min-h-touch", "whitespace-nowrap", "focus-visible:ring-2");
      expect(link).not.toHaveClass("border-transparent");
      expect(link.querySelector("svg.lucide-chevron-right")).toHaveAttribute("aria-hidden", "true");
    }
    expect(rows()[0].querySelector("time")).toHaveAttribute("datetime", RESULTS[1].submitted_at);
    expect(rows()[0].querySelector("time")).not.toHaveTextContent("Date unavailable");
    expect(screen.getByRole("status")).toHaveTextContent("3 of 3 submissions shown");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps multiple attempts for one Student distinct with their original IDs", () => {
    render(<TeacherResultList assessmentId={6} results={[
      result({ is_official: true }), result({ submission_id: 102, attempt_number: 2 }),
    ]} />);
    expect(submissionOrder()).toEqual([102, 101]);
    expect(screen.getAllByText("Terry Zulu")).toHaveLength(2);
    expect(screen.getByRole("link", { name: "View Attempt 1 result for Terry Zulu" })).toHaveAttribute("href", "/workspace/assessments/assign/6/results/50?submissionId=101");
    expect(screen.getByRole("link", { name: "View Attempt 2 result for Terry Zulu" })).toHaveAttribute("href", "/workspace/assessments/assign/6/results/50?submissionId=102");
    expect(screen.getAllByText("Official result")).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent("2 of 2 submissions shown");
  });

  it.each([
    ["student:asc", [202, 303, 101]], ["student:desc", [101, 303, 202]],
    ["submitted:asc", [101, 303, 202]], ["submitted:desc", [202, 303, 101]],
    ["percentage:asc", [101, 202, 303]], ["percentage:desc", [202, 101, 303]],
  ])("sorts by %s across all supplied submissions", async (sort, expected) => {
    const user = userEvent.setup();
    render(<TeacherResultList assessmentId={6} results={RESULTS} />);
    expect(screen.getByLabelText("Sort results")).toHaveValue("submitted:desc");
    expect(submissionOrder()).toEqual([202, 303, 101]);
    await user.selectOptions(screen.getByLabelText("Sort results"), sort);
    expect(submissionOrder()).toEqual(expected);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("preserves full frozen arrays and descending numeric submission ties for every sort", async () => {
    const ids = [2, 100, 1, 12, 10, 9, 8, 7, 6, 5, 4, 3];
    const records = ids.map((submission_id) => Object.freeze(result({ submission_id })));
    Object.freeze(records);
    const user = userEvent.setup();
    render(<TeacherResultList assessmentId={6} results={records} />);
    for (const sort of ["student:asc", "student:desc", "submitted:asc", "submitted:desc", "percentage:asc", "percentage:desc"]) {
      await user.selectOptions(screen.getByLabelText("Sort results"), sort);
      expect(submissionOrder()).toEqual([100, 12, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
    }
    expect(records.map((item) => item.submission_id)).toEqual(ids);
    expect(screen.getByRole("status")).toHaveTextContent("12 of 12 submissions shown");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ["same millisecond", "2026-10-19T00:00:00.123100Z", "2026-10-19T00:00:00.123900Z"],
    ["sixth fractional digit", "2026-10-19T00:00:00.123100Z", "2026-10-19T00:00:00.123101Z"],
    ["offsets crossing dates", "2026-10-19T08:00:00.123100+08:00", "2026-10-18T19:00:00.123101-05:00"],
    ["pre-epoch", "1969-12-31T23:59:59.123100Z", "1969-12-31T23:59:59.123101Z"],
    ["large epoch values", "9999-10-19T00:00:00.123100Z", "9999-10-19T00:00:00.123101Z"],
  ])("sorts actual microsecond instants: %s", async (_label, earlier, later) => {
    const records = [result({ submission_id: 9, submitted_at: earlier }), result({ submission_id: 2, submitted_at: later })];
    Object.freeze(records);
    const user = userEvent.setup();
    render(<TeacherResultList assessmentId={6} results={records} />);
    expect(submissionOrder()).toEqual([2, 9]);
    await user.selectOptions(screen.getByLabelText("Sort results"), "submitted:asc");
    expect(submissionOrder()).toEqual([9, 2]);
    await user.selectOptions(screen.getByLabelText("Sort results"), "submitted:desc");
    expect(submissionOrder()).toEqual([2, 9]);
    expect(records.map((item) => item.submission_id)).toEqual([9, 2]);
  });

  it("preserves backend ID-descending ties for equal instants across timezone offsets", async () => {
    const user = userEvent.setup();
    render(<TeacherResultList assessmentId={6} results={[
      result({ submission_id: 2, submitted_at: "2026-10-19T08:00:00.1231+08:00" }),
      result({ submission_id: 100, submitted_at: "2026-10-19T00:00:00.123100Z" }),
      result({ submission_id: 10, submitted_at: "2026-10-18T19:00:00.123100-05:00" }),
    ]} />);
    expect(submissionOrder()).toEqual([100, 10, 2]);
    await user.selectOptions(screen.getByLabelText("Sort results"), "submitted:asc");
    expect(submissionOrder()).toEqual([100, 10, 2]);
  });

  it.each(["not-a-date", "2026-02-30T00:00:00Z", "2026-10-19T00:00:00", "2026-10-19T00:00:00+99:00", "2026-10-19T00:00:00.1234567Z"])(
    "renders malformed dates safely and sorts them last: %s", async (submitted_at) => {
      const user = userEvent.setup();
      render(<TeacherResultList assessmentId={6} results={[...RESULTS, result({ submission_id: 999, submitted_at })]} />);
      const unavailable = screen.getByText("Date unavailable");
      expect(unavailable).not.toHaveAttribute("datetime");
      expect(submissionOrder().at(-1)).toBe(999);
      await user.selectOptions(screen.getByLabelText("Sort results"), "submitted:asc");
      expect(submissionOrder().at(-1)).toBe(999);
    },
  );

  it("keeps pending/null/nonfinite percentages last in both directions, separate from zero", async () => {
    const records = [
      result({ submission_id: 1, percentage: 0, earned_points: 0 }),
      result({ submission_id: 2, percentage: 2 }), result({ submission_id: 3, percentage: 10 }),
      result({ submission_id: 4, percentage: 100 }), result({ submission_id: 5, percentage: null }),
      result({ submission_id: 6, percentage: 99, grading_pending: true, status: "SUBMITTED" }),
      result({ submission_id: 7, percentage: NaN }), result({ submission_id: 8, percentage: Infinity }),
    ];
    const user = userEvent.setup();
    render(<TeacherResultList assessmentId={6} results={records} />);
    await user.selectOptions(screen.getByLabelText("Sort results"), "percentage:asc");
    expect(submissionOrder()).toEqual([1, 2, 3, 4, 8, 7, 6, 5]);
    await user.selectOptions(screen.getByLabelText("Sort results"), "percentage:desc");
    expect(submissionOrder()).toEqual([4, 3, 2, 1, 8, 7, 6, 5]);
    expect(screen.getAllByText("Percentage 0%")).toHaveLength(1);
    expect(screen.queryByText("Percentage 99%")).not.toBeInTheDocument();
    expect(screen.getAllByText("Percentage unavailable")).toHaveLength(3);
    await user.selectOptions(screen.getByLabelText("Review status"), "pending");
    expect(submissionOrder()).toEqual([6]);
    expect(screen.queryByText(/Score \d|Percentage \d/)).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Review status"), "scored");
    expect(submissionOrder()).toHaveLength(7);
    expect(submissionOrder()).not.toContain(6);
    expect(submissionOrder()).toContain(5); // Null is not used to infer review status.
  });

  it.each([" AMY   ALPHA ", "amy.alpha", "ALPHA", "Amy"])("searches normalized Student identities locally: %s", (search) => {
    render(<TeacherResultList assessmentId={6} results={RESULTS} />);
    fireEvent.change(screen.getByLabelText("Search results"), { target: { value: search } });
    expect(submissionOrder()).toEqual([202]);
    expect(screen.getByRole("status")).toHaveTextContent("1 of 3 submissions shown");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("falls back to username when Student names are blank", () => {
    render(<TeacherResultList assessmentId={6} results={[result({ student_first_name: "  ", student_last_name: "" })]} />);
    expect(screen.getByRole("link", { name: "View Attempt 1 result for terry.zulu" })).toBeInTheDocument();
    expect(within(rows()[0]).getAllByText("terry.zulu")).toHaveLength(2);
  });

  it("combines local search/filter/sort, distinguishes no matches and resets without requests", async () => {
    const user = userEvent.setup();
    render(<TeacherResultList assessmentId={6} results={RESULTS} />);
    await user.selectOptions(screen.getByLabelText("Review status"), "scored");
    await user.selectOptions(screen.getByLabelText("Sort results"), "percentage:asc");
    expect(submissionOrder()).toEqual([101, 202]);
    await user.type(screen.getByLabelText("Search results"), "amy");
    expect(submissionOrder()).toEqual([202]);
    await user.selectOptions(screen.getByLabelText("Review status"), "pending");
    expect(screen.getByText("No results match your search or filter.")).toBeInTheDocument();
    expect(screen.queryByText("No submitted results yet.")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("0 of 3 submissions shown");
    await user.click(screen.getByRole("button", { name: "Reset controls" }));
    expect(screen.getByLabelText("Search results")).toHaveValue("");
    expect(screen.getByLabelText("Review status")).toHaveValue("all");
    expect(screen.getByLabelText("Sort results")).toHaveValue("submitted:desc");
    expect(submissionOrder()).toEqual([202, 303, 101]);
    expect(screen.queryByRole("button", { name: "Reset controls" })).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps the genuine empty state and handles later prop updates without losing attempts", () => {
    const view = render(<TeacherResultList assessmentId={6} results={[]} />);
    expect(screen.getByText("No submitted results yet.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    view.rerender(<TeacherResultList assessmentId={6} results={RESULTS} />);
    expect(submissionOrder()).toEqual([202, 303, 101]);
    view.rerender(<TeacherResultList assessmentId={6} results={[RESULTS[0]]} />);
    expect(submissionOrder()).toEqual([101]);
    expect(screen.queryByText("Amy Alpha")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("1 of 1 submissions shown");
  });

  it("provides scoped native columns, accurate sort state, stacked labels and accessible actions", async () => {
    const longName = "LongName".repeat(25);
    const username = "longusername".repeat(20);
    const user = userEvent.setup();
    render(<TeacherResultList assessmentId={6} results={[result({ student_first_name: longName, student_username: username })]} />);
    const table = screen.getByRole("table", { name: "Submitted results" });
    const headers = within(table).getAllByRole("columnheader");
    expect(headers.map((header) => header.childNodes[0].textContent)).toEqual(["Student", "Attempt", "Score / Review Status", "Submitted", "Actions"]);
    headers.forEach((header) => expect(header).toHaveAttribute("scope", "col"));
    expect(headers[3]).toHaveAttribute("aria-sort", "descending");
    await user.selectOptions(screen.getByLabelText("Sort results"), "student:asc");
    expect(headers[0]).toHaveAttribute("aria-sort", "ascending");
    expect(headers[3]).toHaveAttribute("aria-sort", "none");
    await user.selectOptions(screen.getByLabelText("Sort results"), "percentage:desc");
    expect(headers[2]).toHaveAttribute("aria-sort", "descending");
    expect(within(table.querySelector("thead")!).queryByRole("button")).not.toBeInTheDocument();
    expect(table.parentElement).toHaveClass("@container");
    expect(table).toHaveClass("block", "@min-[50rem]:table");
    const row = rows()[0];
    expect(row).toHaveClass("grid", "@min-[50rem]:table-row");
    const cells = within(row).getAllByRole("cell");
    expect(cells).toHaveLength(5);
    cells.forEach((cell) => {
      expect(cell).toHaveClass("@min-[50rem]:table-cell");
      expect(cell.querySelector('[aria-hidden="true"]')).toHaveClass("@min-[50rem]:hidden");
    });
    expect(screen.getByText(`${longName} Zulu`)).toHaveClass("[overflow-wrap:anywhere]");
    expect(screen.getByText(username)).toHaveClass("break-all");
    const action = within(row).getByRole("link");
    expect(action).toHaveClass("focus-visible:ring-2");
    action.focus();
    expect(action).toHaveFocus();
    expect(row.querySelectorAll("a")).toHaveLength(1);
    expect(row).not.toHaveAttribute("tabindex");
  });
});
