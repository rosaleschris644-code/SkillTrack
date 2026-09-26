import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mockLoadLinkedStudents = vi.fn();
const mockLoadReportableResults = vi.fn();
const mockCreateRequest = vi.fn();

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
  mockLoadLinkedStudents.mockReset();
  mockLoadReportableResults.mockReset();
  mockCreateRequest.mockReset();
});

describe("ParentReportsListPage", () => {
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

  it("renders a Pending link instead of a request action when a request already exists", async () => {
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
      name: "View Pending report request for Fractions Quiz",
    });
    expect(link).toHaveAttribute("href", "/workspace/reports/41");
    expect(
      screen.queryByRole("button", { name: /request report/i }),
    ).not.toBeInTheDocument();
    expect(row).not.toHaveTextContent("8/10");
    expect(row).not.toHaveTextContent("80%");
  });

  it.each([
    ["Rejected", RESULT_REJECTED, "/workspace/reports/42"],
    ["Approved", RESULT_APPROVED, "/workspace/reports/43"],
  ])(
    "renders the %s request link without protected scores",
    async (label, result, href) => {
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
      expect(
        within(row).getByRole("link", {
          name: `View ${label} report request for Fractions Quiz`,
        }),
      ).toHaveAttribute("href", href);
      expect(row).toHaveTextContent("Sam Student");
      expect(row).not.toHaveTextContent("8/10");
      expect(row).not.toHaveTextContent("80%");
    },
  );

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
    expect(await screen.findByRole("link", { name: /pending/i })).toBeInTheDocument();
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
