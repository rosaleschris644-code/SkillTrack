import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mockLoadAcademicYearList = vi.fn();
const mockCreateAcademicYear = vi.fn();
const mockUpdateAcademicYear = vi.fn();
const mockActivateAcademicYear = vi.fn();

vi.mock("@/lib/academics/client", () => ({
  loadAcademicYearList: (...args: unknown[]) => mockLoadAcademicYearList(...args),
  createAcademicYear: (...args: unknown[]) => mockCreateAcademicYear(...args),
  updateAcademicYear: (...args: unknown[]) => mockUpdateAcademicYear(...args),
  activateAcademicYear: (...args: unknown[]) => mockActivateAcademicYear(...args),
}));

import { SchoolYearsPage } from "@/components/academics/school-years-page";

const ACTIVE_YEAR = {
  id: 1,
  name: "2026-2027",
  starts_on: "2026-06-01",
  ends_on: "2027-03-31",
  is_active: true,
};

const INACTIVE_YEAR = {
  id: 2,
  name: "2027-2028",
  starts_on: "2027-06-01",
  ends_on: "2028-03-31",
  is_active: false,
};

beforeEach(() => {
  mockLoadAcademicYearList.mockReset();
  mockCreateAcademicYear.mockReset();
  mockUpdateAcademicYear.mockReset();
  mockActivateAcademicYear.mockReset();
});

function tableRecords(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    ...INACTIVE_YEAR, id: index + 1, name: `Year ${String(index + 1).padStart(2, "0")}`,
    starts_on: `${2000 + index}-06-01`, ends_on: `${2001 + index}-03-31`,
  }));
}

function displayedNames() {
  return within(screen.getByRole("table")).getAllByRole("rowheader").map((cell) => cell.textContent);
}

describe("SchoolYearsPage table controls", () => {
  it("has semantic headers, row headers, a caption and keyboard-operable sorting", async () => {
    mockLoadAcademicYearList.mockResolvedValue({ ok: true, status: 200, data: tableRecords(2) });
    const user = userEvent.setup();
    render(<SchoolYearsPage />);
    const table = await screen.findByRole("table");
    expect(within(table).getAllByRole("columnheader").map((cell) => cell.textContent?.replace(/[↑↓↕]/g, ""))).toEqual(["School Year","Start date","End date","Status","Actions"]);
    within(table).getAllByRole("columnheader").forEach((cell) => expect(cell).toHaveAttribute("scope", "col"));
    within(table).getAllByRole("rowheader").forEach((cell) => expect(cell).toHaveAttribute("scope", "row"));
    expect(table.querySelector("caption")).toHaveTextContent("Ten records per page");
    const region = screen.getByRole("region", { name: "School Years table" });
    expect(region).toHaveClass("adaptive-records", "max-w-full");
    expect(region).not.toHaveAttribute("tabindex");
    expect(table).toHaveClass("table-fixed");
    const sortControl = screen.getByLabelText("Sort School Years");
    expect(sortControl.parentElement?.parentElement).toHaveClass("sm:max-w-xs");
    expect(sortControl).not.toHaveClass("sm:max-w-xs");
    const sortButton = screen.getByRole("button", { name: "Sort by School Year" });
    sortButton.focus();
    expect(sortButton).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.getByLabelText("Sort School Years")).toHaveValue("name:asc");
    expect(sortButton.closest("th")).toHaveAttribute("aria-sort", "ascending");
  });

  it("paginates the complete 23-record list and resets on sorting without extra requests", async () => {
    const data = tableRecords(23);
    data.forEach(Object.freeze);
    Object.freeze(data);
    const expected = [...data].reverse();
    mockLoadAcademicYearList.mockResolvedValue({ ok: true, status: 200, data });
    const user = userEvent.setup();
    render(<SchoolYearsPage />);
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
    await user.selectOptions(screen.getByLabelText("Sort School Years"), "name:asc");
    expect(screen.getByText(/Page 1 of 3/)).toBeInTheDocument();
    expect(displayedNames()[0]).toBe("Year 01");
    expect(mockLoadAcademicYearList).toHaveBeenCalledTimes(1);
    expect(data.map((record) => record.id)).toEqual(Array.from({ length: 23 }, (_, index) => index + 1));
  });

  it.each([0, 1, 10, 11])("handles page boundaries for %i records", async (count) => {
    mockLoadAcademicYearList.mockResolvedValue({ ok: true, status: 200, data: tableRecords(count) });
    render(<SchoolYearsPage />);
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
    ["starts_on:asc", ["Beta","Gamma","Alpha"]],
    ["starts_on:desc", ["Alpha","Gamma","Beta"]],
    ["ends_on:asc", ["Beta","Alpha","Gamma"]],
    ["ends_on:desc", ["Gamma","Alpha","Beta"]],
    ["status:asc", ["Alpha","Gamma","Beta"]],
    ["status:desc", ["Gamma","Beta","Alpha"]],
  ] as const)("sorts %s accurately without mutating the API array", async (sort, expected) => {
    const data = [
      { ...INACTIVE_YEAR, id: 10, name: "Beta", starts_on: "2020-06-01", ends_on: "2022-03-31" },
      { ...ACTIVE_YEAR, id: 2, name: "Alpha", starts_on: "2022-06-01", ends_on: "2023-03-31" },
      { ...INACTIVE_YEAR, id: 3, name: "Gamma", starts_on: "2021-06-01", ends_on: "2024-03-31" },
    ];
    const original = JSON.stringify(data);
    data.forEach(Object.freeze);
    Object.freeze(data);
    mockLoadAcademicYearList.mockResolvedValue({ ok: true, status: 200, data });
    const user = userEvent.setup();
    render(<SchoolYearsPage />);
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Sort School Years"), sort);
    expect(displayedNames()).toEqual(expected);
    expect(JSON.stringify(data)).toBe(original);
    expect(mockLoadAcademicYearList).toHaveBeenCalledTimes(1);
  });

  it.each(["status:asc", "status:desc"])("breaks equal values by ascending numeric ID for %s", async (sort) => {
    mockLoadAcademicYearList.mockResolvedValue({ ok: true, status: 200, data: [
      { ...INACTIVE_YEAR, id: 10, name: "First input" },
      { ...INACTIVE_YEAR, id: 2, name: "Second input" },
    ] });
    const user = userEvent.setup();
    render(<SchoolYearsPage />);
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Sort School Years"), sort);
    expect(displayedNames()).toEqual(["Second input", "First input"]);
  });

  it("keeps long record names and accessible actions available", async () => {
    const name = "LongUnbrokenSchoolRecord".repeat(12);
    mockLoadAcademicYearList.mockResolvedValue({ ok: true, status: 200, data: [{ ...INACTIVE_YEAR, name }] });
    render(<SchoolYearsPage />);
    const header = await screen.findByRole("rowheader", { name });
    expect(header).toHaveClass("[overflow-wrap:anywhere]");
    expect(header).not.toHaveClass("truncate");
    expect(screen.getByRole("button", { name: `Edit ${name}` })).toBeInTheDocument();
  });

  it.each([401, 403])("retains safe error handling for HTTP %i", async (status) => {
    mockLoadAcademicYearList.mockResolvedValue({ ok: false, status });
    render(<SchoolYearsPage />);
    expect(await screen.findByText(status === 401 ? "Your session has expired. Sign in again." : "School setup is available only to administrators.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("aborts the list request on unmount", () => {
    mockLoadAcademicYearList.mockReturnValue(new Promise(() => {}));
    const view = render(<SchoolYearsPage />);
    const signal = mockLoadAcademicYearList.mock.calls[0][0] as AbortSignal;
    expect(signal.aborted).toBe(false);
    view.unmount();
    expect(signal.aborted).toBe(true);
  });
});

describe("SchoolYearsPage", () => {
  it.each([false, true])("preserves the page through an edit refresh and clamps a smaller result set: %s", async (shrink) => {
    const data = tableRecords(23);
    let resolveRefresh!: (value: unknown) => void;
    mockLoadAcademicYearList.mockResolvedValueOnce({ ok: true, status: 200, data })
      .mockImplementationOnce(() => new Promise((resolve) => { resolveRefresh = resolve; }));
    const updated = { ...data[2], name: "Updated Year 03" };
    mockUpdateAcademicYear.mockResolvedValue({ ok: true, status: 200, data: updated });
    const user = userEvent.setup();
    render(<SchoolYearsPage />);
    await screen.findByRole("table");
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Edit Year 03" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText(/start date/i)).toHaveValue(data[2].starts_on);
    expect(within(dialog).getByLabelText(/end date/i)).toHaveValue(data[2].ends_on);
    fireEvent.change(within(dialog).getByLabelText(/^name/i), { target: { value: updated.name } });
    await user.click(within(dialog).getByRole("button", { name: /save changes/i }));
    await waitFor(() => expect(mockLoadAcademicYearList).toHaveBeenCalledTimes(2));
    expect(screen.getByText("Loading School Years.")).toBeInTheDocument();
    const refreshed = data.map((record) => record.id === updated.id ? updated : record);
    await act(async () => resolveRefresh({ ok: true, status: 200, data: shrink ? refreshed.slice(0, 10) : refreshed }));
    expect(screen.getByText(shrink ? /Page 1 of 1/ : /Page 3 of 3/)).toBeInTheDocument();
    expect(screen.getAllByRole("rowheader")).toHaveLength(shrink ? 10 : 3);
    expect(mockUpdateAcademicYear).toHaveBeenCalledWith(3, { name: updated.name }, expect.any(AbortSignal));
    expect(mockActivateAcademicYear).not.toHaveBeenCalled();
  });

  it("keeps the current-year indicator unchanged when activation fails", async () => {
    mockLoadAcademicYearList.mockResolvedValue({ ok: true, status: 200, data: [ACTIVE_YEAR, INACTIVE_YEAR] });
    mockActivateAcademicYear.mockResolvedValue({ ok: false, status: 503, nonFieldError: null });
    const user = userEvent.setup();
    render(<SchoolYearsPage />);
    await user.click(await screen.findByRole("button", { name: "Activate 2027-2028" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Activate School Year" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("temporarily unavailable");
    expect(mockLoadAcademicYearList).toHaveBeenCalledTimes(1);
    expect(mockActivateAcademicYear).toHaveBeenCalledWith(2, expect.any(AbortSignal));
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(within(screen.getByRole("rowheader", { name: "2026-2027" }).closest("tr")!).getByText("Current School Year")).toBeInTheDocument();
  });

  it("loads with an AbortSignal and shows the loading state", () => {
    mockLoadAcademicYearList.mockReturnValue(new Promise(() => {}));

    render(<SchoolYearsPage />);

    expect(screen.getByText("Loading School Years.")).toBeInTheDocument();
    expect(mockLoadAcademicYearList).toHaveBeenCalledWith(expect.any(AbortSignal));
  });

  it("renders dates and clearly identifies the current School Year", async () => {
    mockLoadAcademicYearList.mockResolvedValue({
      ok: true,
      status: 200,
      data: [ACTIVE_YEAR, INACTIVE_YEAR],
    });

    render(<SchoolYearsPage />);

    const activeRow = (await screen.findByText("2026-2027")).closest("tr")!;
    const inactiveRow = screen.getByText("2027-2028").closest("tr")!;
    expect(within(activeRow).getByRole("rowheader")).toBeInTheDocument();
    expect(within(inactiveRow).getByRole("rowheader")).toBeInTheDocument();
    expect(within(activeRow).getByText("Current School Year")).toBeInTheDocument();
    expect(within(activeRow).getByText("Jun 1, 2026")).toBeInTheDocument();
    expect(
      within(activeRow).getByRole("group", {
        name: "Actions for 2026-2027",
      }),
    ).toBeInTheDocument();
    expect(within(activeRow).queryByRole("button", { name: /activate/i })).not.toBeInTheDocument();
    expect(within(inactiveRow).getByText("Inactive")).toBeInTheDocument();
    expect(within(inactiveRow).getByRole("button", { name: /activate 2027-2028/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /delete/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /deactivate/i })).not.toBeInTheDocument();
  });

  it("shows a truthful empty state without unfinished modules", async () => {
    mockLoadAcademicYearList.mockResolvedValue({ ok: true, status: 200, data: [] });

    render(<SchoolYearsPage />);

    expect(await screen.findByText("No School Years yet.")).toBeInTheDocument();
    expect(screen.queryByText(/coming soon/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/classes/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/sections/i)).not.toBeInTheDocument();
  });

  it("retries after a load failure", async () => {
    mockLoadAcademicYearList
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, status: 200, data: [ACTIVE_YEAR] });
    const user = userEvent.setup();

    render(<SchoolYearsPage />);

    expect(
      await screen.findByText("SkillTrack is temporarily unavailable. Please try again."),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByText("2026-2027")).toBeInTheDocument();
    expect(mockLoadAcademicYearList).toHaveBeenCalledTimes(2);
  });

  it("creates an inactive School Year then refreshes the list", async () => {
    const created = { ...INACTIVE_YEAR, id: 3, name: "2028-2029" };
    mockLoadAcademicYearList.mockResolvedValue({
      ok: true,
      status: 200,
      data: [created],
    });
    mockCreateAcademicYear.mockResolvedValue({
      ok: true,
      status: 201,
      data: created,
    });
    const user = userEvent.setup();

    render(<SchoolYearsPage />);
    await screen.findByText("2028-2029");
    const addYear = screen.getByRole("button", { name: /add school year/i });
    expect(addYear).toHaveClass("bg-primary", "min-h-control", "gap-2", "px-4");
    expect(addYear).not.toHaveClass("bg-sky-900");
    await user.click(addYear);
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText(/^name/i), {
      target: { value: "2028-2029" },
    });
    fireEvent.change(within(dialog).getByLabelText(/start date/i), {
      target: { value: "2028-06-01" },
    });
    fireEvent.change(within(dialog).getByLabelText(/end date/i), {
      target: { value: "2029-03-31" },
    });
    await user.click(screen.getByRole("button", { name: /create school year/i }));

    expect(
      await screen.findByText(/created\. Activate it when it should become current/i),
    ).toBeInTheDocument();
    expect(mockLoadAcademicYearList).toHaveBeenCalledTimes(2);
  });

  it("confirms activation, refreshes, and updates the current-year indicator", async () => {
    const activated = { ...INACTIVE_YEAR, is_active: true };
    mockLoadAcademicYearList
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: [ACTIVE_YEAR, INACTIVE_YEAR],
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: [{ ...ACTIVE_YEAR, is_active: false }, activated],
      });
    mockActivateAcademicYear.mockResolvedValue({
      ok: true,
      status: 200,
      data: activated,
    });
    const user = userEvent.setup();

    render(<SchoolYearsPage />);
    await user.click(
      await screen.findByRole("button", { name: /activate 2027-2028/i }),
    );
    expect(mockActivateAcademicYear).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: /activate school year/i }));

    await waitFor(() => expect(mockLoadAcademicYearList).toHaveBeenCalledTimes(2));
    const updatedRow = (await screen.findByText("2027-2028")).closest("tr")!;
    expect(within(updatedRow).getByText("Current School Year")).toBeInTheDocument();
  });
});
