import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { AuthContext, type AuthContextValue } from "@/components/auth/auth-provider";
import { MOCK_USERS, renderWithAuth } from "@/test/test-utils";
import { classesPage as rawClassesPage, rosterPage as rawRosterPage } from "@/lib/academics/teacher-my-classes.test-fixtures";
import { parseTeacherClassRosterPage, parseTeacherMyClassesPage } from "@/lib/academics/types";
import type { TeacherClassPageResult } from "@/lib/academics/client";
import type { TeacherClassRosterPage as RosterData, TeacherMyClassesPage as ClassesData } from "@/lib/academics/types";

const mocks = vi.hoisted(() => ({ classes: vi.fn(), roster: vi.fn() }));
vi.mock("@/lib/academics/client", () => ({ loadTeacherMyClasses: mocks.classes, loadTeacherClassRoster: mocks.roster }));
vi.mock("@/components/workspace/workspace-shell", () => ({ WorkspaceShell: ({ children }: { children: ReactNode }) => <main>{children}</main> }));

import MyClassesRoute from "@/app/(protected)/workspace/my-classes/page";
import RosterRoute from "@/app/(protected)/workspace/my-classes/[teachingClassId]/page";
import { TeacherMyClassesPage } from "@/components/academics/teacher-my-classes-page";
import { TeacherClassRosterPage } from "@/components/academics/teacher-class-roster-page";
import { TeacherMyClassesGate } from "@/components/academics/teacher-my-classes-gate";

const success = <T,>(data: T) => ({ ok: true as const, status: 200, data });
const classesPage = parseTeacherMyClassesPage(rawClassesPage)!;
const rosterPage = parseTeacherClassRosterPage(rawRosterPage)!;
const teacherClass = classesPage.results[0];
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (value: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.classes.mockResolvedValue(success(classesPage));
  mocks.roster.mockResolvedValue(success(rosterPage));
});

describe("Teacher-only My Classes pages", () => {
  it.each(["ADMIN", "STUDENT", "PARENT"] as const)("direct URL role %s does not mount either data loader", async (role) => {
    const view = renderWithAuth(<MyClassesRoute />, { user: MOCK_USERS[role] });
    expect(screen.getByRole("heading", { name: "My Classes is unavailable." })).toBeInTheDocument();
    const detail = await RosterRoute({ params: Promise.resolve({ teachingClassId: "18" }) });
    view.rerender(detail);
    expect(screen.getByRole("heading", { name: "My Classes is unavailable." })).toBeInTheDocument();
    expect(mocks.classes).not.toHaveBeenCalled();
    expect(mocks.roster).not.toHaveBeenCalled();
    expect(screen.queryByText("@learner")).not.toBeInTheDocument();
  });

  it("missing identity does not mount protected content", () => {
    renderWithAuth(<TeacherMyClassesGate><TeacherClassRosterPage teachingClassId="18" /></TeacherMyClassesGate>, { user: null });
    expect(mocks.roster).not.toHaveBeenCalled();
  });

  it("Teacher routes render the actual list and exact roster", async () => {
    const view = renderWithAuth(<MyClassesRoute />, { user: MOCK_USERS.TEACHER });
    expect(await screen.findByRole("link", { name: "View roster for Rizal, Mathematics" })).toHaveAttribute("href", "/workspace/my-classes/18");
    view.rerender(await RosterRoute({ params: Promise.resolve({ teachingClassId: "18" }) }));
    expect(await screen.findByText("@learner")).toBeInTheDocument();
    expect(mocks.roster).toHaveBeenCalledWith(18, { page: 1 }, expect.any(AbortSignal));
  });

  it("changing Teacher identity clears records and aborts the old context", async () => {
    const pending = deferred<TeacherClassPageResult<RosterData>>();
    mocks.roster.mockResolvedValueOnce(success({ ...rosterPage, results: [{ id: 31, username: "old-student", first_name: "Old", last_name: "Student" }] }))
      .mockReturnValueOnce(pending.promise);
    function Identity({ id }: { id: number }) {
      const value = {
        status: "authenticated", user: { ...MOCK_USERS.TEACHER, id }, sessionError: null,
        isLoggingOut: false, acceptUser: () => {}, reloadSession: async () => {}, logout: async () => true,
      } as AuthContextValue;
      return <AuthContext.Provider value={value}><TeacherMyClassesGate><TeacherClassRosterPage teachingClassId="18" /></TeacherMyClassesGate></AuthContext.Provider>;
    }
    const view = render(<Identity id={2} />);
    expect(await screen.findByText("Old Student")).toBeInTheDocument();
    const firstSignal = mocks.roster.mock.calls[0][2];
    view.rerender(<Identity id={12} />);
    expect(screen.queryByText("Old Student")).not.toBeInTheDocument();
    expect(firstSignal.aborted).toBe(true);
    expect(mocks.roster).toHaveBeenCalledTimes(2);
  });
});

describe("My Classes list", () => {
  it("presents both authorized actions as consistent wrapping buttons with exact destinations and keyboard order", async () => {
    const user = userEvent.setup();
    render(<TeacherMyClassesPage />);
    const group = await screen.findByRole("group", { name: "Actions for Rizal, Mathematics" });
    expect(group).toHaveClass("flex", "flex-wrap", "min-w-0", "gap-2");
    const roster = within(group).getByRole("link", { name: "View roster for Rizal, Mathematics" });
    const performance = within(group).getByRole("link", { name: "Assessment performance for Rizal, Mathematics" });
    expect(roster).toHaveAttribute("href", "/workspace/my-classes/18");
    expect(performance).toHaveAttribute("href", "/workspace/my-classes/18/performance");
    for (const link of [roster, performance]) {
      expect(link).toHaveClass(
        "min-h-control", "max-sm:min-h-touch", "pointer-coarse:min-h-touch", "min-w-0",
        "justify-center", "rounded-control", "border", "gap-2", "py-2", "text-center",
        "font-semibold", "focus-visible:ring-2", "focus-visible:ring-ring",
      );
    }
    roster.focus();
    await user.tab();
    expect(performance).toHaveFocus();
    expect(mocks.classes).toHaveBeenCalledTimes(1);
  });

  it("wraps long class names without changing action availability or routes", async () => {
    const section = "LongUnbrokenSectionName".repeat(6);
    const subject = "Applied Mathematics and Integrated Problem Solving";
    mocks.classes.mockResolvedValueOnce(success({
      ...classesPage,
      total: 2,
      results: [
        teacherClass,
        { ...teacherClass, id: 19, section: { ...teacherClass.section, name: section }, subject: { ...teacherClass.subject, name: subject } },
      ],
    }));
    render(<TeacherMyClassesPage />);
    const list = await screen.findByRole("list", { name: "Assigned teaching classes" });
    expect(list).toHaveClass("grid", "items-start");
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(within(list).getByRole("heading", { name: "Rizal — Mathematics", level: 3 })).toBeInTheDocument();
    expect(within(list).getByRole("heading", { name: `${section} — ${subject}`, level: 3 })).toHaveClass("[overflow-wrap:anywhere]");
    const links = within(screen.getByRole("group", { name: `Actions for ${section}, ${subject}` })).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/workspace/my-classes/19", "/workspace/my-classes/19/performance"]);
  });

  it("shows loading, requests only page 1, and does not duplicate a request on rerender", async () => {
    const pending = deferred<TeacherClassPageResult<ClassesData>>();
    mocks.classes.mockReturnValueOnce(pending.promise);
    const view = render(<TeacherMyClassesPage />);
    expect(screen.getByText("Loading your classes")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Assigned classes" })).toHaveAttribute("aria-busy", "true");
    view.rerender(<TeacherMyClassesPage />);
    expect(mocks.classes).toHaveBeenCalledExactlyOnceWith({ page: 1 }, expect.any(AbortSignal));
    await act(async () => pending.resolve(success(classesPage)));
    expect(screen.getByText("Current")).toBeInTheDocument();
    expect(screen.getByText("2026-2027")).toBeInTheDocument();
    expect(screen.getByText("Grade 7")).toBeInTheDocument();
    expect(screen.getByText("Primary Teacher")).toBeInTheDocument();
  });

  it("shows Upcoming/Co-teacher and no roster link for unavailable classes", async () => {
    mocks.classes.mockResolvedValueOnce(success({ ...classesPage, total: 3, results: [
      teacherClass,
      { ...teacherClass, id: 19, teacher_assignment: { ...teacherClass.teacher_assignment, status: "UPCOMING", role: "CO_TEACHER" }, roster_available: false },
      { ...teacherClass, id: 20, roster_available: false },
    ] }));
    render(<TeacherMyClassesPage />);
    const list = await screen.findByRole("list", { name: "Assigned teaching classes" });
    expect(within(list).getAllByRole("link")).toHaveLength(2);
    expect(within(list).getByRole("link", { name: "Assessment performance for Rizal, Mathematics" })).toHaveAttribute("href", "/workspace/my-classes/18/performance");
    expect(screen.getByText("Upcoming")).toBeInTheDocument();
    expect(screen.getByText("Upcoming")).toBeVisible();
    expect(screen.getAllByText("Current")).toHaveLength(2);
    expect(screen.getByText("Co-teacher")).toBeInTheDocument();
    expect(screen.getAllByText("Roster not available yet.")).toHaveLength(2);
  });

  it("shows a truthful empty state and disabled boundaries", async () => {
    mocks.classes.mockResolvedValueOnce(success({ ...classesPage, total: 0, results: [] }));
    render(<TeacherMyClassesPage />);
    expect(await screen.findByText("No classes assigned yet.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  });

  it("paginates once, clears old rows, and recovers beyond-last pages", async () => {
    const user = userEvent.setup();
    const second = deferred<TeacherClassPageResult<ClassesData>>();
    mocks.classes.mockResolvedValueOnce(success({ ...classesPage, total: 26 })).mockReturnValueOnce(second.promise)
      .mockResolvedValueOnce(success(classesPage));
    render(<TeacherMyClassesPage />);
    const next = await screen.findByRole("button", { name: "Next" });
    await waitFor(() => expect(next).toBeEnabled());
    await user.click(next);
    expect(screen.queryByText("Rizal — Mathematics")).not.toBeInTheDocument();
    expect(mocks.classes).toHaveBeenLastCalledWith({ page: 2 }, expect.any(AbortSignal));
    await act(async () => second.resolve(success({ ...classesPage, page: 2, total: 1, results: [] })));
    expect(screen.getByText("No classes on this page.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Return to first page" }));
    expect(await screen.findByText("Rizal — Mathematics")).toBeInTheDocument();
    expect(mocks.classes).toHaveBeenCalledTimes(3);
  });

  it("retries failures and keeps keyboard-accessible roster navigation", async () => {
    mocks.classes.mockResolvedValueOnce({ ok: false, status: 503 }).mockResolvedValueOnce(success(classesPage));
    const user = userEvent.setup();
    render(<TeacherMyClassesPage />);
    await user.click(await screen.findByRole("button", { name: "Try again" }));
    const link = await screen.findByRole("link", { name: /View roster/ });
    await user.tab();
    expect(link).toHaveFocus();
    expect(link).toHaveClass("min-h-control", "max-sm:min-h-touch", "pointer-coarse:min-h-touch");
    expect(mocks.classes).toHaveBeenCalledTimes(2);
  });

  it("aborts unmount and ignores a later fulfilled response", async () => {
    const pending = deferred<TeacherClassPageResult<ClassesData>>();
    mocks.classes.mockReturnValueOnce(pending.promise);
    const view = render(<TeacherMyClassesPage />);
    const signal = mocks.classes.mock.calls[0][1];
    view.unmount();
    expect(signal.aborted).toBe(true);
    await act(async () => pending.resolve(success(classesPage)));
    expect(screen.queryByText("Rizal — Mathematics")).not.toBeInTheDocument();
  });
});

describe("Read-only Section roster", () => {
  it("renders only names/usernames with fallback, metadata, and no mutation controls", async () => {
    mocks.roster.mockResolvedValueOnce(success({ ...rosterPage, results: [
      { id: 31, username: "one", first_name: " Ada ", last_name: " Santos " },
      { id: 32, username: "fallback", first_name: " ", last_name: "" },
    ] }));
    render(<TeacherClassRosterPage teachingClassId="18" />);
    expect(screen.getByRole("link", { name: "Back to My Classes" })).toHaveAttribute("href", "/workspace/my-classes");
    expect(screen.getByRole("heading", { level: 1, name: "Class roster" })).toBeInTheDocument();
    const table = await screen.findByRole("table", { name: "Current students" });
    expect(within(table).getByRole("columnheader", { name: "Student name" })).toHaveAttribute("scope", "col");
    expect(within(table).getByRole("columnheader", { name: "Username" })).toHaveAttribute("scope", "col");
    const [, namedRow, fallbackRow] = within(table).getAllByRole("row");
    const [name, username] = within(namedRow).getAllByRole("cell");
    expect(within(name).getByText("Student name")).toBeInTheDocument();
    expect(within(name).getByText("Ada Santos")).toBeInTheDocument();
    expect(within(username).getByText("Username")).toBeInTheDocument();
    expect(within(username).getByText("@one")).toBeInTheDocument();
    expect(within(fallbackRow).getByText("fallback")).toBeInTheDocument();
    expect(within(fallbackRow).getByText("@fallback")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Rizal — Mathematics" })).toBeInTheDocument();
    for (const text of ["Grade 7", "Current", "2026-2027", "Primary Teacher", "Assignment period"]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    expect(screen.getByText(/shared across the Section's subjects/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /edit|save|delete|enroll/i })).not.toBeInTheDocument();
    expect(mocks.classes).not.toHaveBeenCalled();
  });

  it("handles an authorized empty roster", async () => {
    mocks.roster.mockResolvedValueOnce(success({ ...rosterPage, total: 0, results: [] }));
    render(<TeacherClassRosterPage teachingClassId="18" />);
    expect(await screen.findByText("No students enrolled in this class yet.")).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Current students" })).not.toBeInTheDocument();
    expect(screen.getByText("Page 1 · 0 students")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  });

  it.each([
    [401, "Your session has expired. Sign in again."],
    [403, "Access denied. These classes are available only to authorized teachers."],
    [404, "This class is not available or is no longer accessible."],
    [502, "We received an invalid response. Please try again."],
    [503, "SkillTrack is temporarily unavailable. Please try again."],
  ])("shows safe HTTP %s guidance and retries", async (status, message) => {
    const user = userEvent.setup();
    mocks.roster.mockResolvedValueOnce({ ok: false, status }).mockResolvedValueOnce(success(rosterPage));
    render(<TeacherClassRosterPage teachingClassId="18" />);
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByText("@learner")).not.toBeInTheDocument();
    if (status === 401) expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("@learner")).toBeInTheDocument();
    expect(mocks.roster).toHaveBeenCalledTimes(2);
  });

  it.each(["0", "-1", "1.5", "bad", "9007199254740992", "01"])("invalid route ID %s never requests data", (id) => {
    render(<TeacherClassRosterPage teachingClassId={id} />);
    expect(screen.getByText("This class is not available.")).toBeInTheDocument();
    expect(mocks.roster).not.toHaveBeenCalled();
  });

  it("clears prior roster while paging; authorization loss leaves no prior records or metadata", async () => {
    const user = userEvent.setup();
    const pending = deferred<TeacherClassPageResult<RosterData>>();
    mocks.roster.mockResolvedValueOnce(success({ ...rosterPage, total: 26 })).mockReturnValueOnce(pending.promise);
    render(<TeacherClassRosterPage teachingClassId="18" />);
    expect(await screen.findByText("@learner")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("region", { name: "Roster details" })).toHaveAttribute("aria-busy", "true");
    expect(screen.getByText("Loading class roster")).toBeInTheDocument();
    expect(screen.getByText("Loading page 2…")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    expect(screen.queryByText("@learner")).not.toBeInTheDocument();
    expect(screen.queryByText("Rizal — Mathematics")).not.toBeInTheDocument();
    await act(async () => pending.resolve({ ok: false, status: 403 }));
    expect(screen.getByText(/Access denied/)).toBeInTheDocument();
    expect(screen.queryByText("@learner")).not.toBeInTheDocument();
    expect(mocks.roster).toHaveBeenLastCalledWith(18, { page: 2 }, expect.any(AbortSignal));
  });

  it("resets pagination on class changes, aborts old requests, and ignores stale successes", async () => {
    const user = userEvent.setup();
    const old = deferred<TeacherClassPageResult<RosterData>>();
    const newer = deferred<TeacherClassPageResult<RosterData>>();
    mocks.roster.mockResolvedValueOnce(success({ ...rosterPage, total: 26 })).mockReturnValueOnce(old.promise).mockReturnValueOnce(newer.promise);
    const view = render(<TeacherClassRosterPage teachingClassId="18" />);
    await screen.findByText("@learner");
    await user.click(screen.getByRole("button", { name: "Next" }));
    const oldSignal = mocks.roster.mock.calls[1][2];
    view.rerender(<TeacherClassRosterPage teachingClassId="19" />);
    expect(oldSignal.aborted).toBe(true);
    expect(mocks.roster).toHaveBeenLastCalledWith(19, { page: 1 }, expect.any(AbortSignal));
    await act(async () => newer.resolve(success({ ...rosterPage, teaching_class: { ...teacherClass, id: 19 }, results: [{ id: 55, username: "new-learner", first_name: "New", last_name: "Learner" }] })));
    await act(async () => old.resolve(success(rosterPage)));
    expect(screen.getByText("New Learner")).toBeInTheDocument();
    expect(screen.queryByText("@learner")).not.toBeInTheDocument();
  });

  it("ignores a stale network failure after switching class IDs", async () => {
    const old = deferred<TeacherClassPageResult<RosterData>>();
    mocks.roster.mockReturnValueOnce(old.promise).mockResolvedValueOnce(success({ ...rosterPage, teaching_class: { ...teacherClass, id: 19 } }));
    const view = render(<TeacherClassRosterPage teachingClassId="18" />);
    view.rerender(<TeacherClassRosterPage teachingClassId="19" />);
    await screen.findByText("@learner");
    await act(async () => old.reject(new Error("PRIVATE network failure")));
    expect(screen.getByText("@learner")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText(/PRIVATE/)).not.toBeInTheDocument();
  });

  it("shows a safe network error without raw exception details", async () => {
    mocks.roster.mockRejectedValueOnce(new Error("PRIVATE transport detail"));
    render(<TeacherClassRosterPage teachingClassId="18" />);
    expect(await screen.findByText("SkillTrack is temporarily unavailable. Please try again.")).toBeInTheDocument();
    expect(screen.queryByText(/PRIVATE/)).not.toBeInTheDocument();
  });

  it("renders one page of 25 identities without fetching extra pages", async () => {
    const results = Array.from({ length: 25 }, (_, i) => ({ id: i + 1, username: `learner-${i}`, first_name: "", last_name: "" }));
    mocks.roster.mockResolvedValueOnce(success({ ...rosterPage, total: 200, results }));
    render(<TeacherClassRosterPage teachingClassId="18" />);
    const table = await screen.findByRole("table", { name: "Current students" });
    expect(within(within(table).getAllByRole("rowgroup")[1]).getAllByRole("row")).toHaveLength(25);
    expect(screen.getByText("Page 1 · 200 students")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();
    expect(mocks.roster).toHaveBeenCalledTimes(1);
  });

  it("uses the reported total and renders the final partial page from the server", async () => {
    const user = userEvent.setup();
    const students = Array.from({ length: 42 }, (_, index) => ({
      id: index + 1, username: `learner-${index + 1}`, first_name: "", last_name: "",
    }));
    mocks.roster.mockResolvedValueOnce(success({ ...rosterPage, total: 42, results: students.slice(0, 25) }))
      .mockResolvedValueOnce(success({ ...rosterPage, page: 2, total: 42, results: students.slice(25) }));
    render(<TeacherClassRosterPage teachingClassId="18" />);
    expect(await screen.findByText("Page 1 · 42 students")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Page 2 · 42 students")).toBeInTheDocument();
    const table = screen.getByRole("table", { name: "Current students" });
    expect(within(within(table).getAllByRole("rowgroup")[1]).getAllByRole("row")).toHaveLength(17);
    expect(within(table).getByText("@learner-42")).toBeInTheDocument();
    expect(within(table).queryByText("@learner-25")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    expect(mocks.roster).toHaveBeenLastCalledWith(18, { page: 2 }, expect.any(AbortSignal));
  });

  it.each(["Previous", "Return to first page"])("recovers from an out-of-range roster page with keyboard %s", async (action) => {
    const user = userEvent.setup();
    mocks.roster.mockResolvedValueOnce(success({ ...rosterPage, total: 26 }))
      .mockResolvedValueOnce(success({ ...rosterPage, page: 2, total: 1, results: [] }))
      .mockResolvedValueOnce(success(rosterPage));
    render(<TeacherClassRosterPage teachingClassId="18" />);
    await screen.findByText("@learner");
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("No students on this page.")).toBeInTheDocument();
    const recovery = screen.getByRole("button", { name: action });
    recovery.focus();
    await user.keyboard("{Enter}");
    expect(await screen.findByText("@learner")).toBeInTheDocument();
    expect(mocks.roster).toHaveBeenLastCalledWith(18, { page: 1 }, expect.any(AbortSignal));
    expect(mocks.classes).not.toHaveBeenCalled();
  });

  it("does not show a false error after cancellation or late rejection on unmount", async () => {
    const pending = deferred<TeacherClassPageResult<RosterData>>();
    mocks.roster.mockReturnValueOnce(pending.promise);
    const view = render(<TeacherClassRosterPage teachingClassId="18" />);
    const signal = mocks.roster.mock.calls[0][2];
    view.unmount();
    expect(signal.aborted).toBe(true);
    await act(async () => pending.reject(new DOMException("Aborted", "AbortError")));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("wraps long identities and titles in shrinkable responsive surfaces", async () => {
    const subject = "Long subject ".repeat(30).trim();
    const section = "LongSection".repeat(8);
    const username = "learner".repeat(60);
    const studentName = "Verylongname".repeat(60);
    mocks.roster.mockResolvedValueOnce(success({
      ...rosterPage,
      teaching_class: { ...teacherClass, section: { ...teacherClass.section, name: section }, subject: { id: 9, name: subject } },
      results: [{ id: 31, username, first_name: studentName, last_name: "" }],
    }));
    render(<TeacherClassRosterPage teachingClassId="18" />);
    const table = await screen.findByRole("table", { name: "Current students" });
    expect(table).toHaveClass("w-full", "table-fixed");
    expect(screen.getByRole("region", { name: "Student records" })).toHaveClass("adaptive-records", "op-surface");
    const [, studentRow] = within(table).getAllByRole("row");
    expect(studentRow).toHaveClass("min-w-0");
    const [nameField, usernameField] = within(studentRow).getAllByRole("cell");
    expect(nameField).toHaveClass("[overflow-wrap:anywhere]");
    expect(usernameField).toHaveClass("[overflow-wrap:anywhere]");
    expect(within(nameField).getByText(studentName)).toBeInTheDocument();
    expect(within(usernameField).getByText(`@${username}`)).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: `${section} — ${subject}` })).toHaveClass("[overflow-wrap:anywhere]");
    expect(screen.getByText("Page 1 · 1 student")).toBeInTheDocument();
  });
});
