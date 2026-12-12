import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { TeacherClassSkillHistoryPage } from "@/lib/assessments/types";
import { TeacherClassSkillHistory } from "./teacher-class-skill-history";

const mocks = vi.hoisted(() => ({ history: vi.fn() }));
vi.mock("@/lib/assessments/client", () => ({ loadTeacherClassSkillHistory: mocks.history }));

const context = { id: 8, assessment: { id: 9, title: "Earlier assessment", status: "CLOSED" as const }, teaching_class_id: 18,
  academic_year: { id: 1, name: "2025–2026" }, section: { id: 2, name: "Rizal" }, grade_level: { id: 3, name: "Grade 7" },
  subject: { id: 4, name: "Mathematics" }, roster_reference_date: "2026-02-01", created_at: "2026-02-01T00:00:00Z" };
const item = { context, assigned_recipients: 25, submitted_recipients: 20, eligible_scored_recipients: 1,
  skill_state: "AVAILABLE" as const, skill_performance: { earned: 1, possible: 8, percentage: 12, level: "Needs Improvement" as const } };
const page: TeacherClassSkillHistoryPage = { as_of: "2026-10-15T08:30:00.123456+08:00", page: 1, page_size: 25, total: 2,
  skill_id: 1, calculation_mode: "RETROSPECTIVE_CURRENT_RESULTS", ordering: "CREATED_AT_ASC_ID_ASC",
  results: [item, { ...item, assigned_recipients: 10, submitted_recipients: 8, eligible_scored_recipients: 7,
    context: { ...context, id: 10, assessment: { ...context.assessment, id: 11, title: "Later assessment", status: "ARCHIVED" },
      academic_year: { id: 12, name: "2026–2027" }, section: { id: 13, name: "Bonifacio" }, created_at: "2026-10-01T00:00:00Z" },
    skill_performance: { earned: 0, possible: 35, percentage: 0, level: "Needs Improvement" } }],
};
const ok = (data: TeacherClassSkillHistoryPage) => ({ ok: true as const, status: 200 as const, data });
const props = () => ({ id: "history", teachingClassId: 18, contextId: 8, skillId: 1, skillName: "Arithmetic",
  accessLost: vi.fn(), onClose: vi.fn() });
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
beforeEach(() => { vi.resetAllMocks(); mocks.history.mockResolvedValue(ok(page)); });

describe("Teacher class skill history", () => {
  it("keeps scores, recipient counts and dates visible in compact observations with independently expandable snapshots", async () => {
    const user = userEvent.setup();
    render(<TeacherClassSkillHistory {...props()} />);
    const list = await screen.findByRole("list", { name: "Historical assessment observations" });
    const rows = within(list).getAllByRole("listitem");
    const disclosures = rows.map((row) => row.querySelector("details")!);
    for (const row of rows) {
      expect(row).toHaveClass("min-w-0", "py-3", "md:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]");
      expect(within(row).getByRole("meter").closest("details")).toBeNull();
      expect(within(row).getByText("Assigned recipients").closest("details")).toBeNull();
      expect(row.querySelector("time")?.closest("details")).toBeNull();
    }
    disclosures.forEach((details) => expect(details).not.toHaveAttribute("open"));
    const summary = within(rows[0]).getByText("Assignment snapshot · Context 8");
    summary.focus();
    expect(summary).toHaveFocus();
    expect(summary.tagName).toBe("SUMMARY");
    // Native summary keyboard activation needs browser QA; JSDOM supports click.
    await user.click(summary);
    expect(disclosures[0]).toHaveAttribute("open");
    expect(disclosures[1]).not.toHaveAttribute("open");
    expect(within(disclosures[0]).getByText(/Historical assignment snapshot/)).toHaveTextContent("2025–2026 · Rizal · Grade 7 · Mathematics");
    expect(disclosures[0].querySelector("time")).toHaveAttribute("datetime", "2026-02-01");
    await user.click(summary);
    expect(disclosures[0]).not.toHaveAttribute("open");
    expect(summary).toHaveFocus();
    expect(mocks.history).toHaveBeenCalledTimes(1);
  });

  it("keeps unavailable reasons outside collapsed snapshots", async () => {
    mocks.history.mockResolvedValue(ok({ ...page, results: [{ ...item, skill_state: "SKILL_NOT_COVERED", skill_performance: null }] }));
    render(<TeacherClassSkillHistory {...props()} />);
    const reason = await screen.findByText("The selected skill was not covered by this assessment.");
    expect(reason.closest("details")).toBeNull();
    expect(screen.getByText("Assignment snapshot · Context 8").closest("details")).not.toHaveAttribute("open");
    expect(screen.queryByRole("meter")).not.toBeInTheDocument();
    expect(mocks.history).toHaveBeenCalledTimes(1);
  });

  it("keeps noncolliding inline labels and reevaluates hidden labels when the plot widens", async () => {
    let plotWidth = 120;
    let resize: VoidFunction | undefined;
    const disconnect = vi.fn();
    vi.stubGlobal("ResizeObserver", class {
      constructor(callback: VoidFunction) { resize = callback; }
      observe() {}
      disconnect = disconnect;
    });
    const bounds = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      if (this.matches("[data-history-percentage]")) {
        const x = this === this.parentElement?.firstElementChild ? 8 : plotWidth - 90;
        return new DOMRect(x, 35, 28, 16);
      }
      return this.matches("circle") ? new DOMRect(12, 12, 6, 6) : new DOMRect(0, 0, plotWidth, 160);
    });
    try {
      const { container, unmount } = render(<TeacherClassSkillHistory {...props()} />);
      await screen.findByRole("img", { name: "Historical Skill performance for Arithmetic" });
      const labels = [...container.querySelectorAll<HTMLElement>("[data-history-percentage]")];
      expect(labels.map((label) => label.style.visibility)).toEqual(["visible", "hidden"]);
      expect(screen.getAllByRole("meter")).toHaveLength(2);

      plotWidth = 220;
      act(() => resize?.());
      expect(labels.map((label) => label.style.visibility)).toEqual(["visible", "visible"]);

      plotWidth = 120;
      act(() => resize?.());
      expect(labels.map((label) => label.style.visibility)).toEqual(["visible", "hidden"]);
      unmount();
      expect(disconnect).toHaveBeenCalledOnce();
    } finally {
      bounds.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it("plots server percentages in context order on a fixed axis without recalculating scores", async () => {
    const { container } = render(<TeacherClassSkillHistory {...props()} />);
    const chart = await screen.findByRole("img", { name: "Historical Skill performance for Arithmetic" });
    expect(screen.getByRole("heading", { name: "Historical Skill performance" })).toBeInTheDocument();
    expect(chart).toHaveAttribute("viewBox", "0 0 600 200");
    const points = Array.from(chart.querySelectorAll("circle"));
    expect(points.map((point) => point.getAttribute("data-context-id"))).toEqual(["8", "10"]);
    expect(points.map((point) => Number(point.getAttribute("cx")))).toEqual([16, 584]);
    // The server's 12% is authoritative, even though 1/8 is 12.5%.
    expect(Number(points[0].getAttribute("cy"))).toBeCloseTo(176 - 12 * 1.6);
    expect(points[1]).toHaveAttribute("cy", "176");
    expect(chart.querySelectorAll("polyline")).toHaveLength(1);
    expect(chart.querySelector("polyline")).toHaveAttribute("points", "16,156.8 584,176");
    expect(Array.from(chart.querySelectorAll("line"), (line) => Number(line.getAttribute("y1")))).toEqual([176, 96, 16]);
    expect(points[0].querySelector("title")).toHaveTextContent("context 8, created 2026-02-01T00:00:00Z: 1/8 points, 12%, Needs Improvement");
    expect(points[1].querySelector("title")).toHaveTextContent("0/35 points, 0%");
    const axis = chart.parentElement!.previousElementSibling as HTMLElement;
    for (const value of ["0%", "50%", "100%"]) expect(within(axis).getByText(value)).toBeInTheDocument();
    expect(screen.getByText(/Horizontal spacing shows context order, not elapsed time/)).toBeInTheDocument();
    expect(container.querySelectorAll("table")).toHaveLength(0);
    expect(screen.queryByText(/student\.user|Sam Student|answer key/i)).not.toBeInTheDocument();
    expect(mocks.history).toHaveBeenCalledTimes(1);
  });

  it.each(["NO_ELIGIBLE_RESULTS", "SKILL_NOT_COVERED", "PERFORMANCE_UNAVAILABLE"] as const)("breaks the line at %s without removing its chronological slot", async (skill_state) => {
    mocks.history.mockResolvedValue(ok({ ...page, total: 5, results: [
      item,
      { ...page.results[1], context: { ...context, id: 9 } },
      { ...item, context: { ...context, id: 10 }, skill_state, skill_performance: null,
        eligible_scored_recipients: skill_state === "NO_ELIGIBLE_RESULTS" ? 0 : 1 },
      { ...item, context: { ...context, id: 11 }, skill_performance: { earned: 4, possible: 8, percentage: 50, level: "Developing" } },
      { ...item, context: { ...context, id: 12 }, skill_performance: { earned: 8, possible: 8, percentage: 100, level: "Proficient" } },
    ] }));
    render(<TeacherClassSkillHistory {...props()} />);
    const chart = await screen.findByRole("img");
    expect(Array.from(chart.querySelectorAll("circle"), (point) => point.getAttribute("data-context-id"))).toEqual(["8", "9", "11", "12"]);
    expect(Array.from(chart.querySelectorAll("polyline"), (line) => line.getAttribute("points")))
      .toEqual(["16,156.8 158,176", "442,96 584,16"]);
    expect(chart.querySelector('circle[data-context-id="10"]')).toBeNull();
    expect(chart.querySelector('circle[data-context-id="12"]')).toHaveAttribute("cy", "16");
    expect(within(screen.getByRole("list", { name: "Historical assessment observations" })).getAllByRole("listitem")).toHaveLength(5);
    expect(mocks.history).toHaveBeenCalledTimes(1);
  });

  it("shows one zero-score observation without inventing a line or replacing missing observations", async () => {
    mocks.history.mockResolvedValue(ok({ ...page, total: 3, results: [
      { ...item, skill_state: "SKILL_NOT_COVERED", skill_performance: null },
      page.results[1],
      { ...item, context: { ...context, id: 12 }, skill_state: "PERFORMANCE_UNAVAILABLE", skill_performance: null },
    ] }));
    render(<TeacherClassSkillHistory {...props()} />);
    const chart = await screen.findByRole("img");
    expect(chart.querySelectorAll("circle")).toHaveLength(1);
    expect(chart.querySelector("circle")).toHaveAttribute("cx", "300");
    expect(chart.querySelector("circle")).toHaveAttribute("cy", "176");
    expect(chart.querySelector("polyline")).toBeNull();
    expect(screen.getByText("One available observation; no trend line is shown.")).toBeInTheDocument();
    expect(screen.getByText("0/35 points · 0%")).toBeInTheDocument();
  });

  it("keeps same-day duplicate titles as separate contexts and preserves exact dates", async () => {
    const results = page.results.map((row) => ({ ...row, context: { ...row.context,
      assessment: { ...row.context.assessment, title: "Same assessment title" }, created_at: context.created_at } }));
    mocks.history.mockResolvedValue(ok({ ...page, results }));
    const { container } = render(<TeacherClassSkillHistory {...props()} />);
    const chart = await screen.findByRole("img");
    expect(Array.from(chart.querySelectorAll("circle"), (point) => point.getAttribute("cx"))).toEqual(["16", "584"]);
    expect(chart.querySelectorAll("title")[0]).toHaveTextContent("context 8, created 2026-02-01T00:00:00Z");
    expect(chart.querySelectorAll("title")[1]).toHaveTextContent("context 10, created 2026-02-01T00:00:00Z");
    expect(container.querySelectorAll(`time[datetime="${context.created_at}"]`)).toHaveLength(2);
    expect(screen.getByText(/Context 8 · CLOSED/)).toBeInTheDocument();
    expect(screen.getByText(/Context 10 · ARCHIVED/)).toBeInTheDocument();
  });

  it("renders all 50 current-page observations without extra fetching or crowded labels", async () => {
    mocks.history.mockResolvedValue(ok({ ...page, page_size: 50, total: 100,
      results: Array.from({ length: 50 }, (_, index) => ({ ...item, context: { ...context, id: index + 1 } })) }));
    render(<TeacherClassSkillHistory {...props()} />);
    const chart = await screen.findByRole("img");
    expect(chart.querySelectorAll("circle")).toHaveLength(50);
    expect(chart.querySelector("polyline")?.getAttribute("points")?.split(" ")).toHaveLength(50);
    expect(within(screen.getByRole("list", { name: "Historical assessment observations" })).getAllByRole("listitem")).toHaveLength(50);
    expect(chart.closest("figure")?.querySelectorAll("span.absolute")).toHaveLength(3); // Axis labels only; full values remain in the list.
    expect(chart).toHaveAccessibleDescription(/Current history page 1 only/);
    expect(mocks.history).toHaveBeenCalledTimes(1);
  });

  it("makes one selected-skill request with default page size and exposes loading semantics", async () => {
    const pending = deferred<ReturnType<typeof ok>>(); mocks.history.mockReturnValue(pending.promise);
    render(<TeacherClassSkillHistory {...props()} />);
    expect(mocks.history).toHaveBeenCalledExactlyOnceWith(18, 1, { page: 1 }, expect.any(AbortSignal));
    expect(screen.getByRole("region", { name: "Skill history for Arithmetic" })).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("status")).toHaveTextContent("Loading skill history");
    expect(screen.getByRole("button", { name: "Next history page" })).toBeDisabled();
    await act(async () => pending.resolve(ok(page)));
    expect(screen.getByRole("region", { name: "Skill history for Arithmetic" })).toHaveAttribute("aria-busy", "false");
    expect(mocks.history).toHaveBeenCalledTimes(1);
  });
  it("keeps independent ordered observations, exact scores, dates, counts and different historical snapshots", async () => {
    const { container } = render(<TeacherClassSkillHistory {...props()} />);
    const list = await screen.findByRole("list", { name: "Historical assessment observations" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows.map((row) => within(row).getByRole("heading").textContent)).toEqual(["Earlier assessment", "Later assessment"]);
    expect(rows[0]).toHaveTextContent("2025–2026 · Rizal · Grade 7 · Mathematics");
    expect(rows[1]).toHaveTextContent("2026–2027 · Bonifacio · Grade 7 · Mathematics");
    expect(rows[0]).toHaveTextContent("CLOSED"); expect(rows[1]).toHaveTextContent("ARCHIVED");
    expect(within(rows[0]).getByText("25")).toBeInTheDocument();
    expect(within(rows[0]).getByText("20")).toBeInTheDocument();
    expect(within(rows[0]).getByText("1")).toBeInTheDocument();
    expect(rows[0]).toHaveTextContent("1/8 points · 12%");
    const meter = within(rows[0]).getByRole("meter", { name: "Arithmetic in Earlier assessment, context 8" });
    expect(meter).toHaveAttribute("aria-valuenow", "12");
    expect(meter).toHaveAttribute("aria-valuemin", "0"); expect(meter).toHaveAttribute("aria-valuemax", "100");
    expect(meter).toHaveAttribute("aria-valuetext", "1 of 8 points, 12%, Needs Improvement");
    expect(meter.firstElementChild).toHaveStyle({ width: "12%" });
    expect(within(rows[1]).getByRole("meter")).toHaveAttribute("aria-valuenow", "0");
    expect(rows[1]).toHaveTextContent("0/35 points · 0%");
    expect(container.querySelector(`time[datetime="${page.as_of}"]`)).toBeInTheDocument();
    expect(container.querySelector(`time[datetime="${context.created_at}"]`)).toBeInTheDocument();
    expect(container.querySelector(`time[datetime="${context.roster_reference_date}"]`)).toBeInTheDocument();
    expect(screen.getByText(/These are assessment-specific observations recalculated from current official results/)).toHaveTextContent("Differences between scores do not necessarily indicate learning growth.");
    const chart = screen.getByRole("img", { name: "Historical Skill performance for Arithmetic" });
    expect(chart).toHaveAccessibleDescription(/Current history page 1 only.*fixed 0–100% scale/);
    expect(chart).toHaveAccessibleDescription(/Unavailable observations leave gaps.*list below/);
    expect(chart.querySelectorAll("circle")).toHaveLength(2);
  });
  it("does not merge duplicate titles or compute cross-context averages", async () => {
    const results = page.results.map((row) => ({ ...row, context: { ...row.context, assessment: { ...row.context.assessment, title: "Same title" } } }));
    mocks.history.mockResolvedValue(ok({ ...page, results }));
    render(<TeacherClassSkillHistory {...props()} />);
    expect(await screen.findAllByRole("heading", { name: "Same title" })).toHaveLength(2);
    expect(screen.getByRole("meter", { name: "Arithmetic in Same title, context 8" })).toHaveAttribute("aria-valuenow", "12");
    expect(screen.getByRole("meter", { name: "Arithmetic in Same title, context 10" })).toHaveAttribute("aria-valuenow", "0");
    expect(Array.from(screen.getByRole("img").querySelectorAll("circle"), (point) => point.getAttribute("data-context-id"))).toEqual(["8", "10"]);
    expect(screen.queryByText(/average|mastery|confidence/i)).not.toBeInTheDocument();
  });
  it("shows each unavailable state distinctly without inventing zero-score bars", async () => {
    mocks.history.mockResolvedValue(ok({ ...page, total: 3, results: [
      { ...item, eligible_scored_recipients: 0, skill_state: "NO_ELIGIBLE_RESULTS", skill_performance: null },
      { ...item, context: { ...context, id: 10 }, skill_state: "SKILL_NOT_COVERED", skill_performance: null },
      { ...item, context: { ...context, id: 12 }, skill_state: "PERFORMANCE_UNAVAILABLE", skill_performance: null },
    ] }));
    render(<TeacherClassSkillHistory {...props()} />);
    expect(await screen.findByText("No eligible scored results for this context.")).toBeInTheDocument();
    expect(screen.getByText("The selected skill was not covered by this assessment.")).toBeInTheDocument();
    expect(screen.getByText("Skill performance cannot be reported for this context.")).toBeInTheDocument();
    expect(screen.queryByRole("meter")).not.toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByText(/No available Skill observations on this history page/)).toHaveTextContent("unavailable values are not zero scores");
  });
  it("preserves full-score values and long names with mobile-safe wrapping", async () => {
    const title = "Long assessment ".repeat(30).trim(); const skillName = "Long skill ".repeat(30).trim();
    mocks.history.mockResolvedValue(ok({ ...page, results: [{ ...item, context: { ...context, assessment: { ...context.assessment, title } },
      skill_performance: { earned: 8, possible: 8, percentage: 100, level: "Proficient" } }] }));
    render(<TeacherClassSkillHistory {...props()} skillName={skillName} />);
    expect(await screen.findByRole("heading", { name: title })).toHaveClass("break-words");
    expect(screen.getByRole("heading", { name: `Skill history: ${skillName}` })).toHaveClass("break-words");
    expect(screen.getByRole("meter")).toHaveAttribute("aria-valuetext", "8 of 8 points, 100%, Proficient");
    expect(screen.getByRole("region", { name: `Skill history for ${skillName}` })).toHaveClass("min-w-0");
    const chart = screen.getByRole("img", { name: `Historical Skill performance for ${skillName}` });
    expect(chart.querySelector("circle")).toHaveAttribute("cy", "16");
    expect(chart.querySelector("polyline")).toBeNull();
    expect(chart.querySelector("title")).toHaveTextContent(`${title}, context 8`);
  });
  it("paginates one request at a time and clears old observations immediately", async () => {
    const pending = deferred<ReturnType<typeof ok>>();
    const first = { ...page, total: 26 };
    const second = { ...page, page: 2, total: 26, results: [page.results[1]] };
    mocks.history.mockResolvedValueOnce(ok(first)).mockReturnValueOnce(pending.promise).mockResolvedValueOnce(ok(first));
    render(<TeacherClassSkillHistory {...props()} />); await screen.findByRole("heading", { name: "Earlier assessment" });
    expect(screen.getByRole("button", { name: "Previous history page" })).toBeDisabled();
    await userEvent.setup().click(screen.getByRole("button", { name: "Next history page" }));
    expect(screen.queryByRole("heading", { name: "Earlier assessment" })).not.toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Loading skill history");
    expect(mocks.history).toHaveBeenLastCalledWith(18, 1, { page: 2 }, expect.any(AbortSignal));
    await act(async () => pending.resolve(ok(second)));
    expect(screen.getByText("Page 2 · 26 contexts reported")).toBeInTheDocument();
    const chart = screen.getByRole("img");
    expect(chart).toHaveAccessibleDescription(/Current history page 2 only/);
    expect(chart.querySelectorAll("circle")).toHaveLength(1);
    expect(chart.querySelector("circle")).toHaveAttribute("data-context-id", "10");
    expect(chart.querySelector("polyline")).toBeNull();
    expect(screen.getByRole("button", { name: "Next history page" })).toBeDisabled();
    await userEvent.setup().click(screen.getByRole("button", { name: "Previous history page" }));
    await screen.findByRole("heading", { name: "Earlier assessment" }); expect(mocks.history).toHaveBeenCalledTimes(3);
  });
  it("shows a truthful empty first page without fake results or automatic requests", async () => {
    mocks.history.mockResolvedValue(ok({ ...page, total: 0, results: [] }));
    render(<TeacherClassSkillHistory {...props()} />);
    expect(await screen.findByText("No historical assessment contexts returned on this page.")).toBeInTheDocument();
    expect(screen.queryByRole("meter")).not.toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next history page" })).toBeDisabled();
    expect(mocks.history).toHaveBeenCalledTimes(1);
  });
  it("does not infer that all history is absent when an empty first page has a positive concurrent total", async () => {
    mocks.history.mockResolvedValue(ok({ ...page, total: 26, results: [] }));
    render(<TeacherClassSkillHistory {...props()} />);
    expect(await screen.findByText("No historical assessment contexts returned on this page.")).toBeInTheDocument();
    expect(screen.getByText("Page 1 · 26 contexts reported")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next history page" })).toBeEnabled(); expect(mocks.history).toHaveBeenCalledTimes(1);
  });
  it("recovers an empty later page with previous and return-to-first controls", async () => {
    mocks.history.mockResolvedValueOnce(ok({ ...page, total: 26 })).mockResolvedValueOnce(ok({ ...page, page: 2, total: 0, results: [] })).mockResolvedValueOnce(ok(page));
    render(<TeacherClassSkillHistory {...props()} />); await screen.findByRole("heading", { name: "Earlier assessment" });
    await userEvent.setup().click(screen.getByRole("button", { name: "Next history page" }));
    await screen.findByText("No observations on this page. Available contexts may have changed.");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous history page" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Next history page" })).toBeDisabled();
    await userEvent.setup().click(screen.getByRole("button", { name: "Return to first history page" }));
    await screen.findByRole("heading", { name: "Earlier assessment" });
    expect(mocks.history).toHaveBeenLastCalledWith(18, 1, { page: 1 }, expect.any(AbortSignal));
  });
  it("allows a full page with a concurrently changed total without assuming count equality", async () => {
    mocks.history.mockResolvedValue(ok({ ...page, total: 0, results: Array.from({ length: 25 }, (_, i) => ({ ...item, context: { ...context, id: i + 1 } })) }));
    render(<TeacherClassSkillHistory {...props()} />);
    await screen.findByRole("list", { name: "Historical assessment observations" });
    expect(screen.getByRole("button", { name: "Next history page" })).toBeEnabled(); expect(mocks.history).toHaveBeenCalledTimes(1);
  });
  it("switching skills aborts and ignores a late previous success", async () => {
    const old = deferred<ReturnType<typeof ok>>(); const next = deferred<ReturnType<typeof ok>>();
    mocks.history.mockReturnValueOnce(old.promise).mockReturnValueOnce(next.promise);
    const stable = props(); const view = render(<TeacherClassSkillHistory {...stable} />);
    const signal = mocks.history.mock.calls[0][3];
    view.rerender(<TeacherClassSkillHistory {...stable} skillId={2} skillName="Reasoning" />);
    expect(signal.aborted).toBe(true);
    expect(mocks.history).toHaveBeenLastCalledWith(18, 2, { page: 1 }, expect.any(AbortSignal));
    await act(async () => old.resolve(ok(page)));
    expect(screen.queryByRole("meter")).not.toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    await act(async () => next.resolve(ok({ ...page, skill_id: 2, results: [page.results[1]] })));
    expect(screen.getByRole("heading", { name: "Later assessment" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Earlier assessment" })).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Historical Skill performance for Reasoning" }).querySelectorAll("circle")).toHaveLength(1);
  });
  it.each(["contextId", "teachingClassId"] as const)("changing %s clears old data and resets page", async (key) => {
    const pending = deferred<ReturnType<typeof ok>>();
    mocks.history.mockResolvedValueOnce(ok({ ...page, total: 26 })).mockResolvedValueOnce(ok({ ...page, page: 2 })).mockReturnValueOnce(pending.promise);
    const stable = props(); const view = render(<TeacherClassSkillHistory {...stable} />);
    await screen.findByRole("heading", { name: "Earlier assessment" });
    await userEvent.setup().click(screen.getByRole("button", { name: "Next history page" })); await screen.findByText("Page 2 · 2 contexts reported");
    const signal = mocks.history.mock.calls[1][3];
    view.rerender(<TeacherClassSkillHistory {...stable} {...{ [key]: 19 }} />);
    expect(signal.aborted).toBe(true); expect(screen.queryByRole("meter")).not.toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(mocks.history).toHaveBeenLastCalledWith(key === "teachingClassId" ? 19 : 18, 1, { page: 1 }, expect.any(AbortSignal));
  });
  it.each([400, 401, 403, 404, 409, 413, 502, 503])("handles HTTP %s safely and propagates authorization loss only", async (code) => {
    mocks.history.mockResolvedValue({ ok: false, status: code, error: { detail: "SECRET" } });
    const stable = props(); render(<TeacherClassSkillHistory {...stable} />);
    const alert = await screen.findByRole("alert"); expect(alert).not.toHaveTextContent("SECRET");
    expect(screen.queryByRole("meter")).not.toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    const expected: Record<number, RegExp> = { 400: /selection or pagination is invalid/, 401: /session has expired/,
      403: /unavailable for your account/, 404: /inaccessible/, 409: /changed while loading/,
      413: /2,000 retained recipients.*No partial results/, 502: /unexpected response/, 503: /temporarily unavailable/ };
    expect(alert).toHaveTextContent(expected[code]);
    if ([401, 403, 404].includes(code)) expect(stable.accessLost).toHaveBeenCalledExactlyOnceWith(code);
    else expect(stable.accessLost).not.toHaveBeenCalled();
    if (code === 401) expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
    else expect(screen.getByRole("button", { name: "Retry skill history" })).toBeEnabled();
  });
  it("refresh removes scores, failed requests retain no data, and retry replaces observations", async () => {
    const pending = deferred<{ ok: false; status: number; error: null }>();
    mocks.history.mockResolvedValueOnce(ok(page)).mockReturnValueOnce(pending.promise).mockResolvedValueOnce(ok({ ...page, results: [page.results[1]] }));
    render(<TeacherClassSkillHistory {...props()} />); await screen.findByRole("heading", { name: "Earlier assessment" });
    await userEvent.setup().click(screen.getByRole("button", { name: "Refresh skill history" }));
    expect(screen.queryByRole("meter")).not.toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    await act(async () => pending.resolve({ ok: false, status: 503, error: null })); await screen.findByRole("alert");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Retry skill history" }));
    await screen.findByRole("heading", { name: "Later assessment" });
    expect(screen.queryByRole("heading", { name: "Earlier assessment" })).not.toBeInTheDocument(); expect(mocks.history).toHaveBeenCalledTimes(3);
    expect(screen.getByRole("img").querySelectorAll("circle")).toHaveLength(1);
  });
  it("unmount aborts and late authorization failures cannot notify the parent", async () => {
    const pending = deferred<{ ok: false; status: number; error: null }>(); mocks.history.mockReturnValueOnce(pending.promise);
    const stable = props(); const view = render(<TeacherClassSkillHistory {...stable} />); const signal = mocks.history.mock.calls[0][3];
    view.unmount(); expect(signal.aborted).toBe(true);
    await act(async () => pending.resolve({ ok: false, status: 403, error: null })); expect(stable.accessLost).not.toHaveBeenCalled();
  });
  it("does not show false error banners for cancellation", async () => {
    const pending = deferred<ReturnType<typeof ok>>(); mocks.history.mockReturnValueOnce(pending.promise);
    render(<TeacherClassSkillHistory {...props()} />);
    await act(async () => pending.reject(new DOMException("Aborted", "AbortError")));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
  it("network exceptions use safe messages and retry", async () => {
    mocks.history.mockRejectedValueOnce(new Error("SECRET")).mockResolvedValueOnce(ok(page));
    render(<TeacherClassSkillHistory {...props()} />); expect(await screen.findByRole("alert")).toHaveTextContent("temporarily unavailable");
    expect(screen.queryByText("SECRET")).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Retry skill history" })); await screen.findByRole("meter", { name: /context 8/ });
  });
  it("provides a keyboard-operable close action", async () => {
    const stable = props(); render(<TeacherClassSkillHistory {...stable} />);
    const button = screen.getByRole("button", { name: "Hide skill history" }); button.focus();
    await userEvent.setup().keyboard("{Enter}"); expect(stable.onClose).toHaveBeenCalledOnce();
  });
});
