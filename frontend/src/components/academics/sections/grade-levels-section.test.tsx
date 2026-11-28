import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/lib/academics/client", () => ({
  loadGradeLevelList: vi.fn(),
  createGradeLevel: vi.fn(),
  updateGradeLevel: vi.fn(),
  previewGradeLevelDeletion: vi.fn(),
  deleteGradeLevel: vi.fn(),
}));

import { GradeLevelsSection } from "@/components/academics/sections/grade-levels-section";
import {
  createGradeLevel,
  deleteGradeLevel,
  loadGradeLevelList,
  previewGradeLevelDeletion,
  updateGradeLevel,
} from "@/lib/academics/client";

const mockLoad = vi.mocked(loadGradeLevelList);
const mockCreate = vi.mocked(createGradeLevel);
const mockUpdate = vi.mocked(updateGradeLevel);
const mockPreviewDeletion = vi.mocked(previewGradeLevelDeletion);
const mockDelete = vi.mocked(deleteGradeLevel);

type CreateGradeLevelResult = Awaited<ReturnType<typeof createGradeLevel>>;

const GRADE_LEVELS = [
  { id: 1, name: "Level Alpha", position: 1, is_active: true },
  { id: 2, name: "Level Beta", position: 2, is_active: false },
];

const ALLOWED_DELETION_PREVIEW = {
  resource_type: "grade_level" as const,
  resource_id: 2,
  is_active: false,
  requires_deactivation: false,
  has_blockers: false,
  blocker_count: 0,
  can_delete: true,
  dependencies: [],
};

beforeEach(() => {
  mockLoad.mockReset();
  mockCreate.mockReset();
  mockUpdate.mockReset();
  mockPreviewDeletion.mockReset();
  mockDelete.mockReset();
});

function tableRecords(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    ...GRADE_LEVELS[0], id: index + 1, name: `Record ${String(index + 1).padStart(2, "0")}`,
    is_active: true, position: index + 1,
  }));
}

function displayedRecordNames() {
  return within(screen.getByRole("table")).getAllByRole("rowheader").map((cell) => cell.textContent);
}

describe("GradeLevelsSection compact table", () => {
  it("uses semantic headers and preserves keyboard sorting in the adaptive table", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: tableRecords(2) });
    const user = userEvent.setup();
    render(<GradeLevelsSection />);
    const table = await screen.findByRole("table");
    expect(within(table).getAllByRole("columnheader").map((cell) => cell.textContent?.replace(/[↑↓↕]/g, ""))).toEqual(["Grade Level","Order","Status","Actions"]);
    expect(within(table).getAllByRole("rowheader")).toHaveLength(2);
    const region = screen.getByRole("region", { name: "Grade levels table" });
    expect(region).not.toHaveAttribute("tabindex");
    expect(region).toHaveClass("adaptive-records", "max-w-full");
    expect(table).toHaveClass("table-fixed");
    const sort = screen.getByRole("button", { name: "Sort by Grade Level" });
    sort.focus();
    expect(sort).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.getByLabelText("Sort grade levels")).toHaveValue("name:asc");
    expect(screen.getByRole("button", { name: "Sort by Grade Level" }).closest("th")).toHaveAttribute("aria-sort", "ascending");
  });

  it("paginates all 23 returned records without fetching or truncating the data", async () => {
    const data = tableRecords(23);
    data.forEach(Object.freeze);
    Object.freeze(data);
    mockLoad.mockResolvedValue({ ok: true, status: 200, data });
    const user = userEvent.setup();
    render(<GradeLevelsSection />);
    await screen.findByRole("table");
    expect(displayedRecordNames()).toEqual(data.slice(0, 10).map((record) => record.name));
    expect(screen.getByRole("status")).toHaveTextContent("10 grade levels shown");
    expect(screen.getByText(/1–10 of 23/)).toHaveTextContent("Page 1 of 3");
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(displayedRecordNames()).toEqual(data.slice(10, 20).map((record) => record.name));
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(displayedRecordNames()).toEqual(data.slice(20).map((record) => record.name));
    expect(screen.getByText(/21–23 of 23/)).toHaveTextContent("Page 3 of 3");
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(displayedRecordNames()).toHaveLength(10);
    expect(mockLoad).toHaveBeenCalledTimes(1);
    expect(data.map((record) => record.id)).toEqual(Array.from({ length: 23 }, (_, index) => index + 1));
  });

  it.each([["name:asc",["Alpha","Beta","Gamma"]],["name:desc",["Gamma","Beta","Alpha"]],["position:asc",["Gamma","Alpha","Beta"]],["position:desc",["Beta","Alpha","Gamma"]],["status:asc",["Gamma","Beta","Alpha"]],["status:desc",["Alpha","Gamma","Beta"]]] as const)("sorts the full returned data using %s without mutating it", async (sort, expected) => {
    const data = [
      { ...GRADE_LEVELS[0], id: 10, name: "Beta", is_active: true, position: 10 },
      { ...GRADE_LEVELS[0], id: 2, name: "Alpha", is_active: false, position: 2 },
      { ...GRADE_LEVELS[0], id: 3, name: "Gamma", is_active: true, position: 1 },
    ];
    data.forEach(Object.freeze);
    Object.freeze(data);
    mockLoad.mockResolvedValue({ ok: true, status: 200, data });
    const user = userEvent.setup();
    render(<GradeLevelsSection />);
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Sort grade levels"), sort);
    expect(displayedRecordNames()).toEqual(expected);
    expect(data.map((record) => record.id)).toEqual([10, 2, 3]);
    expect(mockLoad).toHaveBeenCalledTimes(1);
  });

  it.each(["status:asc", "status:desc"])("uses ascending numeric ID ties for %s", async (sort) => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: [
      { ...GRADE_LEVELS[0], id: 10, name: "First input", is_active: true },
      { ...GRADE_LEVELS[0], id: 2, name: "Second input", is_active: true },
    ] });
    const user = userEvent.setup();
    render(<GradeLevelsSection />);
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Sort grade levels"), sort);
    expect(displayedRecordNames()).toEqual(["Second input", "First input"]);
  });

  it("sorts before pagination, combines search, and resets to page one", async () => {
    const data = tableRecords(23);
    mockLoad.mockResolvedValue({ ok: true, status: 200, data });
    const user = userEvent.setup();
    render(<GradeLevelsSection />);
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Sort grade levels"), "name:desc");
    expect(displayedRecordNames()[0]).toBe("Record 23");
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(displayedRecordNames()[0]).toBe("Record 13");
    await user.type(screen.getByLabelText("Search grade levels"), "Record 02");
    await waitFor(() => expect(displayedRecordNames()).toEqual(["Record 02"]));
    expect(screen.getByText(/1–1 of 1/)).toHaveTextContent("Page 1 of 1");
    await user.click(screen.getByRole("button", { name: "Reset filters" }));
    await waitFor(() => expect(displayedRecordNames()[0]).toBe("Record 23"));
    expect(screen.getByText(/1–10 of 23/)).toHaveTextContent("Page 1 of 3");
    expect(mockLoad).toHaveBeenCalledTimes(1);
  });

  it("resets pagination when the server-side inactive filter changes", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: tableRecords(23) });
    const user = userEvent.setup();
    render(<GradeLevelsSection />);
    await screen.findByRole("table");
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("checkbox", { name: "Include inactive records" }));
    await waitFor(() => expect(screen.getByText(/Page 1 of 3/)).toBeInTheDocument());
    expect(mockLoad).toHaveBeenLastCalledWith(expect.objectContaining({ includeInactive: true }), expect.any(AbortSignal));
  });

  it("clamps the last page after a successful deactivation removes its only row", async () => {
    const data = tableRecords(11);
    mockLoad.mockResolvedValueOnce({ ok: true, status: 200, data })
      .mockResolvedValue({ ok: true, status: 200, data: data.slice(0, 10) });
    mockUpdate.mockResolvedValue({ ok: true, status: 200, data: { ...data[10], is_active: false } });
    const user = userEvent.setup();
    render(<GradeLevelsSection />);
    await screen.findByRole("table");
    await user.click(screen.getByRole("button", { name: "Next" }));
    const row = screen.getByRole("rowheader", { name: "Record 11" }).closest("tr")!;
    await user.click(within(row).getByRole("button", { name: "Deactivate" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Deactivate" }));
    await waitFor(() => expect(screen.getByText(/Page 1 of 1/)).toBeInTheDocument());
    expect(displayedRecordNames()).toHaveLength(10);
    expect(screen.queryByRole("rowheader", { name: "Record 11" })).not.toBeInTheDocument();
    expect(mockUpdate).toHaveBeenCalledWith(11, { is_active: false }, expect.any(AbortSignal));
    expect(mockLoad).toHaveBeenCalledTimes(2);
  });

  it("aborts its request on unmount", () => {
    mockLoad.mockReturnValue(new Promise(() => {}));
    const view = render(<GradeLevelsSection />);
    const signal = mockLoad.mock.calls[0][1]!;
    expect(signal.aborted).toBe(false);
    view.unmount();
    expect(signal.aborted).toBe(true);
  });
});


describe("GradeLevelsSection", () => {
  it("shows a loading state before data resolves", () => {
    mockLoad.mockReturnValue(new Promise(() => {}));
    render(<GradeLevelsSection />);
    expect(screen.getByText("Loading grade levels.")).toBeInTheDocument();
  });

  it("renders compact semantic grade-level records with name, position, status, and actions", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: GRADE_LEVELS });
    render(<GradeLevelsSection />);

    const gradeName = await screen.findByText("Level Alpha");
    const row = gradeName.closest("tr")!;
    expect(within(row!).getByRole("rowheader")).toBeInTheDocument();
    expect(within(row).getByText("1")).toBeInTheDocument();
    expect(
      within(row).getByRole("group", { name: "Actions for Level Alpha" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Level Beta")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
  });

  it("renders readable Active/Inactive badges, not color alone", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: GRADE_LEVELS });
    render(<GradeLevelsSection />);

    await screen.findByText("Level Alpha");
    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.getByText("Inactive")).toBeInTheDocument();
  });

  it("requests active-only data by default", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: GRADE_LEVELS });
    render(<GradeLevelsSection />);

    await waitFor(() => expect(mockLoad).toHaveBeenCalledTimes(1));
    expect(mockLoad.mock.calls[0][0]).toEqual({ includeInactive: false });
  });

  it("re-requests with includeInactive:true when the toggle is checked", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: GRADE_LEVELS });
    const user = userEvent.setup();
    render(<GradeLevelsSection />);
    await waitFor(() => expect(mockLoad).toHaveBeenCalledTimes(1));

    await user.click(
      screen.getByRole("checkbox", { name: /include inactive records/i }),
    );

    await waitFor(() => expect(mockLoad).toHaveBeenCalledTimes(2));
    expect(mockLoad.mock.calls[1][0]).toEqual({ includeInactive: true });
  });

  it("filters visible records by name via client-side search", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: GRADE_LEVELS });
    const user = userEvent.setup();
    render(<GradeLevelsSection />);
    await screen.findByText("Level Alpha");

    await user.type(screen.getByLabelText("Search grade levels"), "Beta");

    expect(screen.queryByText("Level Alpha")).not.toBeInTheDocument();
    expect(screen.getByText("Level Beta")).toBeInTheDocument();
    expect(mockLoad).toHaveBeenCalledTimes(1);
  });

  it("shows a live visible result count", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: GRADE_LEVELS });
    render(<GradeLevelsSection />);
    expect(await screen.findByRole("status")).toHaveTextContent(
      "2 grade levels shown",
    );
  });

  it("shows an empty state when no grade levels are configured", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: [] });
    render(<GradeLevelsSection />);
    expect(
      await screen.findByText("No grade levels have been configured yet."),
    ).toBeInTheDocument();
  });

  it("shows a distinct empty state when search matches nothing", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: GRADE_LEVELS });
    const user = userEvent.setup();
    render(<GradeLevelsSection />);
    await screen.findByText("Level Alpha");

    await user.type(
      screen.getByLabelText("Search grade levels"),
      "no-such-grade",
    );

    expect(
      screen.getByText("No grade levels match your search."),
    ).toBeInTheDocument();
  });

  it("shows an error state when the API call fails", async () => {
    mockLoad.mockResolvedValue({ ok: false, status: 500 });
    render(<GradeLevelsSection />);
    expect(
      await screen.findByText(
        "We could not load this curriculum data. Please try again.",
      ),
    ).toBeInTheDocument();
  });

  it("retries the request when Try again is clicked", async () => {
    mockLoad.mockResolvedValueOnce({ ok: false, status: 500 });
    mockLoad.mockResolvedValueOnce({ ok: true, status: 200, data: GRADE_LEVELS });
    const user = userEvent.setup();
    render(<GradeLevelsSection />);

    await screen.findByRole("button", { name: /try again/i });
    await user.click(screen.getByRole("button", { name: /try again/i }));

    expect(await screen.findByText("Level Alpha")).toBeInTheDocument();
    expect(mockLoad).toHaveBeenCalledTimes(2);
  });

  it("does not show Delete for an active grade level", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: GRADE_LEVELS });
    render(<GradeLevelsSection />);
    const activeRow = (await screen.findByText("Level Alpha")).closest("tr")!;

    expect(
      within(activeRow).queryByRole("button", { name: /delete/i }),
    ).not.toBeInTheDocument();
  });

  it("shows Delete for an inactive grade level", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: GRADE_LEVELS });
    render(<GradeLevelsSection />);
    const inactiveRow = (await screen.findByText("Level Beta")).closest("tr")!;

    expect(
      within(inactiveRow).getByRole("button", { name: /delete/i }),
    ).toBeInTheDocument();
  });

  it("opens the deletion dialog for the clicked record and previews with the correct id and an AbortSignal", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: GRADE_LEVELS });
    mockPreviewDeletion.mockResolvedValue({
      ok: true,
      status: 200,
      data: ALLOWED_DELETION_PREVIEW,
    });
    const user = userEvent.setup();
    render(<GradeLevelsSection />);
    const inactiveRow = (await screen.findByText("Level Beta")).closest("tr")!;

    await user.click(
      within(inactiveRow).getByRole("button", { name: /delete/i }),
    );

    const dialog = await screen.findByRole("dialog", {
      name: /permanently delete grade level/i,
    });
    expect(within(dialog).getByText(/Level Beta/)).toBeInTheDocument();
    await waitFor(() => expect(mockPreviewDeletion).toHaveBeenCalledTimes(1));
    expect(mockPreviewDeletion.mock.calls[0][0]).toBe(2);
    expect(mockPreviewDeletion.mock.calls[0][1]).toBeInstanceOf(AbortSignal);
  });

  it("prevents deletion when the preview reports blockers", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: GRADE_LEVELS });
    mockPreviewDeletion.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        ...ALLOWED_DELETION_PREVIEW,
        has_blockers: true,
        blocker_count: 1,
        can_delete: false,
        dependencies: [{ code: "sections", label: "Sections", count: 1 }],
      },
    });
    const user = userEvent.setup();
    render(<GradeLevelsSection />);
    const inactiveRow = (await screen.findByText("Level Beta")).closest("tr")!;
    await user.click(
      within(inactiveRow).getByRole("button", { name: /delete/i }),
    );

    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByRole("button", { name: /permanently delete/i }),
    ).toBeDisabled();
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("deletes the record, refreshes the list, and shows a success banner", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: GRADE_LEVELS });
    mockPreviewDeletion.mockResolvedValue({
      ok: true,
      status: 200,
      data: ALLOWED_DELETION_PREVIEW,
    });
    mockDelete.mockResolvedValue({ ok: true, status: 204 });
    const user = userEvent.setup();
    render(<GradeLevelsSection />);
    await waitFor(() => expect(mockLoad).toHaveBeenCalledTimes(1));
    const inactiveRow = (await screen.findByText("Level Beta")).closest("tr")!;
    await user.click(
      within(inactiveRow).getByRole("button", { name: /delete/i }),
    );

    const dialog = await screen.findByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: /permanently delete/i }),
    );

    await waitFor(() => expect(mockDelete).toHaveBeenCalledTimes(1));
    expect(mockDelete.mock.calls[0][0]).toBe(2);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(
      await screen.findByText("Grade level deleted permanently."),
    ).toBeInTheDocument();
    await waitFor(() => expect(mockLoad).toHaveBeenCalledTimes(2));
  });

  it("keeps the record displayed when deletion fails", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: GRADE_LEVELS });
    mockPreviewDeletion.mockResolvedValue({
      ok: true,
      status: 200,
      data: ALLOWED_DELETION_PREVIEW,
    });
    mockDelete.mockResolvedValue({
      ok: false,
      status: 500,
      error: {
        status: 500,
        code: null,
        detail: "We could not delete the grade level. Please try again.",
        blocker_count: null,
        dependencies: [],
      },
    });
    const user = userEvent.setup();
    render(<GradeLevelsSection />);
    const inactiveRow = (await screen.findByText("Level Beta")).closest("tr")!;
    await user.click(
      within(inactiveRow).getByRole("button", { name: /delete/i }),
    );

    const dialog = await screen.findByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: /permanently delete/i }),
    );

    await screen.findByText(
      "We could not delete the grade level. Please try again.",
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Level Beta")).toBeInTheDocument();
    expect(mockLoad).toHaveBeenCalledTimes(1);
  });

  it("shows an Add grade level action", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: GRADE_LEVELS });
    render(<GradeLevelsSection />);
    expect(
      await screen.findByRole("button", { name: /add grade level/i }),
    ).toBeInTheDocument();
  });

  it("opens the create form when Add grade level is clicked", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: GRADE_LEVELS });
    const user = userEvent.setup();
    render(<GradeLevelsSection />);

    await user.click(
      await screen.findByRole("button", { name: /add grade level/i }),
    );

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Add grade level")).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^name/i)).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^position/i)).toBeInTheDocument();
  });

  it("defaults Active to true in the create form", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: GRADE_LEVELS });
    const user = userEvent.setup();
    render(<GradeLevelsSection />);
    await user.click(
      await screen.findByRole("button", { name: /add grade level/i }),
    );

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("checkbox", { name: "Active" })).toBeChecked();
  });

  it("creates a grade level and refreshes the list on success", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: GRADE_LEVELS });
    mockCreate.mockResolvedValue({
      ok: true,
      status: 201,
      data: { id: 3, name: "Level Gamma", position: 3, is_active: true },
    });
    const user = userEvent.setup();
    render(<GradeLevelsSection />);
    await waitFor(() => expect(mockLoad).toHaveBeenCalledTimes(1));

    await user.click(
      await screen.findByRole("button", { name: /add grade level/i }),
    );
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/^name/i), "Level Gamma");
    await user.type(within(dialog).getByLabelText(/^position/i), "3");
    await user.click(
      within(dialog).getByRole("button", { name: /create grade level/i }),
    );

    await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
    expect(mockCreate.mock.calls[0][0]).toEqual({
      name: "Level Gamma",
      position: 3,
      is_active: true,
    });
    await waitFor(() => expect(mockLoad).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Grade level created.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("supports creating an explicitly inactive grade level", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: GRADE_LEVELS });
    mockCreate.mockResolvedValue({
      ok: true,
      status: 201,
      data: { id: 3, name: "Level Gamma", position: 3, is_active: false },
    });
    const user = userEvent.setup();
    render(<GradeLevelsSection />);

    await user.click(
      await screen.findByRole("button", { name: /add grade level/i }),
    );
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/^name/i), "Level Gamma");
    await user.type(within(dialog).getByLabelText(/^position/i), "3");
    await user.click(within(dialog).getByRole("checkbox", { name: "Active" }));
    await user.click(
      within(dialog).getByRole("button", { name: /create grade level/i }),
    );

    await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
    expect(mockCreate.mock.calls[0][0]).toEqual({
      name: "Level Gamma",
      position: 3,
      is_active: false,
    });
  });

  it("requires a name and a positive-integer position before submitting", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: GRADE_LEVELS });
    const user = userEvent.setup();
    render(<GradeLevelsSection />);

    await user.click(
      await screen.findByRole("button", { name: /add grade level/i }),
    );
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/^position/i), "-1");
    await user.click(
      within(dialog).getByRole("button", { name: /create grade level/i }),
    );

    expect(within(dialog).getByText("Enter a grade level name.")).toBeInTheDocument();
    expect(
      within(dialog).getByText("Enter a whole positive number."),
    ).toBeInTheDocument();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("shows a backend name error directly under the Name field", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: GRADE_LEVELS });
    mockCreate.mockResolvedValue({
      ok: false,
      status: 400,
      fieldErrors: { name: "A grade level with this name already exists." },
      nonFieldError: null,
    });
    const user = userEvent.setup();
    render(<GradeLevelsSection />);

    await user.click(
      await screen.findByRole("button", { name: /add grade level/i }),
    );
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/^name/i), "Level Alpha");
    await user.type(within(dialog).getByLabelText(/^position/i), "9");
    await user.click(
      within(dialog).getByRole("button", { name: /create grade level/i }),
    );

    const nameField = within(dialog).getByLabelText(/^name/i);
    expect(
      await within(dialog).findByText(
        "A grade level with this name already exists.",
      ),
    ).toBeInTheDocument();
    expect(nameField).toHaveAttribute(
      "aria-describedby",
      "grade-level-name-error",
    );
  });

  it("shows a backend position error directly under the Position field", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: GRADE_LEVELS });
    mockCreate.mockResolvedValue({
      ok: false,
      status: 400,
      fieldErrors: { position: "A grade level with this position already exists." },
      nonFieldError: null,
    });
    const user = userEvent.setup();
    render(<GradeLevelsSection />);

    await user.click(
      await screen.findByRole("button", { name: /add grade level/i }),
    );
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/^name/i), "Level Gamma");
    await user.type(within(dialog).getByLabelText(/^position/i), "1");
    await user.click(
      within(dialog).getByRole("button", { name: /create grade level/i }),
    );

    const positionField = within(dialog).getByLabelText(/^position/i);
    expect(
      await within(dialog).findByText(
        "A grade level with this position already exists.",
      ),
    ).toBeInTheDocument();
    expect(positionField).toHaveAttribute(
      "aria-describedby",
      "grade-level-position-error",
    );
  });

  it("shows a non-field error as a form-level summary", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: GRADE_LEVELS });
    mockCreate.mockResolvedValue({
      ok: false,
      status: 400,
      fieldErrors: {},
      nonFieldError: "This grade level configuration is invalid.",
    });
    const user = userEvent.setup();
    render(<GradeLevelsSection />);

    await user.click(
      await screen.findByRole("button", { name: /add grade level/i }),
    );
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/^name/i), "Level Gamma");
    await user.type(within(dialog).getByLabelText(/^position/i), "9");
    await user.click(
      within(dialog).getByRole("button", { name: /create grade level/i }),
    );

    expect(
      await within(dialog).findByText(
        "This grade level configuration is invalid.",
      ),
    ).toBeInTheDocument();
  });

  it("preserves entered values after a failed submission", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: GRADE_LEVELS });
    mockCreate.mockResolvedValue({
      ok: false,
      status: 400,
      fieldErrors: { name: "A grade level with this name already exists." },
      nonFieldError: null,
    });
    const user = userEvent.setup();
    render(<GradeLevelsSection />);

    await user.click(
      await screen.findByRole("button", { name: /add grade level/i }),
    );
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/^name/i), "Level Alpha");
    await user.type(within(dialog).getByLabelText(/^position/i), "9");
    await user.click(
      within(dialog).getByRole("button", { name: /create grade level/i }),
    );

    await within(dialog).findByText(
      "A grade level with this name already exists.",
    );
    expect(within(dialog).getByLabelText(/^name/i)).toHaveValue("Level Alpha");
    expect(within(dialog).getByLabelText(/^position/i)).toHaveValue(9);
  });

  it("prevents a duplicate submission while a request is pending", async () => {
    let resolveCreate: (
      value: CreateGradeLevelResult | PromiseLike<CreateGradeLevelResult>,
    ) => void = () => {};
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: GRADE_LEVELS });
    mockCreate.mockReturnValue(
      new Promise<CreateGradeLevelResult>((resolve) => {
        resolveCreate = resolve;
      }),
    );
    const user = userEvent.setup();
    render(<GradeLevelsSection />);

    await user.click(
      await screen.findByRole("button", { name: /add grade level/i }),
    );
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/^name/i), "Level Gamma");
    await user.type(within(dialog).getByLabelText(/^position/i), "3");
    const submitButton = within(dialog).getByRole("button", {
      name: /create grade level/i,
    });
    await user.click(submitButton);
    await user.click(submitButton);

    expect(mockCreate).toHaveBeenCalledTimes(1);
    resolveCreate({
      ok: true,
      status: 201,
      data: { id: 3, name: "Level Gamma", position: 3, is_active: true },
    });
  });

  it("preloads name, position, and status in the edit form", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: GRADE_LEVELS });
    const user = userEvent.setup();
    render(<GradeLevelsSection />);
    await screen.findByText("Level Alpha");

    const row = screen.getByText("Level Alpha").closest("tr")!;
    await user.click(within(row).getByRole("button", { name: /edit/i }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText(/^name/i)).toHaveValue("Level Alpha");
    expect(within(dialog).getByLabelText(/^position/i)).toHaveValue(1);
    expect(within(dialog).getByRole("checkbox", { name: "Active" })).toBeChecked();
  });

  it("sends only the changed field on edit", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: GRADE_LEVELS });
    mockUpdate.mockResolvedValue({
      ok: true,
      status: 200,
      data: { ...GRADE_LEVELS[0], name: "Level Alpha Renamed" },
    });
    const user = userEvent.setup();
    render(<GradeLevelsSection />);
    await screen.findByText("Level Alpha");

    const row = screen.getByText("Level Alpha").closest("tr")!;
    await user.click(within(row).getByRole("button", { name: /edit/i }));
    const dialog = await screen.findByRole("dialog");
    const nameField = within(dialog).getByLabelText(/^name/i);
    await user.clear(nameField);
    await user.type(nameField, "Level Alpha Renamed");
    await user.click(
      within(dialog).getByRole("button", { name: /save changes/i }),
    );

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));
    expect(mockUpdate.mock.calls[0]).toEqual([
      1,
      { name: "Level Alpha Renamed" },
      expect.anything(),
    ]);
  });

  it("disables Save when nothing has changed in the edit form", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: GRADE_LEVELS });
    const user = userEvent.setup();
    render(<GradeLevelsSection />);
    await screen.findByText("Level Alpha");

    const row = screen.getByText("Level Alpha").closest("tr")!;
    await user.click(within(row).getByRole("button", { name: /edit/i }));
    const dialog = await screen.findByRole("dialog");

    expect(
      within(dialog).getByRole("button", { name: /save changes/i }),
    ).toBeDisabled();
  });

  it("requires confirmation before deactivating an active grade level", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: GRADE_LEVELS });
    mockUpdate.mockResolvedValue({
      ok: true,
      status: 200,
      data: { ...GRADE_LEVELS[0], is_active: false },
    });
    const user = userEvent.setup();
    render(<GradeLevelsSection />);
    await screen.findByText("Level Alpha");

    const row = screen.getByText("Level Alpha").closest("tr")!;
    await user.click(within(row).getByRole("button", { name: /deactivate/i }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/deactivate grade level/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/Level Alpha/)).toBeInTheDocument();

    await user.click(
      within(dialog).getByRole("button", { name: "Deactivate" }),
    );

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));
    expect(mockUpdate.mock.calls[0]).toEqual([
      1,
      { is_active: false },
      expect.anything(),
    ]);
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("requires confirmation before activating an inactive grade level", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: GRADE_LEVELS });
    mockUpdate.mockResolvedValue({
      ok: true,
      status: 200,
      data: { ...GRADE_LEVELS[1], is_active: true },
    });
    const user = userEvent.setup();
    render(<GradeLevelsSection />);
    await screen.findByText("Level Beta");

    const row = screen.getByText("Level Beta").closest("tr")!;
    await user.click(within(row).getByRole("button", { name: /activate/i }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/activate grade level/i)).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Activate" }));

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));
    expect(mockUpdate.mock.calls[0]).toEqual([
      2,
      { is_active: true },
      expect.anything(),
    ]);
  });

  it("sends only is_active in the status-change patch body", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: GRADE_LEVELS });
    mockUpdate.mockResolvedValue({
      ok: true,
      status: 200,
      data: { ...GRADE_LEVELS[0], is_active: false },
    });
    const user = userEvent.setup();
    render(<GradeLevelsSection />);
    await screen.findByText("Level Alpha");

    const row = screen.getByText("Level Alpha").closest("tr")!;
    await user.click(within(row).getByRole("button", { name: /deactivate/i }));
    const dialog = await screen.findByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: "Deactivate" }),
    );

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));
    expect(Object.keys(mockUpdate.mock.calls[0][1])).toEqual(["is_active"]);
  });

  it("leaves the visible status badge unchanged when activation fails", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: GRADE_LEVELS });
    mockUpdate.mockResolvedValue({
      ok: false,
      status: 500,
      fieldErrors: {},
      nonFieldError: null,
    });
    const user = userEvent.setup();
    render(<GradeLevelsSection />);
    await screen.findByText("Level Alpha");

    const row = screen.getByText("Level Alpha").closest("tr")!;
    expect(within(row).getByText("Active")).toBeInTheDocument();

    await user.click(within(row).getByRole("button", { name: /deactivate/i }));
    const dialog = await screen.findByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: "Deactivate" }),
    );

    await within(dialog).findByText(
      "We could not update this grade level. Please try again.",
    );
    expect(mockLoad).toHaveBeenCalledTimes(1);
    expect(within(row).getByText("Active")).toBeInTheDocument();
  });
});
