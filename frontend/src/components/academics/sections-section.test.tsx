import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mockLoadSections = vi.fn();

vi.mock("@/lib/academics/client", () => ({
  loadSections: (...args: unknown[]) => mockLoadSections(...args),
}));

vi.mock("@/components/academics/section-form-dialog", () => ({
  SectionFormDialog: ({
    mode,
    section,
    onSaved,
  }: {
    mode: "create" | "edit";
    section?: typeof SECTION;
    onSaved: (record: typeof SECTION, mode: "create" | "edit") => void;
  }) => (
    <div role="dialog" aria-label={`${mode} Section`} data-record-id={section?.id}>
      <button type="button" onClick={() => onSaved(section ?? SECTION, mode)}>
        Complete {mode}
      </button>
    </div>
  ),
}));

import { SectionsSection } from "@/components/academics/sections-section";

const SECTION = {
  id: 12,
  name: "Rizal",
  academic_year: {
    id: 4,
    name: "2025-2026",
    starts_on: "2025-06-01",
    ends_on: "2026-03-31",
    is_active: false,
  },
  grade_level: {
    id: 7,
    name: "Grade 7",
    position: 7,
    is_active: false,
  },
};

beforeEach(() => {
  mockLoadSections.mockReset();
});

function tableRecords(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    ...SECTION, id: index + 1, name: `Section ${String(index + 1).padStart(2, "0")}`,
  }));
}

function displayedNames() {
  return within(screen.getByRole("table")).getAllByRole("rowheader").map((cell) => cell.textContent);
}

describe("SectionsSection table controls", () => {
  it("has semantic headers, row headers, a caption and keyboard-operable sorting", async () => {
    mockLoadSections.mockResolvedValue({ ok: true, status: 200, data: tableRecords(2) });
    const user = userEvent.setup();
    render(<SectionsSection />);
    const table = await screen.findByRole("table");
    expect(within(table).getAllByRole("columnheader").map((cell) => cell.textContent?.replace(/[↑↓↕]/g, ""))).toEqual(["Section","Grade Level","School Year","Actions"]);
    within(table).getAllByRole("columnheader").forEach((cell) => expect(cell).toHaveAttribute("scope", "col"));
    within(table).getAllByRole("rowheader").forEach((cell) => expect(cell).toHaveAttribute("scope", "row"));
    expect(table.querySelector("caption")).toHaveTextContent("Ten records per page");
    const region = screen.getByRole("region", { name: "Sections table" });
    expect(region).toHaveClass("overflow-x-auto", "max-w-full");
    expect(region).toHaveAttribute("tabindex", "0");
    expect(table).toHaveClass("min-w-[48rem]", "table-fixed");
    const sortControl = screen.getByLabelText("Sort Sections");
    expect(sortControl.parentElement?.parentElement).toHaveClass("sm:max-w-xs");
    expect(sortControl).not.toHaveClass("sm:max-w-xs");
    region.focus();
    await user.tab();
    const sortButton = screen.getByRole("button", { name: "Sort by Section" });
    expect(sortButton).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.getByLabelText("Sort Sections")).toHaveValue("name:desc");
    expect(sortButton.closest("th")).toHaveAttribute("aria-sort", "descending");
  });

  it("paginates the complete 23-record list and resets on sorting without extra requests", async () => {
    const data = tableRecords(23);
    data.forEach(Object.freeze);
    Object.freeze(data);
    const expected = [...data];
    mockLoadSections.mockResolvedValue({ ok: true, status: 200, data });
    const user = userEvent.setup();
    render(<SectionsSection />);
    await screen.findByRole("table");
    expect(displayedNames()).toEqual(expected.slice(0, 10).map((record) => record.name));
    expect(screen.getByText(/1–10 of 23/)).toHaveTextContent("Page 1 of 3");
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(displayedNames()).toEqual(expected.slice(10, 20).map((record) => record.name));
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(displayedNames()).toEqual(expected.slice(20).map((record) => record.name));
    expect(screen.getByText(/21–23 of 23/)).toHaveTextContent("Page 3 of 3");
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(screen.getByText(/Page 2 of 3/)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Sort Sections"), "name:desc");
    expect(screen.getByText(/Page 1 of 3/)).toBeInTheDocument();
    expect(displayedNames()[0]).toBe("Section 23");
    expect(mockLoadSections).toHaveBeenCalledTimes(1);
    expect(data.map((record) => record.id)).toEqual(Array.from({ length: 23 }, (_, index) => index + 1));
  });

  it.each([0, 1, 10, 11])("handles page boundaries for %i records", async (count) => {
    mockLoadSections.mockResolvedValue({ ok: true, status: 200, data: tableRecords(count) });
    render(<SectionsSection />);
    expect(await screen.findByText(new RegExp("Page 1 of " + Math.max(1, Math.ceil(count / 10))))).toHaveTextContent(
      `${count === 0 ? 0 : 1}–${Math.min(10, count)} of ${count}`,
    );
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    if (count <= 10) expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    else expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();
    expect(screen.queryAllByRole("rowheader")).toHaveLength(Math.min(count, 10));
    if (count === 0) expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it.each([
    ["name:asc", ["Alpha","Beta","Gamma"]],
    ["name:desc", ["Gamma","Beta","Alpha"]],
    ["grade:asc", ["Gamma","Alpha","Beta"]],
    ["grade:desc", ["Beta","Alpha","Gamma"]],
    ["year:asc", ["Beta","Gamma","Alpha"]],
    ["year:desc", ["Alpha","Gamma","Beta"]],
  ] as const)("sorts %s accurately without mutating the API array", async (sort, expected) => {
    const data = [
      { ...SECTION, id: 10, name: "Beta", grade_level: { ...SECTION.grade_level, name: "Grade 10", position: 10 }, academic_year: { ...SECTION.academic_year, name: "2020-2021" } },
      { ...SECTION, id: 2, name: "Alpha", grade_level: { ...SECTION.grade_level, name: "Grade 2", position: 2 }, academic_year: { ...SECTION.academic_year, name: "2022-2023" } },
      { ...SECTION, id: 3, name: "Gamma", grade_level: { ...SECTION.grade_level, name: "Grade 1", position: 1 }, academic_year: { ...SECTION.academic_year, name: "2021-2022" } },
    ];
    const original = JSON.stringify(data);
    data.forEach(Object.freeze);
    Object.freeze(data);
    mockLoadSections.mockResolvedValue({ ok: true, status: 200, data });
    const user = userEvent.setup();
    render(<SectionsSection />);
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Sort Sections"), sort);
    expect(displayedNames()).toEqual(expected);
    expect(JSON.stringify(data)).toBe(original);
    expect(mockLoadSections).toHaveBeenCalledTimes(1);
  });

  it.each(["grade:asc", "grade:desc"])("breaks equal values by ascending numeric ID for %s", async (sort) => {
    mockLoadSections.mockResolvedValue({ ok: true, status: 200, data: [
      { ...SECTION, id: 10, name: "First input" },
      { ...SECTION, id: 2, name: "Second input" },
    ] });
    const user = userEvent.setup();
    render(<SectionsSection />);
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Sort Sections"), sort);
    expect(displayedNames()).toEqual(["Second input", "First input"]);
  });

  it("keeps long record names and accessible actions available", async () => {
    const name = "LongUnbrokenSchoolRecord".repeat(12);
    mockLoadSections.mockResolvedValue({ ok: true, status: 200, data: [{ ...SECTION, name }] });
    render(<SectionsSection />);
    const header = await screen.findByRole("rowheader", { name });
    expect(header).toHaveClass("[overflow-wrap:anywhere]");
    expect(header).not.toHaveClass("truncate");
    expect(screen.getByRole("button", { name: `Edit ${name}` })).toBeInTheDocument();
  });

  it.each([401, 403])("retains safe error handling for HTTP %i", async (status) => {
    mockLoadSections.mockResolvedValue({ ok: false, status });
    render(<SectionsSection />);
    expect(await screen.findByText(status === 401 ? "Your session has expired. Sign in again." : "School setup is available only to administrators.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("aborts the list request on unmount", () => {
    mockLoadSections.mockReturnValue(new Promise(() => {}));
    const view = render(<SectionsSection />);
    const signal = mockLoadSections.mock.calls[0][0] as AbortSignal;
    expect(signal.aborted).toBe(false);
    view.unmount();
    expect(signal.aborted).toBe(true);
  });
});

describe("SectionsSection", () => {
  it.each([false, true])("keeps the selected Section and page through refresh, clamping smaller results: %s", async (shrink) => {
    const data = tableRecords(23);
    let resolveRefresh!: (value: unknown) => void;
    mockLoadSections.mockResolvedValueOnce({ ok: true, status: 200, data })
      .mockImplementationOnce(() => new Promise((resolve) => { resolveRefresh = resolve; }));
    const user = userEvent.setup();
    render(<SectionsSection />);
    await screen.findByRole("table");
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Edit Section 21" }));
    expect(screen.getByRole("dialog", { name: "edit Section" })).toHaveAttribute("data-record-id", "21");
    await user.click(screen.getByRole("button", { name: "Complete edit" }));
    await waitFor(() => expect(mockLoadSections).toHaveBeenCalledTimes(2));
    expect(screen.getByText("Loading Sections.")).toBeInTheDocument();
    await act(async () => resolveRefresh({ ok: true, status: 200, data: shrink ? data.slice(0, 10) : data }));
    expect(screen.getByText(shrink ? /Page 1 of 1/ : /Page 3 of 3/)).toBeInTheDocument();
    expect(screen.getAllByRole("rowheader")).toHaveLength(shrink ? 10 : 3);
    expect(screen.getByText('Section "Section 21" updated.')).toBeInTheDocument();
  });

  it("shows loading, empty, and populated information states", async () => {
    mockLoadSections.mockReturnValueOnce(new Promise(() => {}));
    const { unmount } = render(<SectionsSection />);
    expect(screen.getByText("Loading Sections.")).toBeInTheDocument();
    unmount();

    mockLoadSections.mockResolvedValueOnce({ ok: true, status: 200, data: [] });
    const emptyRender = render(<SectionsSection />);
    expect(await screen.findByText("No Sections yet.")).toBeInTheDocument();
    emptyRender.unmount();

    mockLoadSections.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: [SECTION],
    });
    render(<SectionsSection />);
    const row = (await screen.findByText("Rizal")).closest("tr")!;
    expect(within(row).getByRole("rowheader")).toBeInTheDocument();
    expect(within(row).getByText("Grade 7")).toBeInTheDocument();
    expect(within(row).getByText("2025-2026")).toBeInTheDocument();
    expect(within(row).getByText("Inactive Grade Level")).toBeInTheDocument();
    expect(within(row).getByText("Historical School Year")).toBeInTheDocument();
    expect(
      within(row).getByRole("group", { name: "Actions for Rizal" }),
    ).toBeInTheDocument();
    expect(within(row).queryByRole("button", { name: /delete/i })).not.toBeInTheDocument();
  });

  it("shows an error and retries the Sections request", async () => {
    mockLoadSections
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, status: 200, data: [SECTION] });
    const user = userEvent.setup();
    render(<SectionsSection />);

    expect(
      await screen.findByText("SkillTrack is temporarily unavailable. Please try again."),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /try again/i }));

    expect(await screen.findByText("Rizal")).toBeInTheDocument();
    expect(mockLoadSections).toHaveBeenCalledTimes(2);
  });

  it("opens create and edit dialogs", async () => {
    mockLoadSections.mockResolvedValue({
      ok: true,
      status: 200,
      data: [SECTION],
    });
    const user = userEvent.setup();
    render(<SectionsSection />);

    await user.click(await screen.findByRole("button", { name: /add section/i }));
    expect(screen.getByRole("dialog", { name: "create Section" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /edit rizal/i }));
    expect(screen.getByRole("dialog", { name: "edit Section" })).toBeInTheDocument();
  });

  it.each(["create", "edit"] as const)(
    "reloads and shows success after %s",
    async (mode) => {
      mockLoadSections.mockResolvedValue({
        ok: true,
        status: 200,
        data: [SECTION],
      });
      const user = userEvent.setup();
      render(<SectionsSection />);

      if (mode === "create") {
        await user.click(
          await screen.findByRole("button", { name: /add section/i }),
        );
      } else {
        await user.click(
          await screen.findByRole("button", { name: /edit rizal/i }),
        );
      }
      await user.click(
        screen.getByRole("button", { name: `Complete ${mode}` }),
      );

      await waitFor(() => expect(mockLoadSections).toHaveBeenCalledTimes(2));
      const successVerb = mode === "create" ? "created" : "updated";
      expect(
        screen.getByText(`Section "Rizal" ${successVerb}.`),
      ).toBeInTheDocument();
    },
  );
});
