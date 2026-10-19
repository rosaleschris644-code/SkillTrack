import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockLoadEnrollments = vi.fn();
const mockLoadSections = vi.fn();

vi.mock("@/lib/academics/client", () => ({
  loadStudentEnrollments: (...args: unknown[]) => mockLoadEnrollments(...args),
  loadSections: (...args: unknown[]) => mockLoadSections(...args),
}));

vi.mock("@/components/academics/student-enrollment-form-dialog", () => ({
  StudentEnrollmentFormDialog: ({ mode, enrollment, onSaved }: { mode: "create" | "edit"; enrollment?: typeof CURRENT; onSaved: (record: typeof CURRENT) => void }) => (
    <div role="dialog" aria-label={`${mode} enrollment`} data-record-id={enrollment?.id}>
      <button type="button" onClick={() => onSaved(enrollment ?? CURRENT)}>Complete {mode}</button>
    </div>
  ),
}));

import { StudentEnrollmentsSection } from "@/components/academics/student-enrollments-section";

const SECTION = {
  id: 12,
  name: "Rizal",
  academic_year: { id: 4, name: "2026-2027", starts_on: "2026-06-01", ends_on: "2027-03-31", is_active: true },
  grade_level: { id: 7, name: "Grade 7", position: 7, is_active: true },
};

const CURRENT = {
  id: 41,
  student: { id: 32, username: "grace", first_name: "Grace", last_name: "Hopper", is_active: true },
  section: SECTION,
  start_date: "2026-06-01",
  end_date: null,
  effective_end_date: "2027-03-31",
  status: "CURRENT" as const,
};

const HISTORICAL = {
  ...CURRENT,
  id: 42,
  student: { id: 33, username: "fallback", first_name: "", last_name: "", is_active: false },
  section: { ...SECTION, id: 13, name: "Bonifacio", academic_year: { ...SECTION.academic_year, is_active: false } },
  end_date: "2026-12-31",
  effective_end_date: "2026-12-31",
  status: "ENDED" as const,
};

const UPCOMING = {
  ...CURRENT,
  id: 43,
  student: {
    ...CURRENT.student,
    id: 34,
    username: "future",
    first_name: "Future",
    last_name: "Student",
  },
  status: "UPCOMING" as const,
};

beforeEach(() => {
  mockLoadEnrollments.mockReset();
  mockLoadSections.mockReset();
  mockLoadEnrollments.mockResolvedValue({ ok: true, status: 200, data: [CURRENT] });
  mockLoadSections.mockResolvedValue({ ok: true, status: 200, data: [SECTION] });
});

function tableRecords(count: number) {
  return Array.from({ length: count }, (_, index) => {
    const number = String(index + 1).padStart(2, "0");
    return { ...CURRENT, id: index + 1, student: { ...CURRENT.student, id: 100 + index, first_name: `Record ${number}`, last_name: "", username: `student${number}` } };
  });
}

function displayedNames() {
  return within(screen.getByRole("table")).getAllByRole("rowheader")
    .map((cell) => cell.querySelector("p")?.textContent);
}

describe("StudentEnrollmentsSection compact table", () => {
  it("renders semantic columns and a keyboard-focusable scroll region with sortable headers", async () => {
    mockLoadEnrollments.mockResolvedValue({ ok: true, status: 200, data: tableRecords(2) });
    const user = userEvent.setup();
    render(<StudentEnrollmentsSection />);
    const table = await screen.findByRole("table");
    expect(within(table).getAllByRole("columnheader").map((header) => header.textContent?.replace(/[↑↓↕]/g, ""))).toEqual(["Student","Username","Section","Grade Level","School Year","Enrollment Status","Actions"]);
    within(table).getAllByRole("columnheader").forEach((header) => expect(header).toHaveAttribute("scope", "col"));
    within(table).getAllByRole("rowheader").forEach((header) => expect(header).toHaveAttribute("scope", "row"));
    expect(table.querySelector("caption")).toHaveTextContent("Ten records per page");
    const region = screen.getByRole("region", { name: "Student Roster table" });
    expect(region).toHaveClass("max-w-full", "overflow-x-auto");
    expect(region).toHaveAttribute("tabindex", "0");
    expect(table).toHaveClass("table-fixed", "min-w-[72rem]");
    region.focus();
    await user.tab();
    const button = screen.getByRole("button", { name: "Sort by Student" });
    expect(button).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(button.closest("th")).toHaveAttribute("aria-sort", "descending");
    expect(screen.getByLabelText("Sort Student Roster")).toHaveValue("student:desc");
    expect(mockLoadEnrollments).toHaveBeenCalledTimes(1);
  });

  it("paginates all 23 loaded records and resets sorting without refetching or mutation", async () => {
    const data = tableRecords(23);
    data.forEach(Object.freeze);
    Object.freeze(data);
    mockLoadEnrollments.mockResolvedValue({ ok: true, status: 200, data });
    const user = userEvent.setup();
    render(<StudentEnrollmentsSection />);
    await screen.findByRole("table");
    expect(displayedNames()).toEqual(Array.from({ length: 10 }, (_, i) => `Record ${String(i + 1).padStart(2, "0")}`));
    expect(screen.getByText(/1–10 of 23/)).toHaveTextContent("Page 1 of 3");
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(displayedNames()[0]).toBe("Record 11");
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(displayedNames()).toEqual(["Record 21", "Record 22", "Record 23"]);
    expect(screen.getByText(/21–23 of 23/)).toHaveTextContent("Page 3 of 3");
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(screen.getByText(/Page 2 of 3/)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Sort Student Roster"), "student:desc");
    expect(screen.getByText(/Page 1 of 3/)).toBeInTheDocument();
    expect(displayedNames()[0]).toBe("Record 23");
    expect(mockLoadEnrollments).toHaveBeenCalledTimes(1);
    expect(data.map((record) => record.id)).toEqual(Array.from({ length: 23 }, (_, i) => i + 1));
  });

  it.each([0, 1, 10, 11])("handles pagination boundaries for %i records", async (count) => {
    mockLoadEnrollments.mockResolvedValue({ ok: true, status: 200, data: tableRecords(count) });
    render(<StudentEnrollmentsSection />);
    const page = await screen.findByText(new RegExp("Page 1 of " + Math.max(1, Math.ceil(count / 10))));
    expect(page).toHaveTextContent(`${count ? 1 : 0}–${Math.min(10, count)} of ${count}`);
    expect(screen.queryAllByRole("rowheader")).toHaveLength(Math.min(count, 10));
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next" }).hasAttribute("disabled")).toBe(count <= 10);
  });

  it.each([
    ["student:asc", ["Alpha","Beta","Gamma"]],
    ["student:desc", ["Gamma","Beta","Alpha"]],
    ["username:asc", ["Alpha","Gamma","Beta"]],
    ["username:desc", ["Beta","Gamma","Alpha"]],
    ["section:asc", ["Alpha","Gamma","Beta"]],
    ["section:desc", ["Beta","Gamma","Alpha"]],
    ["grade:asc", ["Gamma","Alpha","Beta"]],
    ["grade:desc", ["Beta","Alpha","Gamma"]],
    ["year:asc", ["Beta","Gamma","Alpha"]],
    ["year:desc", ["Alpha","Gamma","Beta"]],
    ["status:asc", ["Alpha","Gamma","Beta"]],
    ["status:desc", ["Beta","Gamma","Alpha"]],
  ] as const)("sorts %s over the full loaded data without mutating it", async (sort, expected) => {
    const data = [
      { ...CURRENT, id: 10, student: { ...CURRENT.student, first_name: "Beta", last_name: "", username: "c" }, section: { ...SECTION, name: "C", grade_level: { ...SECTION.grade_level, position: 10 }, academic_year: { ...SECTION.academic_year, name: "2020-2021" } }, status: "UPCOMING" as const },
      { ...CURRENT, id: 2, student: { ...CURRENT.student, first_name: "Alpha", last_name: "", username: "a" }, section: { ...SECTION, name: "A", grade_level: { ...SECTION.grade_level, position: 2 }, academic_year: { ...SECTION.academic_year, name: "2022-2023" } }, status: "CURRENT" as const },
      { ...CURRENT, id: 3, student: { ...CURRENT.student, first_name: "Gamma", last_name: "", username: "b" }, section: { ...SECTION, name: "B", grade_level: { ...SECTION.grade_level, position: 1 }, academic_year: { ...SECTION.academic_year, name: "2021-2022" } }, status: "ENDED" as const },
    ];
    const original = JSON.stringify(data);
    data.forEach(Object.freeze);
    Object.freeze(data);
    mockLoadEnrollments.mockResolvedValue({ ok: true, status: 200, data });
    const user = userEvent.setup();
    render(<StudentEnrollmentsSection />);
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Sort Student Roster"), sort);
    expect(displayedNames()).toEqual(expected);
    expect(JSON.stringify(data)).toBe(original);
    expect(mockLoadEnrollments).toHaveBeenCalledTimes(1);
  });

  it.each(["grade:asc", "grade:desc"])("uses ascending numeric ID ties for %s", async (sort) => {
    mockLoadEnrollments.mockResolvedValue({ ok: true, status: 200, data: [
      { ...CURRENT, id: 10, student: { ...CURRENT.student, first_name: "First input", last_name: "", username: "one" }, section: { ...SECTION, name: "Same", grade_level: { ...SECTION.grade_level, position: 7 }, academic_year: { ...SECTION.academic_year, name: "2026" } }, status: "CURRENT" as const },
      { ...CURRENT, id: 2, student: { ...CURRENT.student, first_name: "Second input", last_name: "", username: "two" }, section: { ...SECTION, name: "Same", grade_level: { ...SECTION.grade_level, position: 7 }, academic_year: { ...SECTION.academic_year, name: "2026" } }, status: "CURRENT" as const },
    ] });
    const user = userEvent.setup();
    render(<StudentEnrollmentsSection />);
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Sort Student Roster"), sort);
    expect(displayedNames()).toEqual(["Second input", "First input"]);
  });

  it("wraps long names without hiding actions", async () => {
    const name = "LongUnbrokenAcademicName".repeat(12);
    const record = { ...CURRENT, student: { ...CURRENT.student, first_name: name, last_name: "" } };
    mockLoadEnrollments.mockResolvedValue({ ok: true, status: 200, data: [record] });
    render(<StudentEnrollmentsSection />);
    const header = (await screen.findByText(name)).closest("th")!;
    expect(header).toHaveClass("[overflow-wrap:anywhere]");
    expect(header).not.toHaveClass("truncate");
    expect(within(header.closest("tr")!).getByRole("button", { name: /edit/i })).toBeInTheDocument();
  });

  it.each([401, 403])("retains safe HTTP %i error handling", async (status) => {
    mockLoadEnrollments.mockResolvedValue({ ok: false, status });
    render(<StudentEnrollmentsSection />);
    expect(await screen.findByText(status === 401 ? "Your session has expired. Sign in again." : "School setup is available only to administrators.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("aborts its list request on unmount", () => {
    mockLoadEnrollments.mockReturnValue(new Promise(() => {}));
    const view = render(<StudentEnrollmentsSection />);
    const signal = mockLoadEnrollments.mock.calls[0][1] as AbortSignal;
    view.unmount();
    expect(signal.aborted).toBe(true);
  });
});

describe("StudentEnrollmentsSection", () => {

  it.each([false, true])("retains the page during a mutation refresh and clamps reduced data: %s", async (shrink) => {
    const data = tableRecords(23);
    let resolveRefresh!: (value: unknown) => void;
    mockLoadEnrollments.mockResolvedValueOnce({ ok: true, status: 200, data })
      .mockImplementationOnce(() => new Promise((resolve) => { resolveRefresh = resolve; }));
    const user = userEvent.setup();
    render(<StudentEnrollmentsSection />);
    await screen.findByRole("table");
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Edit enrollment for Record 21" }));
    const dialog = screen.getByRole("dialog", { name: "edit enrollment" });
    expect(dialog).toHaveAttribute("data-record-id", "21");
    await user.click(within(dialog).getByRole("button", { name: "Complete edit" }));
    await waitFor(() => expect(mockLoadEnrollments).toHaveBeenCalledTimes(2));
    expect(screen.getByText("Loading Student Roster.")).toBeInTheDocument();
    const refreshed = data;
    await act(async () => resolveRefresh({ ok: true, status: 200, data: shrink ? refreshed.slice(0, 10) : refreshed }));
    expect(screen.getByText(shrink ? /Page 1 of 1/ : /Page 3 of 3/)).toBeInTheDocument();
    expect(screen.getAllByRole("rowheader")).toHaveLength(shrink ? 10 : 3);
  });

  it("resets pages for server filters while sorting only the returned matching subset", async () => {
    const data = tableRecords(23).map((record, index) => ({
      ...record, section: { ...record.section, id: index < 15 ? 12 : 13 },
    }));
    mockLoadEnrollments.mockImplementation(async (filters) => ({ ok: true, status: 200,
      data: data.filter((record) => !filters.sectionId || record.section.id === filters.sectionId),
    }));
    const user = userEvent.setup();
    render(<StudentEnrollmentsSection />);
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Sort Student Roster"), "student:desc");
    await user.click(screen.getByRole("button", { name: "Next" }));
    const filter = screen.getByLabelText("Section");
    await waitFor(() => expect(filter).toBeEnabled());
    await user.selectOptions(filter, "12");
    await screen.findByText(/1–10 of 15 matching records returned by the server/);
    expect(displayedNames()[0]).toBe("Record 15");
    expect(screen.getByText(/Page 1 of 2/)).toBeInTheDocument();
    expect(mockLoadEnrollments).toHaveBeenLastCalledWith({ sectionId: 12 }, expect.any(AbortSignal));
    expect(mockLoadEnrollments).toHaveBeenCalledTimes(2);
    await user.selectOptions(filter, "");
    await screen.findByText(/1–10 of 23 matching records returned by the server/);
    expect(displayedNames()[0]).toBe("Record 23");
    expect(mockLoadEnrollments).toHaveBeenCalledTimes(3);
  });

  it("ignores a stale earlier response after the server filter changes", async () => {
    let resolveOld!: (value: unknown) => void;
    mockLoadEnrollments.mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }))
      .mockResolvedValue({ ok: true, status: 200, data: tableRecords(1) });
    const user = userEvent.setup();
    render(<StudentEnrollmentsSection />);
    const oldSignal = mockLoadEnrollments.mock.calls[0][1] as AbortSignal;
    const filter = await screen.findByLabelText("Section");
    await waitFor(() => expect(filter).toBeEnabled());
    await user.selectOptions(filter, "12");
    await screen.findByRole("table");
    expect(oldSignal.aborted).toBe(true);
    await act(async () => resolveOld({ ok: true, status: 200, data: tableRecords(23) }));
    expect(displayedNames()).toEqual(["Record 01"]);
    expect(screen.getByText(/1–1 of 1 matching records returned by the server/)).toBeInTheDocument();
  });
  it("shows loading, retryable error, and both empty states", async () => {
    mockLoadEnrollments.mockReturnValueOnce(new Promise(() => {}));
    const loading = render(<StudentEnrollmentsSection />);
    expect(screen.getByText("Loading Student Roster.")).toBeInTheDocument();
    loading.unmount();

    mockLoadEnrollments.mockResolvedValueOnce({ ok: false, status: 503 }).mockResolvedValueOnce({ ok: true, status: 200, data: [] });
    const user = userEvent.setup();
    render(<StudentEnrollmentsSection />);
    await user.click(await screen.findByRole("button", { name: /try again/i }));
    expect(await screen.findByText("No students enrolled yet.")).toBeInTheDocument();

    mockLoadEnrollments.mockResolvedValueOnce({ ok: true, status: 200, data: [] });
    await user.selectOptions(screen.getByLabelText("Section"), "12");
    expect(await screen.findByText("No enrollments found for this Section.")).toBeInTheDocument();
  });

  it("renders names, fallback, statuses, dates, and historical badges", async () => {
    mockLoadEnrollments.mockResolvedValueOnce({ ok: true, status: 200, data: [CURRENT, HISTORICAL, UPCOMING] });
    render(<StudentEnrollmentsSection />);

    const currentRow = (await screen.findByText("Grace Hopper")).closest("tr")!;
    expect(within(currentRow).getByRole("rowheader")).toBeInTheDocument();
    expect(within(currentRow).getByText("Current")).toBeInTheDocument();
    expect(within(currentRow).getByText(/Through School Year end.*Mar 31, 2027/i)).toBeInTheDocument();
    expect(
      within(currentRow).getByRole("group", { name: "Actions for Grace Hopper" }),
    ).toBeInTheDocument();
    const historicalRow = screen.getByText("fallback").closest("tr")!;
    expect(within(historicalRow).getByText("Inactive Student")).toBeInTheDocument();
    expect(within(historicalRow).getByText("Historical Section")).toBeInTheDocument();
    expect(within(historicalRow).getByText("Ended")).toBeInTheDocument();
    expect(within(historicalRow).getByText("Dec 31, 2026")).toBeInTheDocument();
    expect(screen.getByText("Upcoming")).toBeInTheDocument();
  });

  it("reloads using a numeric Section filter", async () => {
    const user = userEvent.setup();
    render(<StudentEnrollmentsSection />);
    await user.selectOptions(await screen.findByLabelText("Section"), "12");
    await waitFor(() => expect(mockLoadEnrollments).toHaveBeenLastCalledWith({ sectionId: 12 }, expect.any(AbortSignal)));
  });

  it("keeps roster records usable when filter choices fail and retries choices", async () => {
    mockLoadSections.mockResolvedValueOnce({ ok: false, status: 503 });
    const user = userEvent.setup();
    render(<StudentEnrollmentsSection />);
    expect(await screen.findByText("Grace Hopper")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /try again/i }));
    await waitFor(() => expect(mockLoadSections).toHaveBeenCalledTimes(2));
  });

  it("opens create and edit dialogs without exposing destructive actions", async () => {
    const user = userEvent.setup();
    render(<StudentEnrollmentsSection />);
    await screen.findByText("Grace Hopper");
    expect(screen.queryByRole("button", { name: /delete|remove/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /enroll student/i }));
    expect(screen.getByRole("dialog", { name: "create enrollment" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /edit enrollment for Grace Hopper/i }));
    expect(screen.getByRole("dialog", { name: "edit enrollment" })).toBeInTheDocument();
  });

  it("reloads and announces successful create and edit mutations", async () => {
    const user = userEvent.setup();
    render(<StudentEnrollmentsSection />);
    await screen.findByText("Grace Hopper");
    await user.click(screen.getByRole("button", { name: /enroll student/i }));
    await user.click(screen.getByRole("button", { name: "Complete create" }));
    expect(await screen.findByText("Student enrolled successfully.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /edit enrollment for Grace Hopper/i }));
    await user.click(screen.getByRole("button", { name: "Complete edit" }));
    expect(await screen.findByText("Enrollment updated successfully.")).toBeInTheDocument();
    await waitFor(() => expect(mockLoadEnrollments).toHaveBeenCalledTimes(3));
  });
});
