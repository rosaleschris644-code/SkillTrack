import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockLoadAssignments = vi.fn();
const mockLoadTeachingClasses = vi.fn();

vi.mock("@/lib/academics/client", () => ({
  loadTeacherClassAssignments: (...args: unknown[]) => mockLoadAssignments(...args),
  loadTeachingClasses: (...args: unknown[]) => mockLoadTeachingClasses(...args),
}));

vi.mock("@/components/academics/teacher-class-assignment-form-dialog", () => ({
  TeacherClassAssignmentFormDialog: ({
    mode,
    assignment,
    onSaved,
  }: {
    mode: "create" | "edit";
    assignment?: typeof ASSIGNMENT;
    onSaved: (record: typeof ASSIGNMENT) => void;
  }) => (
    <div role="dialog" aria-label={`${mode} assignment`} data-record-id={assignment?.id}>
      <button type="button" onClick={() => onSaved(assignment ?? ASSIGNMENT)}>
        Complete {mode}
      </button>
    </div>
  ),
}));

vi.mock("@/components/academics/teacher-class-assignment-remove-dialog", () => ({
  TeacherClassAssignmentRemoveDialog: ({
    assignment,
    onRemoved,
  }: {
    assignment: typeof ASSIGNMENT;
    onRemoved: () => void;
  }) => (
    <div role="dialog" aria-label="remove assignment" data-record-id={assignment.id}>
      <button type="button" onClick={onRemoved}>
        Complete remove
      </button>
    </div>
  ),
}));

import { TeacherClassAssignmentsSection } from "@/components/academics/teacher-class-assignments-section";

const ACTIVE_CLASS = {
  id: 18,
  section: {
    id: 12,
    name: "Rizal",
    academic_year: {
      id: 4,
      name: "2026-2027",
      starts_on: "2026-06-01",
      ends_on: "2027-03-31",
      is_active: true,
    },
    grade_level: {
      id: 7,
      name: "Grade 7",
      position: 7,
      is_active: true,
    },
  },
  subject: { id: 9, name: "Mathematics", is_active: true },
  is_active: true,
};

const ASSIGNMENT = {
  id: 27,
  teaching_class: ACTIVE_CLASS,
  teacher: {
    id: 31,
    username: "ada",
    first_name: "Ada",
    last_name: "Lovelace",
    is_active: true,
  },
  role: "PRIMARY" as const,
  start_date: "2026-06-01",
  end_date: null,
  effective_end_date: "2027-03-31",
  status: "CURRENT" as const,
};

const HISTORICAL_ASSIGNMENT = {
  ...ASSIGNMENT,
  id: 26,
  teaching_class: {
    ...ACTIVE_CLASS,
    id: 17,
    is_active: false,
  },
  teacher: {
    ...ASSIGNMENT.teacher,
    id: 30,
    username: "historical",
    first_name: "Historical",
    last_name: "Teacher",
    is_active: false,
  },
  role: "CO_TEACHER" as const,
  end_date: "2026-12-31",
  effective_end_date: "2026-12-31",
  status: "ENDED" as const,
};

beforeEach(() => {
  mockLoadAssignments.mockReset();
  mockLoadTeachingClasses.mockReset();
  mockLoadAssignments.mockResolvedValue({
    ok: true,
    status: 200,
    data: [ASSIGNMENT],
  });
  mockLoadTeachingClasses.mockResolvedValue({
    ok: true,
    status: 200,
    data: [ACTIVE_CLASS],
  });
});

function tableRecords(count: number) {
  return Array.from({ length: count }, (_, index) => {
    const number = String(index + 1).padStart(2, "0");
    return { ...ASSIGNMENT, id: index + 1, teacher: { ...ASSIGNMENT.teacher, id: 100 + index, first_name: `Record ${number}`, last_name: "", username: `teacher${number}` } };
  });
}

function displayedNames() {
  return within(screen.getByRole("table")).getAllByRole("rowheader")
    .map((cell) => cell.querySelector("p")?.textContent);
}

describe("TeacherClassAssignmentsSection compact table", () => {
  it("renders semantic columns and a keyboard-focusable scroll region with sortable headers", async () => {
    mockLoadAssignments.mockResolvedValue({ ok: true, status: 200, data: tableRecords(2) });
    const user = userEvent.setup();
    render(<TeacherClassAssignmentsSection />);
    const table = await screen.findByRole("table");
    expect(within(table).getAllByRole("columnheader").map((header) => header.textContent?.replace(/[↑↓↕]/g, ""))).toEqual(["Teacher","Class / Subject","Section","School Year","Assignment details","Actions"]);
    within(table).getAllByRole("columnheader").forEach((header) => expect(header).toHaveAttribute("scope", "col"));
    within(table).getAllByRole("rowheader").forEach((header) => expect(header).toHaveAttribute("scope", "row"));
    expect(table.querySelector("caption")).toHaveTextContent("Ten records per page");
    const region = screen.getByRole("region", { name: "Teacher Assignments table" });
    expect(region).toHaveClass("max-w-full", "overflow-x-auto");
    expect(region).toHaveAttribute("tabindex", "0");
    expect(table).toHaveClass("table-fixed", "min-w-[72rem]");
    region.focus();
    await user.tab();
    const button = screen.getByRole("button", { name: "Sort by Teacher" });
    expect(button).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(button.closest("th")).toHaveAttribute("aria-sort", "descending");
    expect(screen.getByLabelText("Sort Teacher Assignments")).toHaveValue("teacher:desc");
    expect(mockLoadAssignments).toHaveBeenCalledTimes(1);
  });

  it("paginates all 23 loaded records and resets sorting without refetching or mutation", async () => {
    const data = tableRecords(23);
    data.forEach(Object.freeze);
    Object.freeze(data);
    mockLoadAssignments.mockResolvedValue({ ok: true, status: 200, data });
    const user = userEvent.setup();
    render(<TeacherClassAssignmentsSection />);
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
    await user.selectOptions(screen.getByLabelText("Sort Teacher Assignments"), "teacher:desc");
    expect(screen.getByText(/Page 1 of 3/)).toBeInTheDocument();
    expect(displayedNames()[0]).toBe("Record 23");
    expect(mockLoadAssignments).toHaveBeenCalledTimes(1);
    expect(data.map((record) => record.id)).toEqual(Array.from({ length: 23 }, (_, i) => i + 1));
  });

  it.each([0, 1, 10, 11])("handles pagination boundaries for %i records", async (count) => {
    mockLoadAssignments.mockResolvedValue({ ok: true, status: 200, data: tableRecords(count) });
    render(<TeacherClassAssignmentsSection />);
    const page = await screen.findByText(new RegExp("Page 1 of " + Math.max(1, Math.ceil(count / 10))));
    expect(page).toHaveTextContent(`${count ? 1 : 0}–${Math.min(10, count)} of ${count}`);
    expect(screen.queryAllByRole("rowheader")).toHaveLength(Math.min(count, 10));
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next" }).hasAttribute("disabled")).toBe(count <= 10);
  });

  it.each([
    ["teacher:asc", ["Alpha","Beta","Gamma"]],
    ["teacher:desc", ["Gamma","Beta","Alpha"]],
    ["subject:asc", ["Gamma","Alpha","Beta"]],
    ["subject:desc", ["Beta","Alpha","Gamma"]],
    ["section:asc", ["Alpha","Gamma","Beta"]],
    ["section:desc", ["Beta","Gamma","Alpha"]],
    ["year:asc", ["Beta","Gamma","Alpha"]],
    ["year:desc", ["Alpha","Gamma","Beta"]],
    ["start:asc", ["Alpha","Gamma","Beta"]],
    ["start:desc", ["Beta","Gamma","Alpha"]],
  ] as const)("sorts %s over the full loaded data without mutating it", async (sort, expected) => {
    const data = [
      { ...ASSIGNMENT, id: 10, teacher: { ...ASSIGNMENT.teacher, first_name: "Beta", last_name: "" }, teaching_class: { ...ACTIVE_CLASS, subject: { ...ACTIVE_CLASS.subject, name: "Zulu" }, section: { ...ACTIVE_CLASS.section, name: "C", academic_year: { ...ACTIVE_CLASS.section.academic_year, name: "2020-2021" } } }, start_date: "2026-06-03" },
      { ...ASSIGNMENT, id: 2, teacher: { ...ASSIGNMENT.teacher, first_name: "Alpha", last_name: "" }, teaching_class: { ...ACTIVE_CLASS, subject: { ...ACTIVE_CLASS.subject, name: "Beta" }, section: { ...ACTIVE_CLASS.section, name: "A", academic_year: { ...ACTIVE_CLASS.section.academic_year, name: "2022-2023" } } }, start_date: "2026-06-01" },
      { ...ASSIGNMENT, id: 3, teacher: { ...ASSIGNMENT.teacher, first_name: "Gamma", last_name: "" }, teaching_class: { ...ACTIVE_CLASS, subject: { ...ACTIVE_CLASS.subject, name: "Alpha" }, section: { ...ACTIVE_CLASS.section, name: "B", academic_year: { ...ACTIVE_CLASS.section.academic_year, name: "2021-2022" } } }, start_date: "2026-06-02" },
    ];
    const original = JSON.stringify(data);
    data.forEach(Object.freeze);
    Object.freeze(data);
    mockLoadAssignments.mockResolvedValue({ ok: true, status: 200, data });
    const user = userEvent.setup();
    render(<TeacherClassAssignmentsSection />);
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Sort Teacher Assignments"), sort);
    expect(displayedNames()).toEqual(expected);
    expect(JSON.stringify(data)).toBe(original);
    expect(mockLoadAssignments).toHaveBeenCalledTimes(1);
  });

  it.each(["start:asc", "start:desc"])("uses ascending numeric ID ties for %s", async (sort) => {
    mockLoadAssignments.mockResolvedValue({ ok: true, status: 200, data: [
      { ...ASSIGNMENT, id: 10, teacher: { ...ASSIGNMENT.teacher, first_name: "First input", last_name: "" }, teaching_class: { ...ACTIVE_CLASS, subject: { ...ACTIVE_CLASS.subject, name: "Math" }, section: { ...ACTIVE_CLASS.section, name: "Same", academic_year: { ...ACTIVE_CLASS.section.academic_year, name: "2026" } } }, start_date: "2026-06-01" },
      { ...ASSIGNMENT, id: 2, teacher: { ...ASSIGNMENT.teacher, first_name: "Second input", last_name: "" }, teaching_class: { ...ACTIVE_CLASS, subject: { ...ACTIVE_CLASS.subject, name: "Math" }, section: { ...ACTIVE_CLASS.section, name: "Same", academic_year: { ...ACTIVE_CLASS.section.academic_year, name: "2026" } } }, start_date: "2026-06-01" },
    ] });
    const user = userEvent.setup();
    render(<TeacherClassAssignmentsSection />);
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Sort Teacher Assignments"), sort);
    expect(displayedNames()).toEqual(["Second input", "First input"]);
  });

  it("wraps long names without hiding actions", async () => {
    const name = "LongUnbrokenAcademicName".repeat(12);
    const record = { ...ASSIGNMENT, teacher: { ...ASSIGNMENT.teacher, first_name: name, last_name: "" } };
    mockLoadAssignments.mockResolvedValue({ ok: true, status: 200, data: [record] });
    render(<TeacherClassAssignmentsSection />);
    const header = (await screen.findByText(name)).closest("th")!;
    expect(header).toHaveClass("[overflow-wrap:anywhere]");
    expect(header).not.toHaveClass("truncate");
    expect(within(header.closest("tr")!).getByRole("button", { name: /edit/i })).toBeInTheDocument();
  });

  it.each([401, 403])("retains safe HTTP %i error handling", async (status) => {
    mockLoadAssignments.mockResolvedValue({ ok: false, status });
    render(<TeacherClassAssignmentsSection />);
    expect(await screen.findByText(status === 401 ? "Your session has expired. Sign in again." : "School setup is available only to administrators.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("aborts its list request on unmount", () => {
    mockLoadAssignments.mockReturnValue(new Promise(() => {}));
    const view = render(<TeacherClassAssignmentsSection />);
    const signal = mockLoadAssignments.mock.calls[0][1] as AbortSignal;
    view.unmount();
    expect(signal.aborted).toBe(true);
  });
});

describe("TeacherClassAssignmentsSection", () => {

  it.each([false, true])("retains the page during a mutation refresh and clamps reduced data: %s", async (shrink) => {
    const data = tableRecords(23);
    let resolveRefresh!: (value: unknown) => void;
    mockLoadAssignments.mockResolvedValueOnce({ ok: true, status: 200, data })
      .mockImplementationOnce(() => new Promise((resolve) => { resolveRefresh = resolve; }));
    const user = userEvent.setup();
    render(<TeacherClassAssignmentsSection />);
    await screen.findByRole("table");
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Remove assignment for Record 21" }));
    const dialog = screen.getByRole("dialog", { name: "remove assignment" });
    expect(dialog).toHaveAttribute("data-record-id", "21");
    await user.click(within(dialog).getByRole("button", { name: "Complete remove" }));
    await waitFor(() => expect(mockLoadAssignments).toHaveBeenCalledTimes(2));
    expect(screen.getByText("Loading Teacher Assignments.")).toBeInTheDocument();
    const refreshed = data.filter((record) => record.id !== 21);
    await act(async () => resolveRefresh({ ok: true, status: 200, data: shrink ? refreshed.slice(0, 10) : refreshed }));
    expect(screen.getByText(shrink ? /Page 1 of 1/ : /Page 3 of 3/)).toBeInTheDocument();
    expect(screen.getAllByRole("rowheader")).toHaveLength(shrink ? 10 : 2);
  });

  it("resets pages for server filters while sorting only the returned matching subset", async () => {
    const data = tableRecords(23).map((record, index) => ({
      ...record, teaching_class: { ...record.teaching_class, id: index < 15 ? 18 : 17 },
    }));
    mockLoadAssignments.mockImplementation(async (filters) => ({ ok: true, status: 200,
      data: data.filter((record) => !filters.teachingClassId || record.teaching_class.id === filters.teachingClassId),
    }));
    const user = userEvent.setup();
    render(<TeacherClassAssignmentsSection />);
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Sort Teacher Assignments"), "teacher:desc");
    await user.click(screen.getByRole("button", { name: "Next" }));
    const filter = screen.getByLabelText("Class");
    await waitFor(() => expect(filter).toBeEnabled());
    await user.selectOptions(filter, "18");
    await screen.findByText(/1–10 of 15 matching records returned by the server/);
    expect(displayedNames()[0]).toBe("Record 15");
    expect(screen.getByText(/Page 1 of 2/)).toBeInTheDocument();
    expect(mockLoadAssignments).toHaveBeenLastCalledWith({ teachingClassId: 18 }, expect.any(AbortSignal));
    expect(mockLoadAssignments).toHaveBeenCalledTimes(2);
    await user.selectOptions(filter, "");
    await screen.findByText(/1–10 of 23 matching records returned by the server/);
    expect(displayedNames()[0]).toBe("Record 23");
    expect(mockLoadAssignments).toHaveBeenCalledTimes(3);
  });

  it("ignores a stale earlier response after the server filter changes", async () => {
    let resolveOld!: (value: unknown) => void;
    mockLoadAssignments.mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }))
      .mockResolvedValue({ ok: true, status: 200, data: tableRecords(1) });
    const user = userEvent.setup();
    render(<TeacherClassAssignmentsSection />);
    const oldSignal = mockLoadAssignments.mock.calls[0][1] as AbortSignal;
    const filter = await screen.findByLabelText("Class");
    await waitFor(() => expect(filter).toBeEnabled());
    await user.selectOptions(filter, "18");
    await screen.findByRole("table");
    expect(oldSignal.aborted).toBe(true);
    await act(async () => resolveOld({ ok: true, status: 200, data: tableRecords(23) }));
    expect(displayedNames()).toEqual(["Record 01"]);
    expect(screen.getByText(/1–1 of 1 matching records returned by the server/)).toBeInTheDocument();
  });
  it("shows loading, error with retry, and empty states", async () => {
    mockLoadAssignments.mockReturnValueOnce(new Promise(() => {}));
    const loadingRender = render(<TeacherClassAssignmentsSection />);
    expect(screen.getByText("Loading Teacher Assignments.")).toBeInTheDocument();
    loadingRender.unmount();

    mockLoadAssignments
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, status: 200, data: [] });
    const user = userEvent.setup();
    render(<TeacherClassAssignmentsSection />);
    expect(await screen.findByText(/temporarily unavailable/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByText("No Teacher Assignments found.")).toBeInTheDocument();
  });

  it("renders teacher, role, status, Class, dates, and historical end meaning", async () => {
    render(<TeacherClassAssignmentsSection />);

    const teacher = await screen.findByText("Ada Lovelace");
    const row = teacher.closest("tr")!;
    expect(within(row).getByRole("rowheader")).toBeInTheDocument();
    expect(within(row).getByText("@ada")).toBeInTheDocument();
    expect(within(row).getByText("Primary Teacher")).toBeInTheDocument();
    expect(within(row).getByText("Current")).toBeInTheDocument();
    expect(within(row).getByText("Mathematics")).toBeInTheDocument();
    expect(within(row).getByText("Rizal")).toBeInTheDocument();
    expect(within(row).getByText("Grade 7")).toBeInTheDocument();
    expect(within(row).getByText("2026-2027")).toBeInTheDocument();
    expect(within(row).getByText("Jun 1, 2026")).toBeInTheDocument();
    expect(within(row).getByText(/Through School Year end.*Mar 31, 2027/i)).toBeInTheDocument();
    expect(
      within(row).getByRole("group", { name: "Actions for Ada Lovelace" }),
    ).toBeInTheDocument();
  });

  it("labels inactive teachers and historical Classes without hiding history", async () => {
    mockLoadAssignments.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: [HISTORICAL_ASSIGNMENT],
    });
    render(<TeacherClassAssignmentsSection />);

    const teacher = await screen.findByText("Historical Teacher");
    const row = teacher.closest("tr")!;
    expect(within(row).getByText("Inactive Teacher")).toBeInTheDocument();
    expect(within(row).getByText("Historical Class")).toBeInTheDocument();
    expect(within(row).getByText("Co-teacher")).toBeInTheDocument();
    expect(within(row).getByText("Ended")).toBeInTheDocument();
    expect(within(row).getByText("Dec 31, 2026")).toBeInTheDocument();
  });

  it("filters assignments by the selected Class", async () => {
    const user = userEvent.setup();
    render(<TeacherClassAssignmentsSection />);
    const filter = await screen.findByLabelText("Class");

    await user.selectOptions(filter, "18");

    await waitFor(() =>
      expect(mockLoadAssignments).toHaveBeenLastCalledWith(
        { teachingClassId: 18 },
        expect.any(AbortSignal),
      ),
    );
  });

  it("keeps assignment loading usable when Class filter lookup fails", async () => {
    mockLoadTeachingClasses.mockResolvedValueOnce({ ok: false, status: 503 });
    const user = userEvent.setup();
    render(<TeacherClassAssignmentsSection />);

    expect(await screen.findByText("Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByText(/Class choices are temporarily unavailable/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /try again/i }));
    await waitFor(() => expect(mockLoadTeachingClasses).toHaveBeenCalledTimes(2));
  });

  it("reloads the authoritative list and announces a successful create", async () => {
    const user = userEvent.setup();
    render(<TeacherClassAssignmentsSection />);
    await screen.findByText("Ada Lovelace");

    await user.click(screen.getByRole("button", { name: /add assignment/i }));
    await user.click(screen.getByRole("button", { name: "Complete create" }));

    await waitFor(() => expect(mockLoadAssignments).toHaveBeenCalledTimes(2));
    expect(
      screen.getByText("Teacher Assignment for @ada created."),
    ).toBeInTheDocument();
  });

  it("reloads the authoritative list and announces a successful update", async () => {
    const user = userEvent.setup();
    render(<TeacherClassAssignmentsSection />);
    await screen.findByText("Ada Lovelace");

    await user.click(
      screen.getByRole("button", { name: /edit assignment for Ada Lovelace/i }),
    );
    await user.click(screen.getByRole("button", { name: "Complete edit" }));

    await waitFor(() => expect(mockLoadAssignments).toHaveBeenCalledTimes(2));
    expect(
      screen.getByText("Teacher Assignment for @ada updated."),
    ).toBeInTheDocument();
  });

  it("reloads the authoritative list and announces a successful removal", async () => {
    const user = userEvent.setup();
    render(<TeacherClassAssignmentsSection />);
    await screen.findByText("Ada Lovelace");

    await user.click(
      screen.getByRole("button", { name: /remove assignment for Ada Lovelace/i }),
    );
    await user.click(screen.getByRole("button", { name: "Complete remove" }));

    await waitFor(() => expect(mockLoadAssignments).toHaveBeenCalledTimes(2));
    expect(
      screen.getByText("Teacher Assignment for @ada removed."),
    ).toBeInTheDocument();
  });
});
