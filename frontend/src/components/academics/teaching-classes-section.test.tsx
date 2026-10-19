import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mockLoadTeachingClasses = vi.fn();

vi.mock("@/lib/academics/client", () => ({
  loadTeachingClasses: (...args: unknown[]) =>
    mockLoadTeachingClasses(...args),
}));

vi.mock("@/components/academics/teaching-class-form-dialog", () => ({
  TeachingClassFormDialog: ({
    mode,
    teachingClass,
    onSaved,
  }: {
    mode: "create" | "edit";
    teachingClass?: typeof ACTIVE_CLASS;
    onSaved: (record: typeof ACTIVE_CLASS, mode: "create" | "edit") => void;
  }) => (
    <div role="dialog" aria-label={`${mode} Class`} data-record-id={teachingClass?.id}>
      <p>{teachingClass?.section.name}</p>
      <button type="button" onClick={() => onSaved(teachingClass ?? ACTIVE_CLASS, mode)}>
        Complete {mode}
      </button>
    </div>
  ),
}));

import { TeachingClassesSection } from "@/components/academics/teaching-classes-section";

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

const HISTORICAL_CLASS = {
  ...ACTIVE_CLASS,
  id: 19,
  section: {
    ...ACTIVE_CLASS.section,
    id: 13,
    name: "Mabini",
    academic_year: {
      ...ACTIVE_CLASS.section.academic_year,
      id: 3,
      name: "2025-2026",
      is_active: false,
    },
    grade_level: {
      ...ACTIVE_CLASS.section.grade_level,
      id: 8,
      name: "Grade 8",
      position: 8,
      is_active: false,
    },
  },
  subject: { id: 10, name: "Science", is_active: false },
  is_active: false,
};

beforeEach(() => {
  mockLoadTeachingClasses.mockReset();
});

function tableRecords(count: number) {
  return Array.from({ length: count }, (_, index) => {
    const number = String(index + 1).padStart(2, "0");
    return { ...ACTIVE_CLASS, id: index + 1, subject: { ...ACTIVE_CLASS.subject, id: 100 + index, name: `Record ${number}` } };
  });
}

function displayedNames() {
  return within(screen.getByRole("table")).getAllByRole("rowheader")
    .map((cell) => cell.querySelector("p")?.textContent);
}

describe("TeachingClassesSection compact table", () => {
  it("renders semantic columns and a keyboard-focusable scroll region with sortable headers", async () => {
    mockLoadTeachingClasses.mockResolvedValue({ ok: true, status: 200, data: tableRecords(2) });
    const user = userEvent.setup();
    render(<TeachingClassesSection />);
    const table = await screen.findByRole("table");
    expect(within(table).getAllByRole("columnheader").map((header) => header.textContent?.replace(/[↑↓↕]/g, ""))).toEqual(["Subject / Class","Section","Grade Level","School Year","Actions"]);
    within(table).getAllByRole("columnheader").forEach((header) => expect(header).toHaveAttribute("scope", "col"));
    within(table).getAllByRole("rowheader").forEach((header) => expect(header).toHaveAttribute("scope", "row"));
    expect(table.querySelector("caption")).toHaveTextContent("Ten records per page");
    const region = screen.getByRole("region", { name: "Classes table" });
    expect(region).toHaveClass("max-w-full", "overflow-x-auto");
    expect(region).toHaveAttribute("tabindex", "0");
    expect(table).toHaveClass("table-fixed", "min-w-[56rem]");
    region.focus();
    await user.tab();
    const button = screen.getByRole("button", { name: "Sort by Subject / Class" });
    expect(button).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(button.closest("th")).toHaveAttribute("aria-sort", "descending");
    expect(screen.getByLabelText("Sort Classes")).toHaveValue("subject:desc");
    expect(mockLoadTeachingClasses).toHaveBeenCalledTimes(1);
  });

  it("paginates all 23 loaded records and resets sorting without refetching or mutation", async () => {
    const data = tableRecords(23);
    data.forEach(Object.freeze);
    Object.freeze(data);
    mockLoadTeachingClasses.mockResolvedValue({ ok: true, status: 200, data });
    const user = userEvent.setup();
    render(<TeachingClassesSection />);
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
    await user.selectOptions(screen.getByLabelText("Sort Classes"), "subject:desc");
    expect(screen.getByText(/Page 1 of 3/)).toBeInTheDocument();
    expect(displayedNames()[0]).toBe("Record 23");
    expect(mockLoadTeachingClasses).toHaveBeenCalledTimes(1);
    expect(data.map((record) => record.id)).toEqual(Array.from({ length: 23 }, (_, i) => i + 1));
  });

  it.each([0, 1, 10, 11])("handles pagination boundaries for %i records", async (count) => {
    mockLoadTeachingClasses.mockResolvedValue({ ok: true, status: 200, data: tableRecords(count) });
    render(<TeachingClassesSection />);
    const page = await screen.findByText(new RegExp("Page 1 of " + Math.max(1, Math.ceil(count / 10))));
    expect(page).toHaveTextContent(`${count ? 1 : 0}–${Math.min(10, count)} of ${count}`);
    expect(screen.queryAllByRole("rowheader")).toHaveLength(Math.min(count, 10));
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next" }).hasAttribute("disabled")).toBe(count <= 10);
  });

  it.each([
    ["subject:asc", ["Alpha","Beta","Gamma"]],
    ["subject:desc", ["Gamma","Beta","Alpha"]],
    ["section:asc", ["Alpha","Gamma","Beta"]],
    ["section:desc", ["Beta","Gamma","Alpha"]],
    ["grade:asc", ["Gamma","Alpha","Beta"]],
    ["grade:desc", ["Beta","Alpha","Gamma"]],
    ["year:asc", ["Beta","Gamma","Alpha"]],
    ["year:desc", ["Alpha","Gamma","Beta"]],
  ] as const)("sorts %s over the full loaded data without mutating it", async (sort, expected) => {
    const data = [
      { ...ACTIVE_CLASS, id: 10, subject: { ...ACTIVE_CLASS.subject, name: "Beta" }, section: { ...ACTIVE_CLASS.section, name: "C", grade_level: { ...ACTIVE_CLASS.section.grade_level, position: 10 }, academic_year: { ...ACTIVE_CLASS.section.academic_year, name: "2020-2021" } } },
      { ...ACTIVE_CLASS, id: 2, subject: { ...ACTIVE_CLASS.subject, name: "Alpha" }, section: { ...ACTIVE_CLASS.section, name: "A", grade_level: { ...ACTIVE_CLASS.section.grade_level, position: 2 }, academic_year: { ...ACTIVE_CLASS.section.academic_year, name: "2022-2023" } } },
      { ...ACTIVE_CLASS, id: 3, subject: { ...ACTIVE_CLASS.subject, name: "Gamma" }, section: { ...ACTIVE_CLASS.section, name: "B", grade_level: { ...ACTIVE_CLASS.section.grade_level, position: 1 }, academic_year: { ...ACTIVE_CLASS.section.academic_year, name: "2021-2022" } } },
    ];
    const original = JSON.stringify(data);
    data.forEach(Object.freeze);
    Object.freeze(data);
    mockLoadTeachingClasses.mockResolvedValue({ ok: true, status: 200, data });
    const user = userEvent.setup();
    render(<TeachingClassesSection />);
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Sort Classes"), sort);
    expect(displayedNames()).toEqual(expected);
    expect(JSON.stringify(data)).toBe(original);
    expect(mockLoadTeachingClasses).toHaveBeenCalledTimes(1);
  });

  it.each(["section:asc", "section:desc"])("uses ascending numeric ID ties for %s", async (sort) => {
    mockLoadTeachingClasses.mockResolvedValue({ ok: true, status: 200, data: [
      { ...ACTIVE_CLASS, id: 10, subject: { ...ACTIVE_CLASS.subject, name: "First input" }, section: { ...ACTIVE_CLASS.section, name: "Same", grade_level: { ...ACTIVE_CLASS.section.grade_level, position: 7 }, academic_year: { ...ACTIVE_CLASS.section.academic_year, name: "2026" } } },
      { ...ACTIVE_CLASS, id: 2, subject: { ...ACTIVE_CLASS.subject, name: "Second input" }, section: { ...ACTIVE_CLASS.section, name: "Same", grade_level: { ...ACTIVE_CLASS.section.grade_level, position: 7 }, academic_year: { ...ACTIVE_CLASS.section.academic_year, name: "2026" } } },
    ] });
    const user = userEvent.setup();
    render(<TeachingClassesSection />);
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Sort Classes"), sort);
    expect(displayedNames()).toEqual(["Second input", "First input"]);
  });

  it("wraps long names without hiding actions", async () => {
    const name = "LongUnbrokenAcademicName".repeat(12);
    const record = { ...ACTIVE_CLASS, subject: { ...ACTIVE_CLASS.subject, name } };
    mockLoadTeachingClasses.mockResolvedValue({ ok: true, status: 200, data: [record] });
    render(<TeachingClassesSection />);
    const header = (await screen.findByText(name)).closest("th")!;
    expect(header).toHaveClass("[overflow-wrap:anywhere]");
    expect(header).not.toHaveClass("truncate");
    expect(within(header.closest("tr")!).getByRole("button", { name: /edit/i })).toBeInTheDocument();
  });

  it.each([401, 403])("retains safe HTTP %i error handling", async (status) => {
    mockLoadTeachingClasses.mockResolvedValue({ ok: false, status });
    render(<TeachingClassesSection />);
    expect(await screen.findByText(status === 401 ? "Your session has expired. Sign in again." : "School setup is available only to administrators.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("aborts its list request on unmount", () => {
    mockLoadTeachingClasses.mockReturnValue(new Promise(() => {}));
    const view = render(<TeachingClassesSection />);
    const signal = mockLoadTeachingClasses.mock.calls[0][0] as AbortSignal;
    view.unmount();
    expect(signal.aborted).toBe(true);
  });
});

describe("TeachingClassesSection", () => {

  it.each([false, true])("retains the page during a mutation refresh and clamps reduced data: %s", async (shrink) => {
    const data = tableRecords(23);
    let resolveRefresh!: (value: unknown) => void;
    mockLoadTeachingClasses.mockResolvedValueOnce({ ok: true, status: 200, data })
      .mockImplementationOnce(() => new Promise((resolve) => { resolveRefresh = resolve; }));
    const user = userEvent.setup();
    render(<TeachingClassesSection />);
    await screen.findByRole("table");
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Edit Record 21 — Rizal" }));
    const dialog = screen.getByRole("dialog", { name: "edit Class" });
    expect(dialog).toHaveAttribute("data-record-id", "21");
    await user.click(within(dialog).getByRole("button", { name: "Complete edit" }));
    await waitFor(() => expect(mockLoadTeachingClasses).toHaveBeenCalledTimes(2));
    expect(screen.getByText("Loading Classes.")).toBeInTheDocument();
    const refreshed = data;
    await act(async () => resolveRefresh({ ok: true, status: 200, data: shrink ? refreshed.slice(0, 10) : refreshed }));
    expect(screen.getByText(shrink ? /Page 1 of 1/ : /Page 3 of 3/)).toBeInTheDocument();
    expect(screen.getAllByRole("rowheader")).toHaveLength(shrink ? 10 : 3);
  });
  it("shows loading, empty, and populated Class states", async () => {
    mockLoadTeachingClasses.mockReturnValueOnce(new Promise(() => {}));
    const loadingRender = render(<TeachingClassesSection />);
    expect(screen.getByText("Loading Classes.")).toBeInTheDocument();
    loadingRender.unmount();

    mockLoadTeachingClasses.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: [],
    });
    const emptyRender = render(<TeachingClassesSection />);
    expect(await screen.findByText("No Classes yet.")).toBeInTheDocument();
    emptyRender.unmount();

    mockLoadTeachingClasses.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: [ACTIVE_CLASS, HISTORICAL_CLASS],
    });
    render(<TeachingClassesSection />);

    const activeRow = (await screen.findByText("Mathematics")).closest("tr")!;
    expect(within(activeRow).getByRole("rowheader")).toBeInTheDocument();
    expect(within(activeRow).getByText("Rizal")).toBeInTheDocument();
    expect(within(activeRow).getByText("Grade 7")).toBeInTheDocument();
    expect(within(activeRow).getByText("2026-2027")).toBeInTheDocument();
    expect(within(activeRow).getByText("Active")).toBeInTheDocument();

    const historicalRow = screen.getByText("Science").closest("tr")!;
    expect(within(historicalRow).getByText("Inactive")).toBeInTheDocument();
    expect(within(historicalRow).getByText("Inactive Subject")).toBeInTheDocument();
    expect(within(historicalRow).getByText("Inactive Grade Level")).toBeInTheDocument();
    expect(within(historicalRow).getByText("Historical School Year")).toBeInTheDocument();
    expect(
      within(historicalRow).getByRole("group", {
        name: "Actions for Science in Mabini",
      }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /delete/i })).not.toBeInTheDocument();
  });

  it("shows a load error and retries", async () => {
    mockLoadTeachingClasses
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: [ACTIVE_CLASS],
      });
    const user = userEvent.setup();
    render(<TeachingClassesSection />);

    expect(
      await screen.findByText(
        "SkillTrack is temporarily unavailable. Please try again.",
      ),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /try again/i }));

    expect(await screen.findByText("Mathematics")).toBeInTheDocument();
    expect(mockLoadTeachingClasses).toHaveBeenCalledTimes(2);
  });

  it("opens create and the correct edit dialog", async () => {
    mockLoadTeachingClasses.mockResolvedValue({
      ok: true,
      status: 200,
      data: [ACTIVE_CLASS, HISTORICAL_CLASS],
    });
    const user = userEvent.setup();
    render(<TeachingClassesSection />);

    await user.click(await screen.findByRole("button", { name: /add class/i }));
    expect(screen.getByRole("dialog", { name: "create Class" })).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /edit science.*mabini/i }),
    );
    const editDialog = screen.getByRole("dialog", { name: "edit Class" });
    expect(within(editDialog).getByText("Mabini")).toBeInTheDocument();
  });

  it.each(["create", "edit"] as const)(
    "reloads and shows success after %s",
    async (mode) => {
      mockLoadTeachingClasses.mockResolvedValue({
        ok: true,
        status: 200,
        data: [ACTIVE_CLASS],
      });
      const user = userEvent.setup();
      render(<TeachingClassesSection />);

      if (mode === "create") {
        await user.click(
          await screen.findByRole("button", { name: /add class/i }),
        );
      } else {
        await user.click(
          await screen.findByRole("button", { name: /edit mathematics/i }),
        );
      }
      await user.click(
        screen.getByRole("button", { name: `Complete ${mode}` }),
      );

      await waitFor(() =>
        expect(mockLoadTeachingClasses).toHaveBeenCalledTimes(2),
      );
      const verb = mode === "create" ? "created" : "updated";
      expect(
        screen.getByText(`Class "Mathematics — Rizal" ${verb}.`),
      ).toBeInTheDocument();
    },
  );
});
