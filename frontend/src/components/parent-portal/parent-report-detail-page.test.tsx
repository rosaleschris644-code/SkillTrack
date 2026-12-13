import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent } from "@testing-library/react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mockAuth = vi.hoisted(() => ({ user: { id: 1, role: "PARENT" } }));
vi.mock("@/components/auth/use-auth", () => ({ useAuth: () => mockAuth }));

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
import { ParentReportsGate } from "@/components/parent-portal/parent-reports-gate";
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
  mockAuth.user = { id: 1, role: "PARENT" };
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
    const disclosure = await screen.findByText("How skill levels are assigned");
    expect(disclosure.closest("details")).not.toHaveAttribute("open");
    await userEvent.click(disclosure);
    const guide = screen.getByRole("region", { name: "Skill level guide" });
    const list = screen.getByRole("table", { name: "Individual skill performance" });
    expect(guide).toBeVisible();
    expect(guide.closest("details")?.previousElementSibling).toBe(list);
    expect(screen.getAllByRole("region", { name: "Skill level guide" })).toHaveLength(1);
    expect(within(list).getByText("Developing")).toBeInTheDocument();
    expect(within(list).getByText("80%")).toBeInTheDocument();
    expect(within(list).getByText("12%")).toBeInTheDocument();
    expect(within(list).getByText("1 / 8")).toBeInTheDocument();
    expect(within(list).getByRole("rowheader", { name: longName })).toHaveClass("[overflow-wrap:anywhere]");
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
    await screen.findByText("Sam Student · @student.user");
    expect(screen.queryByText("Skill level guide")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download PDF" })).toBeEnabled();
  });

  it("removes the approved guide when switching to a pending report request", async () => {
    mockLoadDetail.mockResolvedValueOnce({ ok: true, status: 200, data: approvedDetail() })
      .mockResolvedValueOnce({ ok: true, status: 200, data: { ...BASE_DETAIL, id: 42, status: "PENDING", report: null } });
    const view = render(<ParentReportDetailPage requestId="41" />);
    await userEvent.click(await screen.findByText("How skill levels are assigned"));
    expect(screen.getByRole("region", { name: "Skill level guide" })).toBeVisible();
    view.rerender(<ParentReportDetailPage requestId="42" />);
    expect(screen.queryByText("Skill level guide")).not.toBeInTheDocument();
    await screen.findByText("Waiting for teacher review");
    expect(screen.queryByRole("region", { name: "Skill level guide" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Skill distribution" })).not.toBeInTheDocument();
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

    expect(await screen.findByText("Sam Student · @student.user")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Overall score" })).getByText("8 / 10")).toBeInTheDocument();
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
    expect(backLinks).toHaveLength(1);
    expect(backLinks[0]).toHaveClass("border-input");
    expect(backLinks[0]).not.toHaveClass("border-transparent");
    expect(backLinks.every((link) => link.getAttribute("href") === "/workspace/reports"))
      .toBe(true);
  });

  it("renders valid zero and full skill scores in the exact assessment table", async () => {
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

    expect(await screen.findByRole("table", { name: "Individual skill performance" })).toBeInTheDocument();
    const table = screen.getByRole("table", { name: "Individual skill performance" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((row) => within(row).getByRole("rowheader").textContent)).toEqual(["Fractions", "Equivalent values"]);
    expect(rows[0]).toHaveTextContent("0 / 50%Needs Improvement");
    expect(rows[1]).toHaveTextContent("5 / 5100%Proficient");
    const distribution = screen.getByRole("region", { name: "Skill distribution" });
    expect(within(distribution).getAllByRole("definition").map((item) => item.textContent)).toEqual(["1", "0", "1"]);
    expect(distribution.querySelector("[data-parent-skill-pie]")).toHaveStyle({ background: "conic-gradient(var(--success) 0% 50%, var(--destructive) 50% 100%)" });
    expect(screen.getByText(/does not represent lifetime mastery or progress over time/)).toBeInTheDocument();
  });

  it("omits malformed skill scores from the table and distribution", async () => {
    const detail = approvedDetail();
    detail.report.skill_breakdown = [
      { skill_id: 1, skill_name: "Over-scored", earned: 11, possible: 10, percentage: 110, level: "Proficient" },
      { skill_id: 2, skill_name: "Mismatched percentage", earned: 5, possible: 10, percentage: 60, level: "Developing" },
      { skill_id: 3, skill_name: "Negative score", earned: -1, possible: 10, percentage: 0, level: "Needs Improvement" },
    ];
    mockLoadDetail.mockResolvedValue({ ok: true, status: 200, data: detail });

    render(<ParentReportDetailPage requestId="41" />);

    expect(await screen.findByText("Sam Student · @student.user")).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Individual skill performance" })).not.toBeInTheDocument();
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

    expect(await screen.findByText("Sam Student · @student.user")).toBeInTheDocument();
    expect(
      screen.queryByText(/teacher recommendation/i),
    ).not.toBeInTheDocument();
  });


  it.each([
    { earned: 0, total: 40, percentage: 0 },
    { earned: 40, total: 40, percentage: 100 },
    { earned: 1, total: 3, percentage: 29 },
  ])("plots the reported percentage $percentage without changing exact points", async ({ earned, total, percentage }) => {
    const detail = approvedDetail();
    detail.report = { ...detail.report, earned_points: earned, total_points: total, percentage };
    mockLoadDetail.mockResolvedValue({ ok: true, status: 200, data: detail });
    render(<ParentReportDetailPage requestId="41" />);
    const score = await screen.findByRole("region", { name: "Overall score" });
    expect(within(score).getByText(`${earned} / ${total}`)).toBeInTheDocument();
    expect(score.querySelector("[data-parent-score-donut]")).toHaveStyle({ background: `conic-gradient(var(--primary) 0% ${percentage}%, var(--raised) ${percentage}% 100%)` });
  });

  it("keeps the reported values but omits unusable geometry and empty sections", async () => {
    const base = approvedDetail();
    const detail = { ...base, report: { ...base.report, earned_points: 0, total_points: 0, percentage: 105, skill_breakdown: [], recommendation: null } };
    mockLoadDetail.mockResolvedValue({ ok: true, status: 200, data: detail });
    render(<ParentReportDetailPage requestId="41" />);
    expect(await screen.findByText("Score chart unavailable for this result.")).toBeInTheDocument();
    expect(screen.getByText("105%")).toBeInTheDocument();
    expect(screen.getByText("0 / 0")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Skill distribution" })).not.toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Teacher recommendation" })).not.toBeInTheDocument();
  });

  it("keeps all ordered valid skills and shows a solid category with zero counts", async () => {
    const detail = approvedDetail();
    detail.report.skill_breakdown = Array.from({ length: 24 }, (_, i) => ({
      skill_id: i + 1, skill_name: i === 12 ? "LongUnbrokenSkillName".repeat(12) : `Fictional skill ${i + 1}`,
      earned: 4, possible: 5, percentage: 80, level: "Developing",
    }));
    mockLoadDetail.mockResolvedValue({ ok: true, status: 200, data: detail });
    render(<ParentReportDetailPage requestId="41" />);
    const table = await screen.findByRole("table", { name: "Individual skill performance" });
    expect(within(table).getAllByRole("rowheader").map((cell) => cell.textContent)).toEqual(detail.report.skill_breakdown.map((skill) => skill.skill_name));
    const distribution = screen.getByRole("region", { name: "Skill distribution" });
    expect(within(distribution).getAllByRole("definition").map((item) => item.textContent)).toEqual(["0", "24", "0"]);
    expect(distribution.querySelector("[data-parent-skill-pie]")).toHaveStyle({ background: "var(--warning)" });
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
    [403, "Your account does not have permission to download this report."],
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

function controlledPromise<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

describe("report detail admission and actor ownership", () => {
  const detail = () => (
    <ParentReportsGate>
      <ParentReportDetailPage requestId="41" />
    </ParentReportsGate>
  );

  it("clears a previously approved report and ignores its pending PDF on a same-role actor change", async () => {
    const download = controlledPromise<{ ok: true; status: number; data: Blob }>();
    mockLoadDetail.mockResolvedValueOnce({ ok: true, status: 200, data: approvedDetail() })
      .mockResolvedValueOnce({ ok: false, status: 403 });
    mockDownloadPdf.mockReturnValueOnce(download.promise);
    const view = render(detail());
    fireEvent.click(await screen.findByRole("button", { name: "Download PDF" }));
    const signal = mockDownloadPdf.mock.calls[0][1] as AbortSignal;

    mockAuth.user = { id: 2, role: "PARENT" };
    view.rerender(detail());
    expect(signal.aborted).toBe(true);
    expect(screen.queryByRole("article", { name: "Approved learner report" })).not.toBeInTheDocument();
    expect(await screen.findByText("Your account does not have permission to access this report.")).toBeInTheDocument();
    await act(async () => download.resolve({ ok: true, status: 200, data: new Blob(["%PDF-1.7"]) }));
    expect(mockCreateObjectURL).not.toHaveBeenCalled();
    expect(mockLoadDetail).toHaveBeenCalledTimes(2);

    mockAuth.user = { id: 3, role: "TEACHER" };
    view.rerender(detail());
    expect(screen.getByRole("heading", { name: "Parent access required" })).toBeInTheDocument();
    expect(mockLoadDetail).toHaveBeenCalledTimes(2);
  });

  it("removes the currently displayed report when an authenticated actor loses Parent admission", async () => {
    mockLoadDetail.mockResolvedValueOnce({ ok: true, status: 200, data: approvedDetail() });
    const view = render(detail());
    await screen.findByRole("article", { name: "Approved learner report" });
    mockAuth.user = { id: 1, role: "TEACHER" };
    view.rerender(detail());
    expect(screen.getByRole("heading", { name: "Parent access required" })).toBeInTheDocument();
    expect(screen.queryByRole("article", { name: "Approved learner report" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Download PDF" })).not.toBeInTheDocument();
    expect(mockLoadDetail).toHaveBeenCalledTimes(1);
  });


  it("abandons an actor's late detail response on the same route", async () => {
    const previous = controlledPromise<{ ok: true; status: number; data: ReturnType<typeof approvedDetail> }>();
    mockLoadDetail.mockReturnValueOnce(previous.promise).mockResolvedValueOnce({ ok: false, status: 404 });
    const view = render(detail());
    const signal = mockLoadDetail.mock.calls[0][1] as AbortSignal;
    mockAuth.user = { id: 2, role: "PARENT" };
    view.rerender(detail());
    await screen.findByText("This report request is unavailable or does not belong to you.");
    expect(signal.aborted).toBe(true);
    await act(async () => previous.resolve({ ok: true, status: 200, data: approvedDetail() }));
    expect(screen.queryByRole("article", { name: "Approved learner report" })).not.toBeInTheDocument();
  });
});
