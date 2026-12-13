import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReportableSubmission } from "@/lib/parent-portal/types";

const mockLoadLinkedStudents = vi.fn();
const mockLoadReportableResults = vi.fn();
const mockCreateRequest = vi.fn();
const mockAuth = vi.hoisted(() => ({ user: { id: 4, role: "PARENT" } }));

vi.mock("@/components/auth/use-auth", () => ({ useAuth: () => mockAuth }));

vi.mock("@/lib/parent-portal/client", () => ({
  loadLinkedStudents: (...args: unknown[]) =>
    mockLoadLinkedStudents(...args),
  loadReportableResults: (...args: unknown[]) =>
    mockLoadReportableResults(...args),
  createParentReportRequest: (...args: unknown[]) =>
    mockCreateRequest(...args),
}));

import { ParentReportsListPage } from "@/components/parent-portal/parent-reports-list-page";

const STUDENT = {
  id: 2,
  username: "student.user",
  first_name: "Sam",
  last_name: "Student",
};

const RESULT_NO_REQUEST = {
  id: 17,
  assignment_id: 30,
  assessment_id: 5,
  assessment_title: "Fractions Quiz",
  student: STUDENT,
  submitted_at: "2026-01-01T00:00:00Z",
  earned_points: 8,
  total_points: 10,
  percentage: 80,
  request_id: null,
  request_status: null,
};

const RESULT_PENDING = {
  ...RESULT_NO_REQUEST,
  id: 18,
  request_id: 41,
  request_status: "PENDING" as const,
};

const RESULT_REJECTED = {
  ...RESULT_NO_REQUEST,
  id: 19,
  request_id: 42,
  request_status: "REJECTED" as const,
};

const RESULT_APPROVED = {
  ...RESULT_NO_REQUEST,
  id: 20,
  request_id: 43,
  request_status: "APPROVED" as const,
};

beforeEach(() => {
  mockAuth.user = { id: 4, role: "PARENT" };
  mockLoadLinkedStudents.mockReset();
  mockLoadReportableResults.mockReset();
  mockCreateRequest.mockReset();
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}

function reportRecords(count: number): ReportableSubmission[] {
  return Array.from({ length: count }, (_, index) => ({
    ...RESULT_NO_REQUEST,
    id: 1000 - index,
    assessment_title: `Assessment ${String(index + 1).padStart(2, "0")}`,
    submitted_at: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
  }));
}

function loadRecords(data: ReportableSubmission[]) {
  mockLoadLinkedStudents.mockResolvedValue({ ok: true, status: 200, data: [STUDENT] });
  mockLoadReportableResults.mockResolvedValue({ ok: true, status: 200, data });
}

function pageStatus() {
  return within(screen.getByRole("navigation", { name: "Learner report pages" })).getByRole("status");
}

describe("Parent report compact table and pagination", () => {
  it("keeps duplicate titles distinguishable, exact dates, all status meanings and authorized action routes", async () => {
    const other = { ...STUDENT, id: 3, username: "alex.learner", first_name: "Alex", last_name: "Learner" };
    loadRecords([RESULT_NO_REQUEST, { ...RESULT_PENDING, student: other }, RESULT_APPROVED, { ...RESULT_REJECTED, student: other }]);
    const user = userEvent.setup();
    render(<ParentReportsListPage />);
    const table = await screen.findByRole("table");
    expect(table.closest(".adaptive-records")).not.toHaveClass("op-surface");
    expect(screen.getByRole("navigation", { name: "Learner report pages" })).not.toHaveClass("mt-3");
    const outlineActions = [
      screen.getByRole("link", { name: "Back to dashboard" }),
      screen.getByRole("link", { name: /View report for Fractions Quiz/ }),
      ...screen.getAllByRole("link", { name: /View request for Fractions Quiz/ }),
    ];
    for (const action of outlineActions) {
      expect(action).toHaveClass("border-input");
      expect(action).not.toHaveClass("border-transparent");
    }
    expect(within(table).getAllByRole("columnheader").map((header) => header.textContent)).toEqual(["Assessment", "Learner", "Submitted", "Status", "Action"]);
    within(table).getAllByRole("columnheader").forEach((header) => expect(header).toHaveAttribute("scope", "col"));
    expect(table.querySelector("caption")).toHaveTextContent("Ten records per page");
    const headers = within(table).getAllByRole("rowheader");
    expect(headers.map((header) => header.textContent)).toEqual(Array(4).fill("Fractions Quiz"));
    const rows = headers.map((header) => header.closest("tr")!);
    const labels = ["Not requested", "Waiting for Teacher review", "Report ready", "Report not available"];
    rows.forEach((row, index) => {
      expect(headers[index]).toHaveAttribute("scope", "row");
      expect(within(row).getByText(labels[index])).toHaveAttribute("data-slot", "badge");
      expect(within(row).getByText(labels[index])).toHaveClass("h-auto", "whitespace-normal");
      expect(row.querySelector("time")).toHaveAttribute("datetime", RESULT_NO_REQUEST.submitted_at);
      expect(row.querySelector("time")).toHaveTextContent(new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(RESULT_NO_REQUEST.submitted_at)));
      expect(row).toHaveTextContent(index % 2 === 0 ? "Sam Student" : "Alex Learner");
      expect(row).toHaveTextContent(index % 2 === 0 ? "@student.user" : "@alex.learner");
    });
    expect(within(rows[0]).getByRole("button", { name: "Request report for Fractions Quiz" })).toHaveAccessibleDescription("Sam Student @student.user");
    expect(within(rows[1]).getByRole("link", { name: "View request for Fractions Quiz (Alex Learner)" })).toHaveAttribute("href", "/workspace/reports/41");
    expect(within(rows[2]).getByRole("link", { name: "View report for Fractions Quiz (Sam Student)" })).toHaveAttribute("href", "/workspace/reports/43");
    expect(within(rows[3]).getByRole("link", { name: "View request for Fractions Quiz (Alex Learner)" })).toHaveAttribute("href", "/workspace/reports/42");
    expect(screen.queryByText(/80%|8\/10/)).not.toBeInTheDocument();
    const region = screen.getByRole("region", { name: "Learner reports table" });
    expect(region).toHaveClass("max-w-full", "adaptive-records");
    expect(table).toHaveClass("table-fixed");
    expect(within(rows[0]).getByText("Learner")).toHaveClass("record-field-label");
    screen.getByRole("link", { name: "Back to dashboard" }).focus();
    await user.tab();
    expect(within(rows[0]).getByRole("button")).toHaveFocus();
    for (const row of rows) expect(within(row).getByRole(row === rows[0] ? "button" : "link")).toHaveClass("min-h-touch", "max-w-full", "rounded-control");
    expect(mockCreateRequest).not.toHaveBeenCalled();
  });

  it("traverses 21 records in backend order without mutation or additional GET requests", async () => {
    const data = reportRecords(21);
    const original = JSON.stringify(data);
    data.forEach(Object.freeze);
    Object.freeze(data);
    loadRecords(data);
    const user = userEvent.setup();
    render(<ParentReportsListPage />);
    await screen.findByRole("table");
    const titles = () => screen.getAllByRole("rowheader").map((header) => header.textContent);
    expect(titles()).toEqual(data.slice(0, 10).map((item) => item.assessment_title));
    expect(pageStatus()).toHaveTextContent("Showing 1–10 of 21 records · Page 1 of 3");
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    const seen = [...titles()];
    const next = screen.getByRole("button", { name: "Next" });
    next.focus();
    await user.keyboard("{Enter}");
    expect(titles()).toEqual(data.slice(10, 20).map((item) => item.assessment_title));
    expect(pageStatus()).toHaveTextContent("Showing 11–20 of 21 records · Page 2 of 3");
    seen.push(...titles());
    await user.click(next);
    expect(titles()).toEqual([data[20].assessment_title]);
    seen.push(...titles());
    expect(pageStatus()).toHaveTextContent("Showing 21–21 of 21 records · Page 3 of 3");
    expect(next).toBeDisabled();
    expect(seen).toEqual(data.map((item) => item.assessment_title));
    const previous = screen.getByRole("button", { name: "Previous" });
    previous.focus();
    await user.keyboard("{Enter}");
    expect(pageStatus()).toHaveTextContent("Page 2 of 3");
    await user.click(previous);
    expect(pageStatus()).toHaveTextContent("Page 1 of 3");
    expect(previous).toBeDisabled();
    expect(JSON.stringify(data)).toBe(original);
    expect(mockLoadLinkedStudents).toHaveBeenCalledTimes(1);
    expect(mockLoadReportableResults).toHaveBeenCalledTimes(1);
    expect(mockCreateRequest).not.toHaveBeenCalled();
  });

  it.each([0, 1, 10, 11, 20, 21])("handles %i records and final-page boundaries", async (count) => {
    loadRecords(reportRecords(count));
    const user = userEvent.setup();
    render(<ParentReportsListPage />);
    if (count === 0) {
      await screen.findByText("No submitted results are available to request yet.");
      expect(screen.queryByRole("navigation", { name: "Learner report pages" })).not.toBeInTheDocument();
      return;
    }
    await screen.findByRole("table");
    expect(screen.getAllByRole("rowheader")).toHaveLength(Math.min(count, 10));
    const lastPage = Math.ceil(count / 10);
    for (let page = 1; page < lastPage; page++) await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getAllByRole("rowheader")).toHaveLength((count - 1) % 10 + 1);
    expect(pageStatus()).toHaveTextContent(`Page ${lastPage} of ${lastPage}`);
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    expect(mockLoadReportableResults).toHaveBeenCalledTimes(1);
  });

  it("keeps every creation action locked across pages while one POST is pending, then releases after a known failure", async () => {
    loadRecords(reportRecords(21));
    const post = deferred<unknown>();
    mockCreateRequest.mockReturnValue(post.promise);
    const user = userEvent.setup();
    render(<ParentReportsListPage />);
    await user.click(await screen.findByRole("button", { name: "Request report for Assessment 01" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    const buttons = screen.getAllByRole("button", { name: /Request report for/ });
    buttons.forEach((button) => expect(button).toBeDisabled());
    await user.click(buttons[0]);
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("button", { name: "Request report for Assessment 21" })).toBeDisabled();
    expect(screen.getByText("Requesting report. Other report requests are temporarily unavailable.")).toHaveAttribute("role", "status");
    expect(mockCreateRequest).toHaveBeenCalledExactlyOnceWith(1000, expect.any(AbortSignal));
    expect(mockLoadReportableResults).toHaveBeenCalledTimes(1);
    await act(async () => post.resolve({ ok: false, status: 503, error: null }));
    expect(screen.getByRole("button", { name: "Request report for Assessment 21" })).toBeEnabled();
    expect(pageStatus()).toHaveTextContent("Page 3 of 3");
    expect(screen.getByRole("alert")).toHaveTextContent("We could not submit this request. Please try again.");
    expect(mockCreateRequest).toHaveBeenCalledTimes(1);
  });

  it("refreshes the authorized list after an off-page POST succeeds without resetting the chosen page", async () => {
    const data = reportRecords(21);
    loadRecords(data);
    const post = deferred<unknown>();
    const refresh = deferred<unknown>();
    mockLoadReportableResults.mockReset().mockResolvedValueOnce({ ok: true, status: 200, data }).mockReturnValueOnce(refresh.promise);
    mockCreateRequest.mockReturnValue(post.promise);
    const user = userEvent.setup();
    render(<ParentReportsListPage />);
    await user.click(await screen.findByRole("button", { name: "Request report for Assessment 01" }));
    const signal = mockCreateRequest.mock.calls[0][1] as AbortSignal;
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(signal.aborted).toBe(false);
    await act(async () => post.resolve({ ok: true, status: 201, data: { id: 88, status: "PENDING" } }));
    await screen.findByText("Loading your reports.");
    await act(async () => refresh.resolve({ ok: true, status: 200, data: data.map((item, index) => index === 0 ? { ...item, request_id: 88, request_status: "PENDING" } : item) }));
    expect(pageStatus()).toHaveTextContent("Showing 11–20 of 21 records · Page 2 of 3");
    expect(screen.getByRole("button", { name: "Request report for Assessment 11" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(screen.getByRole("link", { name: "View request for Assessment 01 (Sam Student)" })).toHaveAttribute("href", "/workspace/reports/88");
    expect(screen.queryByRole("button", { name: "Request report for Assessment 01" })).not.toBeInTheDocument();
    expect(mockCreateRequest).toHaveBeenCalledExactlyOnceWith(1000, signal);
    expect(mockLoadReportableResults).toHaveBeenCalledTimes(2);
  });

  it.each([21, 4, 0])("retains or clamps the page after a successful POST refresh returns %i records", async (count) => {
    const data = reportRecords(21);
    loadRecords(data);
    const refresh = deferred<unknown>();
    mockLoadReportableResults.mockReset().mockResolvedValueOnce({ ok: true, status: 200, data }).mockReturnValueOnce(refresh.promise);
    mockCreateRequest.mockResolvedValue({ ok: true, status: 201, data: { id: 88, status: "PENDING" } });
    const user = userEvent.setup();
    render(<ParentReportsListPage />);
    await screen.findByRole("table");
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Request report for Assessment 21" }));
    await screen.findByText("Loading your reports.");
    expect(screen.queryByRole("navigation", { name: "Learner report pages" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Request report for/ })).not.toBeInTheDocument();
    const fresh = data.map((item, index) => index === 20 ? { ...item, request_id: 88, request_status: "PENDING" as const } : item).slice(0, count);
    await act(async () => refresh.resolve({ ok: true, status: 200, data: fresh }));
    if (count === 0) {
      expect(screen.getByText("No submitted results are available to request yet.")).toBeInTheDocument();
      expect(screen.queryByRole("table")).not.toBeInTheDocument();
    } else if (count === 4) {
      expect(pageStatus()).toHaveTextContent("Showing 1–4 of 4 records · Page 1 of 1");
      expect(screen.queryByText("Assessment 21")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    } else {
      expect(pageStatus()).toHaveTextContent("Showing 21–21 of 21 records · Page 3 of 3");
      expect(screen.getByText("Waiting for Teacher review")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "View request for Assessment 21 (Sam Student)" })).toHaveAttribute("href", "/workspace/reports/88");
    }
    expect(mockCreateRequest).toHaveBeenCalledExactlyOnceWith(980, expect.any(AbortSignal));
    expect(mockLoadReportableResults).toHaveBeenCalledTimes(2);
    expect(mockLoadLinkedStudents).toHaveBeenCalledTimes(2);
  });

  it("retains the changed page through uncertain POST reconciliation and permits GET-only recovery after a failed refresh", async () => {
    const data = reportRecords(21);
    loadRecords(data);
    const post = deferred<unknown>();
    const failedRefresh = deferred<unknown>();
    const retryRefresh = deferred<unknown>();
    mockLoadReportableResults.mockReset().mockResolvedValueOnce({ ok: true, status: 200, data })
      .mockReturnValueOnce(failedRefresh.promise).mockReturnValueOnce(retryRefresh.promise);
    mockCreateRequest.mockReturnValue(post.promise);
    const user = userEvent.setup();
    render(<ParentReportsListPage />);
    await user.click(await screen.findByRole("button", { name: "Request report for Assessment 01" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await act(async () => post.reject(new TypeError("PRIVATE lost response")));
    expect(screen.getByRole("status")).toHaveTextContent("Checking report request status.");
    expect(screen.queryByRole("button", { name: /Request report for/ })).not.toBeInTheDocument();
    await act(async () => failedRefresh.resolve({ ok: false, status: 503 }));
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Refresh status" }));
    expect(mockCreateRequest).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/PRIVATE/)).not.toBeInTheDocument();
    const fresh = data.map((item, index) => index === 0 ? { ...item, request_id: 88, request_status: "PENDING" as const } : item);
    await act(async () => retryRefresh.resolve({ ok: true, status: 200, data: fresh }));
    expect(pageStatus()).toHaveTextContent("Page 3 of 3");
    expect(screen.getByRole("button", { name: "Request report for Assessment 21" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Previous" }));
    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(screen.getByRole("link", { name: "View request for Assessment 01 (Sam Student)" })).toHaveAttribute("href", "/workspace/reports/88");
    expect(screen.queryByRole("button", { name: "Request report for Assessment 01" })).not.toBeInTheDocument();
    expect(mockCreateRequest).toHaveBeenCalledTimes(1);
    expect(mockLoadReportableResults).toHaveBeenCalledTimes(3);
  });

  it("resets pages and aborts an off-page mutation when Parent identity changes, ignoring its later success", async () => {
    loadRecords(reportRecords(21));
    const post = deferred<unknown>();
    mockCreateRequest.mockReturnValue(post.promise);
    const user = userEvent.setup();
    const view = render(<ParentReportsListPage />);
    await screen.findByRole("table");
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Request report for Assessment 21" }));
    const signal = mockCreateRequest.mock.calls[0][1] as AbortSignal;
    mockAuth.user = { id: 9, role: "PARENT" };
    mockLoadReportableResults.mockResolvedValue({ ok: true, status: 200, data: [{ ...RESULT_NO_REQUEST, assessment_title: "New Parent record" }] });
    view.rerender(<ParentReportsListPage />);
    expect(signal.aborted).toBe(true);
    await screen.findByText("New Parent record");
    expect(pageStatus()).toHaveTextContent("Page 1 of 1");
    expect(screen.queryByText("Assessment 21")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Request report for New Parent record" })).toBeEnabled();
    await act(async () => post.resolve({ ok: true, status: 201, data: { id: 88, status: "PENDING" } }));
    expect(screen.queryByText("Waiting for Teacher review")).not.toBeInTheDocument();
    expect(mockLoadReportableResults).toHaveBeenCalledTimes(2);
  });

  it("wraps long learner identities and handles malformed submission dates defensively", async () => {
    const username = "LongUnbrokenUsername".repeat(15);
    loadRecords([{ ...RESULT_NO_REQUEST, student: { ...STUDENT, username, first_name: "", last_name: "" }, submitted_at: "invalid" }]);
    render(<ParentReportsListPage />);
    await screen.findByRole("table");
    expect(screen.getByText(username).closest("td")).toHaveClass("[overflow-wrap:anywhere]");
    expect(screen.getByText("Date unavailable")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Request report for Fractions Quiz" })).toHaveAccessibleDescription(`${username} @${username}`);
  });
});

describe("ParentReportsListPage", () => {
  function loadInitialResult() {
    mockLoadLinkedStudents.mockResolvedValue({ ok: true, status: 200, data: [STUDENT] });
    mockLoadReportableResults.mockResolvedValueOnce({ ok: true, status: 200, data: [RESULT_NO_REQUEST] });
  }

  it("reconciles a rejected POST to an absent request without retrying it", async () => {
    loadInitialResult();
    mockLoadReportableResults.mockResolvedValueOnce({ ok: true, status: 200, data: [RESULT_NO_REQUEST] });
    mockCreateRequest.mockRejectedValue(new TypeError("Private network diagnostics"));
    const user = userEvent.setup();
    render(<ParentReportsListPage />);
    await user.click(await screen.findByRole("button", { name: /request report/i }));
    expect(await screen.findByText("The list has been refreshed. Check the current request status below."))
      .toHaveAttribute("role", "alert");
    expect(screen.getByRole("button", { name: /request report/i })).toBeEnabled();
    expect(mockCreateRequest).toHaveBeenCalledTimes(1);
    expect(mockCreateRequest.mock.calls[0][0]).toBe(17);
    expect(mockLoadReportableResults).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/Private network diagnostics/)).not.toBeInTheDocument();
  });

  it.each([
    ["PENDING", "Waiting for Teacher review", "View request"],
    ["APPROVED", "Report ready", "View report"],
    ["REJECTED", "Report not available", "View request"],
  ])("uses the reconciled %s state after a lost creation response", async (status, label, action) => {
    loadInitialResult();
    mockLoadReportableResults.mockResolvedValueOnce({
      ok: true, status: 200, data: [{ ...RESULT_NO_REQUEST, request_id: 41, request_status: status }],
    });
    mockCreateRequest.mockRejectedValue(new TypeError("Lost response"));
    const user = userEvent.setup();
    render(<ParentReportsListPage />);
    await user.click(await screen.findByRole("button", { name: /request report/i }));
    expect(await screen.findByText(label)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: `${action} for Fractions Quiz (Sam Student)` }))
      .toHaveAttribute("href", "/workspace/reports/41");
    expect(screen.queryByRole("button", { name: /request report/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/80%|8\/10/)).not.toBeInTheDocument();
    expect(mockCreateRequest).toHaveBeenCalledTimes(1);
  });

  it.each(["rejection", 401, 403, 404, 502, 503])("offers GET-only status refresh if reconciliation fails with %s", async (failure) => {
    loadInitialResult();
    if (failure === "rejection") mockLoadReportableResults.mockRejectedValueOnce(new TypeError("Offline"));
    else mockLoadReportableResults.mockResolvedValueOnce({ ok: false, status: failure });
    mockCreateRequest.mockRejectedValue(new TypeError("Lost response"));
    const refresh = deferred<unknown>();
    mockLoadReportableResults.mockReturnValueOnce(refresh.promise);
    const user = userEvent.setup();
    render(<ParentReportsListPage />);
    await user.click(await screen.findByRole("button", { name: /request report/i }));
    const refreshButton = await screen.findByRole("button", { name: "Refresh status" });
    expect(screen.getByText(/could not confirm whether your request was processed/)).toHaveAttribute("role", "alert");
    expect(screen.queryByRole("button", { name: /request report/i })).not.toBeInTheDocument();
    refreshButton.focus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("status")).toHaveTextContent("Checking report request status.");
    expect(mockCreateRequest).toHaveBeenCalledTimes(1);
    await act(async () => refresh.resolve({ ok: true, status: 200, data: [{ ...RESULT_PENDING, id: 17 }] }));
    expect(await screen.findByText("Waiting for Teacher review")).toBeInTheDocument();
    expect(mockCreateRequest).toHaveBeenCalledTimes(1);
    expect(mockLoadReportableResults).toHaveBeenCalledTimes(3);
  });

  it("locks all creation actions synchronously until the in-flight POST settles", async () => {
    mockLoadLinkedStudents.mockResolvedValue({ ok: true, status: 200, data: [STUDENT] });
    mockLoadReportableResults.mockResolvedValue({ ok: true, status: 200, data: [RESULT_NO_REQUEST, { ...RESULT_NO_REQUEST, id: 18, assessment_title: "Other Quiz" }] });
    const post = deferred<unknown>();
    mockCreateRequest.mockReturnValue(post.promise);
    render(<ParentReportsListPage />);
    const first = await screen.findByRole("button", { name: "Request report for Fractions Quiz" });
    const second = screen.getByRole("button", { name: "Request report for Other Quiz" });
    act(() => { first.click(); second.click(); first.click(); });
    expect(mockCreateRequest).toHaveBeenCalledTimes(1);
    expect(first).toBeDisabled();
    expect(second).toBeDisabled();
    await act(async () => post.resolve({ ok: false, status: 503, error: null }));
    expect(first).toBeEnabled();
    expect(second).toBeEnabled();
  });

  it("aborts an unmounted POST and ignores its later rejection", async () => {
    loadInitialResult();
    const post = deferred<unknown>();
    mockCreateRequest.mockReturnValue(post.promise);
    const user = userEvent.setup();
    const view = render(<ParentReportsListPage />);
    await user.click(await screen.findByRole("button", { name: /request report/i }));
    const signal = mockCreateRequest.mock.calls[0][1] as AbortSignal;
    view.unmount();
    expect(signal.aborted).toBe(true);
    await act(async () => post.reject(new TypeError("Late rejection")));
    expect(mockLoadReportableResults).toHaveBeenCalledTimes(1);
  });

  it("discards an old Parent's reconciliation when the authenticated identity changes", async () => {
    loadInitialResult();
    const oldRefresh = deferred<unknown>();
    mockLoadReportableResults.mockReturnValueOnce(oldRefresh.promise);
    mockCreateRequest.mockRejectedValue(new TypeError("Lost response"));
    const user = userEvent.setup();
    const view = render(<ParentReportsListPage />);
    await user.click(await screen.findByRole("button", { name: /request report/i }));
    await screen.findByText("Checking report request status.");
    const signal = mockLoadReportableResults.mock.calls[1][0] as AbortSignal;
    mockAuth.user = { id: 9, role: "PARENT" };
    mockLoadReportableResults.mockResolvedValueOnce({ ok: true, status: 200, data: [] });
    view.rerender(<ParentReportsListPage />);
    expect(signal.aborted).toBe(true);
    expect(await screen.findByText(/No submitted results/)).toBeInTheDocument();
    await act(async () => oldRefresh.resolve({ ok: true, status: 200, data: [RESULT_APPROVED] }));
    expect(screen.queryByText("Report ready")).not.toBeInTheDocument();
    expect(screen.queryByText("Fractions Quiz")).not.toBeInTheDocument();
    expect(mockCreateRequest).toHaveBeenCalledTimes(1);
  });

  it.each([401, 403, 404, 409, 502, 503])("preserves known POST HTTP %s errors and releases the action", async (status) => {
    loadInitialResult();
    mockCreateRequest.mockResolvedValue({ ok: false, status, error: { code: "safe", detail: "Safe response error." } });
    const user = userEvent.setup();
    render(<ParentReportsListPage />);
    await user.click(await screen.findByRole("button", { name: /request report/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Safe response error.");
    expect(screen.getByRole("button", { name: /request report/i })).toBeEnabled();
    expect(mockLoadReportableResults).toHaveBeenCalledTimes(1);
  });

  it("uses a compact page introduction and links back to the dashboard", () => {
    mockLoadLinkedStudents.mockReturnValue(new Promise(() => {}));
    mockLoadReportableResults.mockReturnValue(new Promise(() => {}));

    render(<ParentReportsListPage />);

    const heading = screen.getByRole("heading", { name: "Learner reports" });
    expect(heading.closest("header")).toHaveClass("op-page-header");
    expect(
      screen.getByText(
        "Request teacher-approved reports for submitted learner results and track each request.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to dashboard" }),
    ).toHaveAttribute("href", "/workspace");
    expect(screen.queryByText("Reports")).not.toBeInTheDocument();
    expect(screen.getByText("Loading your reports.")).toBeInTheDocument();
  });

  it("shows a loading state before data resolves", () => {
    mockLoadLinkedStudents.mockReturnValue(new Promise(() => {}));
    mockLoadReportableResults.mockReturnValue(new Promise(() => {}));

    render(<ParentReportsListPage />);

    expect(screen.getByText("Loading your reports.")).toBeInTheDocument();
  });

  it("shows an empty state when there is no verified linked child", async () => {
    mockLoadLinkedStudents.mockResolvedValue({ ok: true, status: 200, data: [] });
    mockLoadReportableResults.mockResolvedValue({ ok: true, status: 200, data: [] });

    render(<ParentReportsListPage />);

    expect(
      await screen.findByRole("heading", { name: "No verified linked learner" }),
    ).toBeInTheDocument();
  });

  it("shows an empty state when there are no submitted results", async () => {
    mockLoadLinkedStudents.mockResolvedValue({
      ok: true,
      status: 200,
      data: [STUDENT],
    });
    mockLoadReportableResults.mockResolvedValue({
      ok: true,
      status: 200,
      data: [],
    });

    render(<ParentReportsListPage />);

    expect(
      await screen.findByText(/no submitted results/i),
    ).toBeInTheDocument();
  });

  it("shows an error state and supports retry", async () => {
    mockLoadLinkedStudents.mockResolvedValueOnce({ ok: false, status: 503 });
    mockLoadReportableResults.mockResolvedValueOnce({ ok: false, status: 503 });
    mockLoadLinkedStudents.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: [STUDENT],
    });
    mockLoadReportableResults.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: [RESULT_NO_REQUEST],
    });
    const user = userEvent.setup();

    render(<ParentReportsListPage />);

    expect(
      await screen.findByText(
        "SkillTrack is temporarily unavailable. Please try again.",
      ),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /try again/i }));

    expect(await screen.findByText("Fractions Quiz")).toBeInTheDocument();
  });

  it("renders a result with a Request report action when no request exists", async () => {
    mockLoadLinkedStudents.mockResolvedValue({
      ok: true,
      status: 200,
      data: [STUDENT],
    });
    mockLoadReportableResults.mockResolvedValue({
      ok: true,
      status: 200,
      data: [RESULT_NO_REQUEST],
    });

    render(<ParentReportsListPage />);

    const row = (await screen.findByText("Fractions Quiz")).closest("tr")!;
    expect(within(row).getByRole("rowheader")).toBeInTheDocument();
    expect(
      within(row).getByRole("group", { name: "Actions for Fractions Quiz" }),
    ).toBeInTheDocument();
    expect(
      within(row).getByRole("button", {
        name: "Request report for Fractions Quiz",
      }),
    ).toBeInTheDocument();
    expect(row).toHaveTextContent("Sam Student");
    expect(row).not.toHaveTextContent("8/10");
    expect(row).not.toHaveTextContent("80%");
  });

  it("shows Teacher review status and a View request action for a pending request", async () => {
    mockLoadLinkedStudents.mockResolvedValue({
      ok: true,
      status: 200,
      data: [STUDENT],
    });
    mockLoadReportableResults.mockResolvedValue({
      ok: true,
      status: 200,
      data: [RESULT_PENDING],
    });

    render(<ParentReportsListPage />);

    const row = (await screen.findByText("Fractions Quiz")).closest("tr")!;
    const link = within(row).getByRole("link", {
      name: "View request for Fractions Quiz (Sam Student)",
    });
    expect(link).toHaveTextContent("View request");
    expect(within(row).getByText("Waiting for Teacher review")).toBeInTheDocument();
    expect(within(row).queryByText("Report ready")).not.toBeInTheDocument();
    expect(link).toHaveAttribute("href", "/workspace/reports/41");
    expect(
      screen.queryByRole("button", { name: /request report/i }),
    ).not.toBeInTheDocument();
    expect(row).not.toHaveTextContent("8/10");
    expect(row).not.toHaveTextContent("80%");
  });

  it.each([
    ["Report not available", "View request", RESULT_REJECTED, "/workspace/reports/42"],
    ["Report ready", "View report", RESULT_APPROVED, "/workspace/reports/43"],
  ])(
    "renders the %s request link without protected scores",
    async (label, action, result, href) => {
      mockLoadLinkedStudents.mockResolvedValue({
        ok: true,
        status: 200,
        data: [STUDENT],
      });
      mockLoadReportableResults.mockResolvedValue({
        ok: true,
        status: 200,
        data: [result],
      });

      render(<ParentReportsListPage />);

      const row = (await screen.findByText("Fractions Quiz")).closest("tr")!;
      expect(within(row).getByText(label)).toBeInTheDocument();
      const link = within(row).getByRole("link", {
        name: `${action} for Fractions Quiz (Sam Student)`,
      });
      expect(link).toHaveAttribute("href", href);
      expect(link).toHaveTextContent(action);
      expect(within(row).queryByRole("button")).not.toBeInTheDocument();
      expect(row).toHaveTextContent("Sam Student");
      expect(row).not.toHaveTextContent("8/10");
      expect(row).not.toHaveTextContent("80%");
    },
  );

  it("keeps report actions keyboard accessible in result order across learners", async () => {
    const otherStudent = { ...STUDENT, id: 3, username: "other.student", first_name: "Alex", last_name: "Learner" };
    mockLoadLinkedStudents.mockResolvedValue({ ok: true, status: 200, data: [STUDENT, otherStudent] });
    mockLoadReportableResults.mockResolvedValue({
      ok: true, status: 200, data: [
        RESULT_NO_REQUEST,
        RESULT_PENDING,
        { ...RESULT_APPROVED, student: otherStudent },
        RESULT_REJECTED,
      ],
    });
    const user = userEvent.setup();
    render(<ParentReportsListPage />);

    const requestButton = await screen.findByRole("button", { name: "Request report for Fractions Quiz" });
    const actions = [
      requestButton,
      screen.getAllByRole("link", { name: "View request for Fractions Quiz (Sam Student)" })[0],
      screen.getByRole("link", { name: "View report for Fractions Quiz (Alex Learner)" }),
      screen.getAllByRole("link", { name: "View request for Fractions Quiz (Sam Student)" })[1],
    ];
    // Pending and rejected requests intentionally share action text, not IDs.
    expect(actions[1]).toHaveAttribute("href", "/workspace/reports/41");
    expect(actions[2]).toHaveAttribute("href", "/workspace/reports/43");
    expect(actions[3]).toHaveAttribute("href", "/workspace/reports/42");
    expect(actions[2].closest("tr")).toHaveTextContent("Alex Learner");
    expect(actions[2].closest("tr")).not.toHaveTextContent("Sam Student");
    for (const action of [screen.getByRole("link", { name: "Back to dashboard" }), ...actions]) {
      await user.tab();
      expect(action).toHaveFocus();
    }
    expect(mockCreateRequest).not.toHaveBeenCalled();
  });

  it("preserves a long assessment title and username context when names are absent", async () => {
    const title = "LongAssessmentTitle".repeat(12);
    const student = { ...STUDENT, first_name: "", last_name: "" };
    mockLoadLinkedStudents.mockResolvedValue({ ok: true, status: 200, data: [student] });
    mockLoadReportableResults.mockResolvedValue({
      ok: true, status: 200,
      data: [{ ...RESULT_APPROVED, student, assessment_title: title }],
    });
    render(<ParentReportsListPage />);

    const heading = await screen.findByText(title);
    expect(heading).toHaveClass("break-words");
    const link = screen.getByRole("link", { name: `View report for ${title} (student.user)` });
    expect(link).toHaveTextContent("View report");
    expect(link).toHaveAttribute("href", "/workspace/reports/43");
  });

  it.each([
    [401, "Your session has expired. Sign in again."],
    [403, "Your account does not have permission to access these reports."],
  ])("preserves safe HTTP %s errors without report actions", async (status, message) => {
    mockLoadLinkedStudents.mockResolvedValue({ ok: true, status: 200, data: [STUDENT] });
    mockLoadReportableResults.mockResolvedValue({ ok: false, status });
    render(<ParentReportsListPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.queryByRole("link", { name: /view (request|report)/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /request report/i })).not.toBeInTheDocument();
  });

  it("keeps the request action disabled while creation is pending", async () => {
    mockLoadLinkedStudents.mockResolvedValue({ ok: true, status: 200, data: [STUDENT] });
    mockLoadReportableResults.mockResolvedValue({ ok: true, status: 200, data: [RESULT_NO_REQUEST] });
    mockCreateRequest.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    render(<ParentReportsListPage />);

    const button = await screen.findByRole("button", { name: /request report/i });
    await user.click(button);
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent("Requesting…");
    await user.click(button);
    expect(mockCreateRequest).toHaveBeenCalledTimes(1);
    expect(mockLoadReportableResults).toHaveBeenCalledTimes(1);
  });

  it("requests a report and reloads the list on success", async () => {
    mockLoadLinkedStudents.mockResolvedValue({
      ok: true,
      status: 200,
      data: [STUDENT],
    });
    mockLoadReportableResults.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: [RESULT_NO_REQUEST],
    });
    mockLoadReportableResults.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: [RESULT_PENDING],
    });
    mockCreateRequest.mockResolvedValue({
      ok: true,
      status: 201,
      data: { id: 41, status: "PENDING" },
    });
    const user = userEvent.setup();

    render(<ParentReportsListPage />);

    await user.click(
      await screen.findByRole("button", { name: /request report/i }),
    );

    await waitFor(() => expect(mockCreateRequest).toHaveBeenCalledTimes(1));
    expect(mockCreateRequest.mock.calls[0][0]).toBe(17);
    expect(await screen.findByText("Waiting for Teacher review")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View request for Fractions Quiz (Sam Student)" }))
      .toHaveAttribute("href", "/workspace/reports/41");
    expect(mockLoadReportableResults).toHaveBeenCalledTimes(2);
    expect(mockLoadLinkedStudents).toHaveBeenCalledTimes(2);
  });

  it("shows an inline error when the request action fails", async () => {
    mockLoadLinkedStudents.mockResolvedValue({
      ok: true,
      status: 200,
      data: [STUDENT],
    });
    mockLoadReportableResults.mockResolvedValue({
      ok: true,
      status: 200,
      data: [RESULT_NO_REQUEST],
    });
    mockCreateRequest.mockResolvedValue({
      ok: false,
      status: 409,
      error: {
        code: "parent_report_request.already_exists",
        detail: "A report request already exists for this result.",
      },
    });
    const user = userEvent.setup();

    render(<ParentReportsListPage />);

    await user.click(
      await screen.findByRole("button", { name: /request report/i }),
    );

    expect(
      await screen.findByText(
        "A report request already exists for this result.",
      ),
    ).toBeInTheDocument();
  });
});
