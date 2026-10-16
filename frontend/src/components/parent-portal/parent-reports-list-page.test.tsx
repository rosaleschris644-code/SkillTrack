import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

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
    ["REJECTED", "Report not approved", "View request"],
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
    expect(heading.closest("section")).toHaveClass("border-b", "py-5");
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
      await screen.findByText(/no verified linked learner/i),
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

    const row = (await screen.findByText("Fractions Quiz")).closest("li")!;
    expect(row.querySelector("article")).toBeInTheDocument();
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

    const row = (await screen.findByText("Fractions Quiz")).closest("li")!;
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
    ["Report not approved", "View request", RESULT_REJECTED, "/workspace/reports/42"],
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

      const row = (await screen.findByText("Fractions Quiz")).closest("li")!;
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
    expect(actions[2].closest("li")).toHaveTextContent("Alex Learner");
    expect(actions[2].closest("li")).not.toHaveTextContent("Sam Student");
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
    [403, "Reports are available only to parents."],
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
