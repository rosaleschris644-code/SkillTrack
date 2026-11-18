import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent } from "@testing-library/react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mockLoadDetail = vi.fn();
const mockDownloadPdf = vi.fn();
const mockCreateObjectURL = vi.fn();
const mockRevokeObjectURL = vi.fn();

vi.mock("@/lib/parent-portal/client", () => ({
  downloadParentReportPdf: (...args: unknown[]) => mockDownloadPdf(...args),
  loadParentReportRequestDetail: (...args: unknown[]) =>
    mockLoadDetail(...args),
}));

import { ParentReportDetailPage } from "@/components/parent-portal/parent-report-detail-page";
import { parseApprovedParentReport } from "@/lib/parent-portal/types";

const STUDENT = {
  id: 2,
  username: "student.user",
  first_name: "Sam",
  last_name: "Student",
};

const BASE_DETAIL = {
  id: 41,
  submission_id: 17,
  assessment_id: 5,
  assessment_title: "Fractions Quiz",
  submitted_at: "2026-01-01T00:00:00Z",
  created_at: "2026-01-02T00:00:00Z",
  reviewed_at: null,
};

function approvedDetail() {
  return {
    ...BASE_DETAIL,
    status: "APPROVED",
    reviewed_at: "2026-01-03T00:00:00Z",
    report: {
      approved_at: "2026-01-03T08:00:00+08:00" as string | null,
      learner: STUDENT,
      assessment_title: "Fractions Quiz",
      submitted_at: "2026-01-01T00:00:00Z",
      earned_points: 8,
      total_points: 10,
      percentage: 80,
      skill_breakdown: [
        {
          skill_id: 1,
          skill_name: "Fractions",
          earned: 8,
          possible: 10,
          percentage: 80,
          level: "Developing",
        },
      ],
      recommendation: {
        content: {
          summary: "Solid performance overall.",
          strengths: ["Addition"],
          focus_areas: ["Subtraction"],
          recommended_actions: ["Practice subtraction word problems."],
        },
        is_teacher_revised: true,
      },
    },
  };
}

beforeEach(() => {
  vi.restoreAllMocks();
  mockLoadDetail.mockReset();
  mockDownloadPdf.mockReset();
  mockCreateObjectURL.mockReset();
  mockCreateObjectURL.mockReturnValue("blob:skilltrack-report");
  mockRevokeObjectURL.mockReset();
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: mockCreateObjectURL,
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    value: mockRevokeObjectURL,
  });
});

describe("ParentReportDetailPage", () => {
  it("prints only approved web content and shows the shared approval date in UTC", async () => {
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    mockLoadDetail.mockResolvedValue({ ok: true, status: 200, data: approvedDetail() });
    const view = render(<ParentReportDetailPage requestId="41" />);
    fireEvent.click(await screen.findByRole("button", { name: "Print" }));
    expect(print).toHaveBeenCalledTimes(1);
    expect(screen.getByText("2026-01-03 00:00 UTC")).toHaveAttribute("dateTime", "2026-01-03T08:00:00+08:00");
    const report = screen.getByRole("article", { name: "Approved learner report" });
    expect(report).toHaveTextContent("Fractions Quiz");
    expect(report).toHaveTextContent("Solid performance overall.");
    expect(report.querySelector("[data-report-controls]")).toContainElement(screen.getByRole("button", { name: "Print" }));
    expect(view.container.querySelector("style")?.textContent).toContain("@media print");
    expect(view.container.querySelector("style")?.textContent).toContain("display: none !important");
    expect(mockDownloadPdf).not.toHaveBeenCalled();
  });

  it.each(["PENDING", "REJECTED"])("has no Print or approved projection for %s even with supplied report data", async (status) => {
    mockLoadDetail.mockResolvedValue({ ok: true, status: 200, data: { ...approvedDetail(), status } });
    render(<ParentReportDetailPage requestId="41" />);
    await screen.findByText(status === "PENDING" ? "Waiting for teacher review" : "Report not available");
    expect(screen.queryByRole("button", { name: "Print" })).not.toBeInTheDocument();
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
  });

  it("retains legacy missing approval date and absent recommendation without inventing content", async () => {
    const detail = { ...approvedDetail(), report: { ...approvedDetail().report, approved_at: null, recommendation: null } };
    mockLoadDetail.mockResolvedValue({ ok: true, status: 200, data: detail });
    render(<ParentReportDetailPage requestId="41" />);
    expect(await screen.findByText(/Approval date unavailable/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Print" })).toBeEnabled();
    expect(screen.queryByText("Teacher recommendation")).not.toBeInTheDocument();
    expect(parseApprovedParentReport(detail.report)?.approved_at).toBeNull();
    expect(parseApprovedParentReport({ ...detail.report, approved_at: "invalid" })).toBeNull();
  });
  it("shows one visible guide below approved valid skills without changing the supplied levels", async () => {
    const detail = approvedDetail();
    const longName = "LongUnbrokenSkillName".repeat(20);
    detail.report.skill_breakdown.push({ skill_id: 2, skill_name: longName, earned: 1, possible: 8, percentage: 12, level: "Needs Improvement" });
    mockLoadDetail.mockResolvedValue({ ok: true, status: 200, data: detail });
    render(<ParentReportDetailPage requestId="41" />);
    const guide = await screen.findByRole("region", { name: "Skill level guide" });
    const list = screen.getByRole("list", { name: "Skill performance in this assessment" });
    expect(guide).toBeVisible();
    expect(guide.previousElementSibling).toBe(list);
    expect(screen.getAllByRole("region", { name: "Skill level guide" })).toHaveLength(1);
    expect(within(list).getByText("Developing")).toBeInTheDocument();
    expect(within(list).getByText("80%")).toBeInTheDocument();
    expect(within(list).getByText("12%")).toBeInTheDocument();
    expect(within(list).getByText("1 of 8 points")).toBeInTheDocument();
    expect(within(list).getByRole("heading", { name: longName })).toHaveClass("[overflow-wrap:anywhere]");
    expect(screen.getByRole("button", { name: "Download PDF" })).toBeEnabled();
    expect(mockDownloadPdf).not.toHaveBeenCalled();
  });

  it.each(["PENDING", "REJECTED"])("never exposes the guide or protected skills for %s, even if report data is supplied", async (status) => {
    mockLoadDetail.mockResolvedValue({ ok: true, status: 200, data: { ...approvedDetail(), status } });
    render(<ParentReportDetailPage requestId="41" />);
    await screen.findByText(status === "PENDING" ? "Waiting for teacher review" : "Report not available");
    expect(screen.queryByText("Skill level guide")).not.toBeInTheDocument();
    expect(screen.queryByText("Fractions")).not.toBeInTheDocument();
    expect(screen.queryByText("80%")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Download PDF" })).not.toBeInTheDocument();
  });

  it("omits the guide for an approved report with no skills", async () => {
    const detail = approvedDetail();
    detail.report.skill_breakdown = [];
    mockLoadDetail.mockResolvedValue({ ok: true, status: 200, data: detail });
    render(<ParentReportDetailPage requestId="41" />);
    await screen.findByText("Sam Student");
    expect(screen.queryByText("Skill level guide")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download PDF" })).toBeEnabled();
  });

  it("removes the approved guide when switching to a pending report request", async () => {
    mockLoadDetail.mockResolvedValueOnce({ ok: true, status: 200, data: approvedDetail() })
      .mockResolvedValueOnce({ ok: true, status: 200, data: { ...BASE_DETAIL, id: 42, status: "PENDING", report: null } });
    const view = render(<ParentReportDetailPage requestId="41" />);
    await screen.findByRole("region", { name: "Skill level guide" });
    view.rerender(<ParentReportDetailPage requestId="42" />);
    expect(screen.queryByText("Skill level guide")).not.toBeInTheDocument();
    await screen.findByText("Waiting for teacher review");
    expect(screen.queryByRole("region", { name: "Skill level guide" })).not.toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("shows only status for a PENDING request, never report contents", async () => {
    mockLoadDetail.mockResolvedValue({
      ok: true,
      status: 200,
      data: { ...BASE_DETAIL, status: "PENDING", report: null },
    });

    render(<ParentReportDetailPage requestId="41" />);

    expect(await screen.findByText("Waiting for teacher review")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Download PDF" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/skill breakdown/i)).not.toBeInTheDocument();
    expect(screen.queryByText("8")).not.toBeInTheDocument();
  });

  it("shows only status for a REJECTED request, never report contents", async () => {
    mockLoadDetail.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        ...BASE_DETAIL,
        status: "REJECTED",
        reviewed_at: "2026-01-03T00:00:00Z",
        report: null,
      },
    });

    render(<ParentReportDetailPage requestId="41" />);

    expect(await screen.findByText("Report not available")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Download PDF" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/skill breakdown/i)).not.toBeInTheDocument();
  });

  it("renders the full approved report: learner, score, skill breakdown, recommendation", async () => {
    mockLoadDetail.mockResolvedValue({
      ok: true,
      status: 200,
      data: approvedDetail(),
    });

    render(<ParentReportDetailPage requestId="41" />);

    expect(await screen.findByText("Sam Student")).toBeInTheDocument();
    expect(screen.getByText("8")).toBeInTheDocument();
    expect(screen.getByText("10")).toBeInTheDocument();
    expect(screen.getAllByText("80%")).toHaveLength(2);
    expect(screen.getByText("Fractions")).toBeInTheDocument();
    expect(
      screen.getByText("Solid performance overall."),
    ).toBeInTheDocument();
    expect(screen.getByText("Teacher revised")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Download PDF" }),
    ).toBeEnabled();
    const backLinks = screen.getAllByRole("link", { name: "Back to reports" });
    expect(backLinks).toHaveLength(2);
    expect(backLinks.every((link) => link.getAttribute("href") === "/workspace/reports"))
      .toBe(true);
  });

  it("renders valid zero and full skill scores as accessible assessment bars", async () => {
    const detail = approvedDetail();
    detail.report.skill_breakdown = [
      {
        skill_id: 1,
        skill_name: "Fractions",
        earned: 0,
        possible: 5,
        percentage: 0,
        level: "Needs Improvement",
      },
      {
        skill_id: 2,
        skill_name: "Equivalent values",
        earned: 5,
        possible: 5,
        percentage: 100,
        level: "Proficient",
      },
    ];
    mockLoadDetail.mockResolvedValue({ ok: true, status: 200, data: detail });

    render(<ParentReportDetailPage requestId="41" />);

    expect(await screen.findByRole("list", { name: "Skill performance in this assessment" })).toBeInTheDocument();
    const zeroBar = screen.getByRole("progressbar", { name: "Performance for Fractions" });
    expect(zeroBar).toHaveAttribute("aria-valuenow", "0");
    expect(zeroBar).toHaveAttribute("aria-valuetext", "0 of 5 points, 0%");
    expect(screen.getByText("0 of 5 points")).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Skill performance in this assessment" })).getByText("Needs Improvement")).toBeInTheDocument();

    const fullBar = screen.getByRole("progressbar", { name: "Performance for Equivalent values" });
    expect(fullBar).toHaveAttribute("aria-valuenow", "100");
    expect(fullBar).toHaveAttribute("aria-valuetext", "5 of 5 points, 100%");
    expect(screen.getByText("5 of 5 points")).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Skill performance in this assessment" })).getByText("Proficient")).toBeInTheDocument();
    expect(screen.getByText(/does not represent lifetime mastery or progress over time/)).toBeInTheDocument();
  });

  it("omits malformed skill scores rather than rendering impossible bars", async () => {
    const detail = approvedDetail();
    detail.report.skill_breakdown = [
      { skill_id: 1, skill_name: "Over-scored", earned: 11, possible: 10, percentage: 110, level: "Proficient" },
      { skill_id: 2, skill_name: "Mismatched percentage", earned: 5, possible: 10, percentage: 60, level: "Developing" },
      { skill_id: 3, skill_name: "Negative score", earned: -1, possible: 10, percentage: 0, level: "Needs Improvement" },
    ];
    mockLoadDetail.mockResolvedValue({ ok: true, status: 200, data: detail });

    render(<ParentReportDetailPage requestId="41" />);

    expect(await screen.findByText("Sam Student")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Skill performance in this assessment" })).not.toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByText("Over-scored")).not.toBeInTheDocument();
    expect(screen.queryByText("Mismatched percentage")).not.toBeInTheDocument();
    expect(screen.queryByText("Negative score")).not.toBeInTheDocument();
    expect(screen.queryByText("Skill level guide")).not.toBeInTheDocument();
  });

  it("renders no recommendation section when none is approved", async () => {
    mockLoadDetail.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        ...BASE_DETAIL,
        status: "APPROVED",
        reviewed_at: "2026-01-03T00:00:00Z",
        report: {
          learner: STUDENT,
          assessment_title: "Fractions Quiz",
          submitted_at: "2026-01-01T00:00:00Z",
          earned_points: 8,
          total_points: 10,
          percentage: 80,
          skill_breakdown: [],
          recommendation: null,
        },
      },
    });

    render(<ParentReportDetailPage requestId="41" />);

    expect(await screen.findByText("Sam Student")).toBeInTheDocument();
    expect(
      screen.queryByText(/teacher recommendation/i),
    ).not.toBeInTheDocument();
  });

  it("shows an error state for a failed load", async () => {
    mockLoadDetail.mockResolvedValue({ ok: false, status: 404, error: null });

    render(<ParentReportDetailPage requestId="41" />);

    expect(
      await screen.findByText(
        "This report request is unavailable or does not belong to you.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Download PDF" }),
    ).not.toBeInTheDocument();
  });

  it("does not show a download action while detail is loading or invalid", () => {
    mockLoadDetail.mockReturnValue(new Promise(() => undefined));
    const { rerender } = render(<ParentReportDetailPage requestId="41" />);

    expect(screen.getByText("Loading report request.")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Download PDF" }),
    ).not.toBeInTheDocument();

    rerender(<ParentReportDetailPage requestId="invalid" />);
    expect(screen.getByText("Report request unavailable")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Download PDF" }),
    ).not.toBeInTheDocument();
  });

  it("downloads the approved PDF once and releases the object URL", async () => {
    const user = userEvent.setup();
    const pdf = new Blob(["%PDF-1.7"], { type: "application/pdf" });
    mockLoadDetail.mockResolvedValue({
      ok: true,
      status: 200,
      data: approvedDetail(),
    });
    mockDownloadPdf.mockResolvedValue({ ok: true, status: 200, data: pdf });
    let clickedHref = "";
    let clickedFilename = "";
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(
      function (this: HTMLAnchorElement) {
        clickedHref = this.href;
        clickedFilename = this.download;
      },
    );

    render(<ParentReportDetailPage requestId="41" />);
    await user.click(
      await screen.findByRole("button", { name: "Download PDF" }),
    );

    expect(mockDownloadPdf).toHaveBeenCalledTimes(1);
    expect(mockDownloadPdf).toHaveBeenCalledWith(41, expect.any(AbortSignal));
    expect(mockCreateObjectURL).toHaveBeenCalledWith(pdf);
    expect(clickedHref).toBe("blob:skilltrack-report");
    expect(clickedFilename).toBe("skilltrack-report.pdf");
    expect(mockRevokeObjectURL).toHaveBeenCalledWith(
      "blob:skilltrack-report",
    );
  });

  it("prevents duplicate clicks and announces the pending download", async () => {
    const user = userEvent.setup();
    type SuccessResult = { ok: true; status: number; data: Blob };
    let resolveDownload: (result: SuccessResult) => void = () => undefined;
    const pendingDownload = new Promise<SuccessResult>((resolve) => {
      resolveDownload = resolve;
    });
    mockLoadDetail.mockResolvedValue({
      ok: true,
      status: 200,
      data: approvedDetail(),
    });
    mockDownloadPdf.mockReturnValue(pendingDownload);
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(
      () => undefined,
    );

    render(<ParentReportDetailPage requestId="41" />);
    const button = await screen.findByRole("button", { name: "Download PDF" });
    await user.click(button);

    expect(
      screen.getByRole("button", { name: "Preparing PDF..." }),
    ).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("Preparing PDF...");
    await user.click(
      screen.getByRole("button", { name: "Preparing PDF..." }),
    );
    expect(mockDownloadPdf).toHaveBeenCalledTimes(1);

    resolveDownload({
      ok: true,
      status: 200,
      data: new Blob(["%PDF-1.7"], { type: "application/pdf" }),
    });
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Download PDF" }),
      ).toBeEnabled(),
    );
  });

  it.each([
    [401, "Your session has expired. Sign in again."],
    [403, "Reports are available only to parents."],
    [404, "This report is unavailable or your access has changed."],
    [503, "SkillTrack is temporarily unavailable. Please try again."],
    [502, "We could not download this report. Please try again."],
  ])("shows a safe inline error for HTTP %i", async (status, message) => {
    const user = userEvent.setup();
    mockLoadDetail.mockResolvedValue({
      ok: true,
      status: 200,
      data: approvedDetail(),
    });
    mockDownloadPdf.mockResolvedValue({ ok: false, status });

    render(<ParentReportDetailPage requestId="41" />);
    await user.click(
      await screen.findByRole("button", { name: "Download PDF" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(mockCreateObjectURL).not.toHaveBeenCalled();
  });
});
