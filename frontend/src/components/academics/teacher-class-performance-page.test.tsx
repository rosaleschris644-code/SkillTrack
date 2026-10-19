import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { AuthContext, type AuthContextValue } from "@/components/auth/auth-provider";
import { MOCK_USERS, renderWithAuth } from "@/test/test-utils";
import type { TeacherClassAnalyticsContext, TeacherClassSkillPerformance, TeacherClassSkillHistoryPage } from "@/lib/assessments/types";
import { TeacherClassPerformancePage } from "./teacher-class-performance-page";
import { TeacherMyClassesGate } from "./teacher-my-classes-gate";

const mocks = vi.hoisted(() => ({ contexts: vi.fn(), performance: vi.fn(), history: vi.fn() }));
vi.mock("@/lib/assessments/client", () => ({ loadTeacherClassAnalyticsContexts: mocks.contexts, loadTeacherClassSkillPerformance: mocks.performance,
  loadTeacherClassSkillHistory: mocks.history }));
vi.mock("@/components/workspace/workspace-shell", () => ({ WorkspaceShell: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
import Route from "@/app/(protected)/workspace/my-classes/[teachingClassId]/performance/page";

const context: TeacherClassAnalyticsContext = {
  id: 8, assessment: { id: 9, title: "Fractions", status: "PUBLISHED" }, teaching_class_id: 18,
  academic_year: { id: 1, name: "2026–2027" }, section: { id: 2, name: "Rizal" },
  grade_level: { id: 3, name: "Grade 7" }, subject: { id: 4, name: "Mathematics" },
  roster_reference_date: "2026-10-14", created_at: "2026-10-14T00:00:00Z",
};
const page = { as_of: "2026-10-14", page: 1, page_size: 25, total: 1, results: [context] };
const performance: TeacherClassSkillPerformance = { as_of: page.as_of, context,
  assigned_recipients: 25, submitted_recipients: 20, eligible_scored_recipients: 18, has_eligible_results: true,
  skill_performance: [{ skill_id: 1, skill_name: "Arithmetic", earned: 1, possible: 8, percentage: 12, level: "Needs Improvement" },
    { skill_id: 2, skill_name: "Reasoning", earned: 5, possible: 5, percentage: 100, level: "Proficient" }],
};
const historyPage: TeacherClassSkillHistoryPage = { as_of: "2026-10-15T00:00:00Z", page: 1, page_size: 25, total: 1,
  skill_id: 1, calculation_mode: "RETROSPECTIVE_CURRENT_RESULTS", ordering: "CREATED_AT_ASC_ID_ASC", results: [{
    context: { ...context, id: 80, assessment: { ...context.assessment, id: 90, title: "Historical fractions", status: "CLOSED" } },
    assigned_recipients: 10, submitted_recipients: 9, eligible_scored_recipients: 8, skill_state: "AVAILABLE",
    skill_performance: { earned: 24, possible: 40, percentage: 60, level: "Developing" },
  }] };
const ok = <T,>(data: T) => ({ ok: true as const, status: 200, data });
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => { resolve = yes; });
  return { promise, resolve };
}
async function select(title = "Fractions") {
  await userEvent.setup().click(await screen.findByRole("button", { name: `View skill performance for ${title}` }));
}
async function openHistory(skill = "1") {
  await userEvent.setup().selectOptions(await screen.findByRole("combobox", { name: "Skill to review across assessments" }), skill);
  await userEvent.setup().click(screen.getByRole("button", { name: "View skill history" }));
}
beforeEach(() => { vi.resetAllMocks(); mocks.contexts.mockResolvedValue(ok(page)); mocks.performance.mockResolvedValue(ok(performance)); mocks.history.mockResolvedValue(ok(historyPage)); });

describe("Teacher class performance", () => {
  it("uses full-width context selection above results and focusable native snapshots without fetching performance", async () => {
    const user = userEvent.setup();
    render(<TeacherClassPerformancePage teachingClassId="18" />);
    const contexts = await screen.findByRole("list", { name: "Available assessment contexts" });
    const region = screen.getByRole("region", { name: "Assessment contexts" });
    expect(region.parentElement).toHaveClass("min-w-0", "space-y-4");
    expect(region.parentElement).not.toHaveClass("grid");
    const row = within(contexts).getByRole("listitem");
    expect(row).toHaveClass("min-w-0", "sm:grid-cols-[minmax(0,1fr)_auto]");
    const summary = within(row).getByText("Assignment snapshot · Context 8");
    const details = summary.closest("details")!;
    expect(details).not.toHaveAttribute("open");
    summary.focus();
    expect(summary).toHaveFocus();
    expect(summary.tagName).toBe("SUMMARY");
    // JSDOM does not emulate the browser's Enter activation for native summary.
    await user.click(summary);
    expect(details).toHaveAttribute("open");
    expect(within(details).getByText(/Historical assignment snapshot/)).toHaveTextContent("2026–2027 · Rizal · Grade 7 · Mathematics");
    expect(within(details).getByText(/Roster reference date/)).toHaveTextContent("2026-10-14");
    expect(mocks.performance).not.toHaveBeenCalled();
    expect(mocks.history).not.toHaveBeenCalled();
    await select();
    const results = await screen.findByRole("list", { name: "Assessment skill results" });
    expect(results).toHaveClass("grid", "min-w-0", "sm:grid-cols-2", "xl:grid-cols-3");
    expect(region.nextElementSibling).toBe(screen.getByRole("region", { name: "Assessment-specific skill performance" }));
    expect(within(row).getByRole("button", { name: "View skill performance for Fractions" })).toHaveAttribute("aria-pressed", "true");
    expect(within(row).getByText("PUBLISHED · Selected")).toBeInTheDocument();
    expect(mocks.performance).toHaveBeenCalledExactlyOnceWith(8, expect.any(AbortSignal));
    expect(mocks.history).not.toHaveBeenCalled();
  });

  it.each(["ADMIN", "STUDENT", "PARENT"] as const)("route does not load analytics for %s", async (role) => {
    renderWithAuth(await Route({ params: Promise.resolve({ teachingClassId: "18" }) }), { user: MOCK_USERS[role] });
    expect(screen.getByText("My Classes is unavailable.")).toBeInTheDocument();
    expect(mocks.contexts).not.toHaveBeenCalled(); expect(mocks.performance).not.toHaveBeenCalled();
    expect(mocks.history).not.toHaveBeenCalled();
  });
  it("missing identity never loads protected analytics", () => {
    renderWithAuth(<TeacherMyClassesGate><TeacherClassPerformancePage teachingClassId="18" /></TeacherMyClassesGate>, { user: null });
    expect(mocks.contexts).not.toHaveBeenCalled();
  });
  it.each(["0", "-1", "01", "abc", "9007199254740992"])("invalid route ID %s does not fetch", (id) => {
    render(<TeacherClassPerformancePage teachingClassId={id} />);
    expect(screen.getByRole("alert")).toHaveTextContent("unavailable"); expect(mocks.contexts).not.toHaveBeenCalled();
  });
  it("Teacher route loads contexts once and never prefetches performance", async () => {
    const route = await Route({ params: Promise.resolve({ teachingClassId: "18" }) });
    const view = renderWithAuth(route, { user: MOCK_USERS.TEACHER });
    await screen.findByText("Fractions");
    expect(mocks.contexts).toHaveBeenCalledExactlyOnceWith(18, { page: 1 }, expect.any(AbortSignal));
    view.rerender(route);
    expect(mocks.performance).not.toHaveBeenCalled();
    expect(mocks.history).not.toHaveBeenCalled();
    expect(screen.getByText(/Historical assignment snapshot/)).toHaveTextContent("2026–2027 · Rizal · Grade 7 · Mathematics");
    expect(screen.getByText(/Roster reference date/)).toHaveTextContent("2026-10-14");
  });
  it("renders exact counts, backend percentage, levels and ordered accessible meters", async () => {
    render(<TeacherClassPerformancePage teachingClassId="18" />); await select();
    const region = await screen.findByRole("region", { name: "Assessment-specific skill performance" });
    expect(within(region).getByText("25")).toBeInTheDocument(); expect(within(region).getByText("20")).toBeInTheDocument(); expect(within(region).getByText("18")).toBeInTheDocument();
    const meters = within(region).getAllByRole("meter");
    expect(meters.map((meter) => meter.getAttribute("aria-valuenow"))).toEqual(["12", "100"]);
    expect(meters[0]).toHaveAccessibleName("Assessment performance for Arithmetic");
    expect(meters[0]).toHaveAttribute("aria-valuetext", "1 of 8 points, 12%, Needs Improvement");
    expect(within(region).getByText("1/8 points · 12%")).toBeInTheDocument();
    expect(mocks.performance).toHaveBeenCalledExactlyOnceWith(8, expect.any(AbortSignal));
    expect(mocks.history).not.toHaveBeenCalled();
  });
  it("supports zero percentage and long names without changing values", async () => {
    const name = "Long skill ".repeat(40);
    mocks.performance.mockResolvedValue(ok({ ...performance, skill_performance: [{ ...performance.skill_performance[0], skill_name: name, earned: 0, percentage: 0 }] }));
    render(<TeacherClassPerformancePage teachingClassId="18" />); await select();
    expect(await screen.findByRole("meter")).toHaveAttribute("aria-valuenow", "0");
    expect(screen.getByRole("heading", { name: name.trim() })).toHaveClass("break-words");
  });
  it("renders all 2,001 skills without an arbitrary chart cap", async () => {
    mocks.performance.mockResolvedValue(ok({ ...performance, skill_performance: Array.from({ length: 2001 }, (_, i) => ({ ...performance.skill_performance[0], skill_id: i + 1, skill_name: `Skill ${i + 1}` })) }));
    render(<TeacherClassPerformancePage teachingClassId="18" />); await select();
    await screen.findByText("Skill 2001", { selector: "h4" }); expect(screen.getAllByRole("meter")).toHaveLength(2001);
    expect(screen.getAllByRole("button", { name: "View skill history" })).toHaveLength(1);
    expect(screen.getAllByRole("combobox")).toHaveLength(1); expect(mocks.history).not.toHaveBeenCalled();
  });
  it.each([false, true])("distinguishes empty skill rows with eligible results=%s", async (eligible) => {
    mocks.performance.mockResolvedValue(ok({ ...performance, has_eligible_results: eligible, eligible_scored_recipients: eligible ? 1 : 0, skill_performance: [] }));
    render(<TeacherClassPerformancePage teachingClassId="18" />); await select();
    expect(await screen.findByText(eligible ? /no skill rows were provided/ : /No eligible scored results/)).toBeInTheDocument(); expect(screen.queryByRole("meter")).not.toBeInTheDocument();
    expect(screen.getByText(/History selection requires a skill from a scored assessment/)).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument(); expect(mocks.history).not.toHaveBeenCalled();
  });
  it("empty contexts are truthful and do not load performance", async () => {
    mocks.contexts.mockResolvedValue(ok({ ...page, total: 0, results: [] }));
    render(<TeacherClassPerformancePage teachingClassId="18" />);
    expect(await screen.findByText("No assessment contexts available for this class.")).toBeInTheDocument(); expect(mocks.performance).not.toHaveBeenCalled();
  });
  it("paginates beyond 25, clears performance, and returns from changing empty pages", async () => {
    mocks.contexts.mockResolvedValueOnce(ok({ ...page, total: 26 })).mockResolvedValueOnce(ok({ ...page, page: 2, total: 0, results: [] })).mockResolvedValueOnce(ok(page));
    render(<TeacherClassPerformancePage teachingClassId="18" />); await select(); await screen.findByRole("meter", { name: /Arithmetic/ });
    await userEvent.setup().click(screen.getByRole("button", { name: "Next" }));
    expect(screen.queryByRole("meter")).not.toBeInTheDocument();
    await screen.findByText(/No assessment contexts on this page/);
    expect(mocks.contexts).toHaveBeenLastCalledWith(18, { page: 2 }, expect.any(AbortSignal));
    await userEvent.setup().click(screen.getByRole("button", { name: "Return to first page" })); await screen.findByText("Fractions");
    expect(mocks.contexts).toHaveBeenLastCalledWith(18, { page: 1 }, expect.any(AbortSignal)); expect(mocks.performance).toHaveBeenCalledTimes(1);
  });
  it("ignores late performance success on context switching and aborts obsolete requests", async () => {
    const old = deferred<ReturnType<typeof ok<TeacherClassSkillPerformance>>>();
    mocks.contexts.mockResolvedValue(ok({ ...page, total: 2, results: [context, { ...context, id: 10, assessment: { ...context.assessment, title: "Geometry" } }] }));
    mocks.performance.mockReturnValueOnce(old.promise).mockResolvedValueOnce(ok({ ...performance, context: { ...context, id: 10, assessment: { ...context.assessment, title: "Geometry" } }, skill_performance: [] }));
    render(<TeacherClassPerformancePage teachingClassId="18" />); await select(); const signal = mocks.performance.mock.calls[0][1]; await select("Geometry");
    expect(signal.aborted).toBe(true); await screen.findByText(/no skill rows were provided/);
    await act(async () => old.resolve(ok(performance))); expect(screen.queryByRole("meter")).not.toBeInTheDocument();
  });
  it("class changes abort context loading and ignore obsolete responses", async () => {
    const old = deferred<ReturnType<typeof ok<typeof page>>>(); mocks.contexts.mockReturnValueOnce(old.promise).mockResolvedValueOnce(ok({ ...page, results: [] }));
    const view = render(<TeacherClassPerformancePage teachingClassId="18" />); const signal = mocks.contexts.mock.calls[0][2];
    view.rerender(<TeacherClassPerformancePage teachingClassId="19" />); expect(signal.aborted).toBe(true);
    await act(async () => old.resolve(ok(page))); await screen.findByText(/No assessment contexts available/); expect(screen.queryByText("Fractions")).not.toBeInTheDocument();
  });
  it("refresh during page loading ignores the old page completion", async () => {
    const old = deferred<ReturnType<typeof ok<typeof page>>>();
    mocks.contexts.mockResolvedValueOnce(ok({ ...page, total: 26 })).mockReturnValueOnce(old.promise).mockResolvedValueOnce(ok({ ...page, page: 2, results: [] }));
    render(<TeacherClassPerformancePage teachingClassId="18" />); await screen.findByText("Fractions");
    await userEvent.setup().click(screen.getByRole("button", { name: "Next" })); const signal = mocks.contexts.mock.calls[1][2];
    await userEvent.setup().click(screen.getByRole("button", { name: "Refresh contexts" })); expect(signal.aborted).toBe(true);
    await screen.findByText(/No assessment contexts on this page/); await act(async () => old.resolve(ok({ ...page, page: 2 })));
    expect(screen.queryByText("Fractions")).not.toBeInTheDocument(); expect(mocks.performance).not.toHaveBeenCalled();
  });
  it("refreshing contexts clears the selected performance and its metadata on denied access", async () => {
    mocks.contexts.mockResolvedValueOnce(ok(page)).mockResolvedValueOnce({ ok: false, status: 403, error: null });
    render(<TeacherClassPerformancePage teachingClassId="18" />); await select(); await screen.findByRole("meter", { name: /Arithmetic/ });
    await userEvent.setup().click(screen.getByRole("button", { name: "Refresh contexts" }));
    expect(screen.queryByRole("meter")).not.toBeInTheDocument(); await screen.findByRole("alert"); expect(screen.queryByText("Fractions")).not.toBeInTheDocument();
  });
  it("rejects a successful response correlated to a different class without displaying it", async () => {
    mocks.performance.mockResolvedValue(ok({ ...performance, context: { ...context, teaching_class_id: 19 } }));
    render(<TeacherClassPerformancePage teachingClassId="18" />); await select();
    expect(await screen.findByRole("alert")).toHaveTextContent("unexpected response"); expect(screen.queryByRole("meter")).not.toBeInTheDocument();
  });
  it.each([400, 401, 403, 404, 409, 413, 502, 503])("handles performance HTTP %s without old scores or internal details", async (code) => {
    mocks.performance.mockResolvedValueOnce(ok(performance)).mockResolvedValueOnce({ ok: false, status: code, error: { detail: "SECRET" } });
    render(<TeacherClassPerformancePage teachingClassId="18" />); await select(); await screen.findByRole("meter", { name: /Arithmetic/ });
    await userEvent.setup().click(screen.getByRole("button", { name: "Refresh performance" }));
    expect(screen.queryByRole("meter")).not.toBeInTheDocument(); await screen.findByRole("alert"); expect(screen.queryByText("SECRET")).not.toBeInTheDocument();
    if ([401, 403, 404].includes(code)) expect(screen.queryByText("Fractions")).not.toBeInTheDocument();
    if (code === 401) expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
  });
  it("network failure retries contexts without prematurely loading performance", async () => {
    mocks.contexts.mockRejectedValueOnce(new Error("SECRET")).mockResolvedValueOnce(ok(page));
    render(<TeacherClassPerformancePage teachingClassId="18" />); await screen.findByRole("alert");
    await userEvent.setup().click(screen.getByRole("button", { name: "Try again" })); await screen.findByText("Fractions"); expect(mocks.performance).not.toHaveBeenCalled();
  });
  it("unmount aborts selected performance loading", async () => {
    mocks.performance.mockReturnValue(new Promise(() => {})); const view = render(<TeacherClassPerformancePage teachingClassId="18" />); await select();
    const signal = mocks.performance.mock.calls[0][1]; view.unmount(); expect(signal.aborted).toBe(true);
  });
  it("identity changes clear protected data and late authorization failures cannot hide new identity data", async () => {
    const old = deferred<{ ok: false; status: number; error: null }>();
    mocks.performance.mockReturnValueOnce(old.promise).mockResolvedValueOnce(ok(performance));
    function Identity({ id }: { id: number }) {
      const value = { status: "authenticated", user: { ...MOCK_USERS.TEACHER, id }, sessionError: null, isLoggingOut: false, acceptUser: () => {}, reloadSession: async () => {}, logout: async () => true } as AuthContextValue;
      return <AuthContext.Provider value={value}><TeacherMyClassesGate><TeacherClassPerformancePage teachingClassId="18" /></TeacherMyClassesGate></AuthContext.Provider>;
    }
    const view = render(<Identity id={2} />); await select(); const signal = mocks.performance.mock.calls[0][1];
    view.rerender(<Identity id={12} />); expect(signal.aborted).toBe(true); expect(screen.queryByRole("meter")).not.toBeInTheDocument();
    await select(); await screen.findByRole("meter", { name: /Arithmetic/ }); await act(async () => old.resolve({ ok: false, status: 403, error: null }));
    expect(screen.getByRole("meter", { name: /Arithmetic/ })).toBeInTheDocument(); expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
  it("context controls are keyboard operable with loading state and responsive structure", async () => {
    render(<TeacherClassPerformancePage teachingClassId="18" />); const button = await screen.findByRole("button", { name: /View skill performance/ });
    button.focus(); await userEvent.setup().keyboard("{Enter}"); await screen.findByRole("meter", { name: /Arithmetic/ });
    expect(button).toHaveAttribute("aria-pressed", "true"); expect(screen.getByRole("region", { name: "Assessment contexts" })).toHaveAttribute("aria-busy", "false");
    expect(screen.getByRole("navigation", { name: "Assessment context pages" })).toBeInTheDocument();
  });
  it("requires explicit skill selection and action, with one request and keyboard-operable controls", async () => {
    mocks.history.mockResolvedValue(ok({ ...historyPage, skill_id: 2 }));
    render(<TeacherClassPerformancePage teachingClassId="18" />); await select();
    const selector = await screen.findByRole("combobox", { name: "Skill to review across assessments" });
    const trigger = screen.getByRole("button", { name: "View skill history" });
    expect(trigger).toBeDisabled(); expect(mocks.history).not.toHaveBeenCalled();
    await userEvent.setup().selectOptions(selector, "2"); expect(mocks.history).not.toHaveBeenCalled();
    trigger.focus(); await userEvent.setup().keyboard("{Enter}");
    await screen.findByRole("heading", { name: "Historical fractions" });
    expect(mocks.history).toHaveBeenCalledExactlyOnceWith(18, 2, { page: 1 }, expect.any(AbortSignal));
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("region", { name: "Skill history for Reasoning" })).toHaveAttribute("id", trigger.getAttribute("aria-controls"));
    await userEvent.setup().click(trigger); expect(mocks.history).toHaveBeenCalledTimes(1);
  });
  it("changing skills clears and aborts the old report without an automatic request", async () => {
    render(<TeacherClassPerformancePage teachingClassId="18" />); await select(); await openHistory();
    await screen.findByRole("heading", { name: "Historical fractions" }); const signal = mocks.history.mock.calls[0][3];
    await userEvent.setup().selectOptions(screen.getByRole("combobox"), "2");
    expect(signal.aborted).toBe(true); expect(screen.queryByRole("heading", { name: "Historical fractions" })).not.toBeInTheDocument();
    expect(mocks.history).toHaveBeenCalledTimes(1);
    mocks.history.mockResolvedValue(ok({ ...historyPage, skill_id: 2 }));
    await userEvent.setup().click(screen.getByRole("button", { name: "View skill history" }));
    expect(mocks.history).toHaveBeenLastCalledWith(18, 2, { page: 1 }, expect.any(AbortSignal));
  });
  it("hiding history restores focus, preserves the skill, and reopening resets pagination", async () => {
    mocks.history.mockResolvedValueOnce(ok({ ...historyPage, total: 26 })).mockResolvedValueOnce(ok({ ...historyPage, page: 2 })).mockResolvedValueOnce(ok(historyPage));
    render(<TeacherClassPerformancePage teachingClassId="18" />); await select(); await openHistory();
    await screen.findByRole("heading", { name: "Historical fractions" });
    await userEvent.setup().click(screen.getByRole("button", { name: "Next history page" })); await screen.findByText("Page 2 · 1 contexts reported");
    const signal = mocks.history.mock.calls[1][3];
    await userEvent.setup().click(screen.getByRole("button", { name: "Hide skill history" }));
    expect(signal.aborted).toBe(true); expect(screen.queryByRole("region", { name: "Skill history for Arithmetic" })).not.toBeInTheDocument();
    expect(screen.getByRole("combobox")).toHaveValue("1"); expect(screen.getByRole("button", { name: "View skill history" })).toHaveFocus();
    expect(mocks.history).toHaveBeenCalledTimes(2);
    await userEvent.setup().keyboard("{Enter}"); await screen.findByRole("heading", { name: "Historical fractions" });
    expect(mocks.history).toHaveBeenLastCalledWith(18, 1, { page: 1 }, expect.any(AbortSignal));
  });
  it("switching contexts aborts history and ignores a late access-loss response", async () => {
    const old = deferred<{ ok: false; status: number; error: null }>(); mocks.history.mockReturnValueOnce(old.promise);
    mocks.contexts.mockResolvedValue(ok({ ...page, results: [context, { ...context, id: 10, assessment: { ...context.assessment, title: "Geometry" } }] }));
    mocks.performance.mockResolvedValueOnce(ok(performance)).mockResolvedValueOnce(ok({ ...performance, context: { ...context, id: 10, assessment: { ...context.assessment, title: "Geometry" } } }));
    render(<TeacherClassPerformancePage teachingClassId="18" />); await select(); await openHistory();
    const signal = mocks.history.mock.calls[0][3]; await select("Geometry"); expect(signal.aborted).toBe(true);
    await screen.findByRole("combobox"); expect(screen.getByRole("combobox")).toHaveValue("");
    await act(async () => old.resolve({ ok: false, status: 403, error: null }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument(); expect(screen.getByRole("meter", { name: /Assessment performance for Arithmetic/ })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Skill history for Arithmetic" })).not.toBeInTheDocument();
  });
  it.each(["Refresh performance", "Refresh contexts"])("%s clears history selection and aborts its request", async (action) => {
    render(<TeacherClassPerformancePage teachingClassId="18" />); await select(); await openHistory(); await screen.findByRole("heading", { name: "Historical fractions" });
    const signal = mocks.history.mock.calls[0][3]; await userEvent.setup().click(screen.getByRole("button", { name: action }));
    expect(signal.aborted).toBe(true); expect(screen.queryByRole("heading", { name: "Historical fractions" })).not.toBeInTheDocument();
    if (action === "Refresh contexts") await select();
    const selector = await screen.findByRole("combobox"); expect(selector).toHaveValue("");
    expect(screen.getByRole("button", { name: "View skill history" })).toBeDisabled(); expect(mocks.history).toHaveBeenCalledTimes(1);
  });
  it("changing classes unmounts prior history and does not fetch another history automatically", async () => {
    const view = render(<TeacherClassPerformancePage teachingClassId="18" />); await select(); await openHistory();
    await screen.findByRole("heading", { name: "Historical fractions" }); const signal = mocks.history.mock.calls[0][3];
    view.rerender(<TeacherClassPerformancePage teachingClassId="19" />);
    expect(signal.aborted).toBe(true); expect(screen.queryByRole("heading", { name: "Historical fractions" })).not.toBeInTheDocument();
    await screen.findByRole("button", { name: "View skill performance for Fractions" }); expect(mocks.history).toHaveBeenCalledTimes(1);
  });
  it.each([401, 403, 404])("history HTTP %s access loss removes all protected class data", async (code) => {
    mocks.history.mockResolvedValueOnce(ok(historyPage)).mockResolvedValueOnce({ ok: false, status: code, error: { detail: "SECRET" } });
    render(<TeacherClassPerformancePage teachingClassId="18" />); await select(); await openHistory(); await screen.findByRole("heading", { name: "Historical fractions" });
    await userEvent.setup().click(screen.getByRole("button", { name: "Refresh skill history" })); await screen.findByRole("alert");
    expect(screen.queryByText("Fractions")).not.toBeInTheDocument(); expect(screen.queryByText("Historical fractions")).not.toBeInTheDocument();
    expect(screen.queryByRole("meter")).not.toBeInTheDocument(); expect(screen.queryByText("SECRET")).not.toBeInTheDocument();
    if (code === 401) expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
  });
  it("Teacher identity changes abort history and prevent old authorization failures affecting the new Teacher", async () => {
    const old = deferred<{ ok: false; status: number; error: null }>(); mocks.history.mockReturnValueOnce(old.promise).mockResolvedValueOnce(ok(historyPage));
    function Identity({ id }: { id: number }) {
      const value = { status: "authenticated", user: { ...MOCK_USERS.TEACHER, id }, sessionError: null, isLoggingOut: false, acceptUser: () => {}, reloadSession: async () => {}, logout: async () => true } as AuthContextValue;
      return <AuthContext.Provider value={value}><TeacherMyClassesGate><TeacherClassPerformancePage teachingClassId="18" /></TeacherMyClassesGate></AuthContext.Provider>;
    }
    const view = render(<Identity id={2} />); await select(); await openHistory(); const signal = mocks.history.mock.calls[0][3];
    view.rerender(<Identity id={12} />); expect(signal.aborted).toBe(true); expect(screen.queryByRole("region", { name: "Skill history for Arithmetic" })).not.toBeInTheDocument();
    await select(); await openHistory(); await screen.findByRole("heading", { name: "Historical fractions" });
    await act(async () => old.resolve({ ok: false, status: 403, error: null }));
    expect(screen.getByRole("heading", { name: "Historical fractions" })).toBeInTheDocument(); expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
  it("changing Teacher identity removes already-visible history and requires a fresh explicit selection", async () => {
    function Identity({ id }: { id: number }) {
      const value = { status: "authenticated", user: { ...MOCK_USERS.TEACHER, id }, sessionError: null, isLoggingOut: false, acceptUser: () => {}, reloadSession: async () => {}, logout: async () => true } as AuthContextValue;
      return <AuthContext.Provider value={value}><TeacherMyClassesGate><TeacherClassPerformancePage teachingClassId="18" /></TeacherMyClassesGate></AuthContext.Provider>;
    }
    const view = render(<Identity id={2} />); await select(); await openHistory();
    await screen.findByRole("heading", { name: "Historical fractions" }); const signal = mocks.history.mock.calls[0][3];
    view.rerender(<Identity id={12} />);
    expect(signal.aborted).toBe(true); expect(screen.queryByRole("heading", { name: "Historical fractions" })).not.toBeInTheDocument();
    expect(screen.queryByRole("meter")).not.toBeInTheDocument(); await select();
    expect(await screen.findByRole("combobox")).toHaveValue("");
    expect(screen.getByRole("button", { name: "View skill history" })).toBeDisabled(); expect(mocks.history).toHaveBeenCalledTimes(1);
  });
});
