import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/lib/academics/client", () => ({
  loadCurriculumFrameworkList: vi.fn(),
  createCurriculumFramework: vi.fn(),
  updateCurriculumFramework: vi.fn(),
  previewFrameworkDeletion: vi.fn(),
  deleteFramework: vi.fn(),
}));

import { FrameworksSection } from "@/components/academics/sections/frameworks-section";
import {
  createCurriculumFramework,
  deleteFramework,
  loadCurriculumFrameworkList,
  previewFrameworkDeletion,
  updateCurriculumFramework,
} from "@/lib/academics/client";

const mockLoad = vi.mocked(loadCurriculumFrameworkList);
const mockCreate = vi.mocked(createCurriculumFramework);
const mockUpdate = vi.mocked(updateCurriculumFramework);
const mockPreviewDeletion = vi.mocked(previewFrameworkDeletion);
const mockDelete = vi.mocked(deleteFramework);

const FRAMEWORKS = [
  { id: 1, code: "FW-A", name: "Framework Alpha", is_active: true },
  { id: 2, code: "FW-B", name: "Framework Beta", is_active: false },
];

const ALLOWED_DELETION_PREVIEW = {
  resource_type: "curriculum_framework" as const,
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
    ...FRAMEWORKS[0], id: index + 1, name: `Record ${String(index + 1).padStart(2, "0")}`,
    is_active: true, code: `FW-${index + 1}`,
  }));
}

function displayedRecordNames() {
  return within(screen.getByRole("table")).getAllByRole("rowheader").map((cell) => cell.textContent);
}

describe("FrameworksSection compact table", () => {
  it("uses semantic headers and preserves keyboard sorting in the adaptive table", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: tableRecords(2) });
    const user = userEvent.setup();
    render(<FrameworksSection />);
    const table = await screen.findByRole("table");
    expect(within(table).getAllByRole("columnheader").map((cell) => cell.textContent?.replace(/[↑↓↕]/g, ""))).toEqual(["Curriculum name","Code","Status","Actions"]);
    expect(within(table).getAllByRole("rowheader")).toHaveLength(2);
    const region = screen.getByRole("region", { name: "Curriculum Programs table" });
    expect(region).not.toHaveAttribute("tabindex");
    expect(region).toHaveClass("adaptive-records", "max-w-full");
    expect(table).toHaveClass("table-fixed");
    const sort = screen.getByRole("button", { name: "Sort by Curriculum name" });
    sort.focus();
    expect(sort).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.getByLabelText("Sort curriculum programs")).toHaveValue("name:desc");
    expect(screen.getByRole("button", { name: "Sort by Curriculum name" }).closest("th")).toHaveAttribute("aria-sort", "descending");
  });

  it("paginates all 23 returned records without fetching or truncating the data", async () => {
    const data = tableRecords(23);
    data.forEach(Object.freeze);
    Object.freeze(data);
    mockLoad.mockResolvedValue({ ok: true, status: 200, data });
    const user = userEvent.setup();
    render(<FrameworksSection />);
    await screen.findByRole("table");
    expect(displayedRecordNames()).toEqual(data.slice(0, 10).map((record) => record.name));
    expect(screen.getByRole("status")).toHaveTextContent("10 curriculum programs shown");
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

  it.each([["name:asc",["Alpha","Beta","Gamma"]],["name:desc",["Gamma","Beta","Alpha"]],["code:asc",["Alpha","Beta","Gamma"]],["code:desc",["Gamma","Beta","Alpha"]],["status:asc",["Gamma","Beta","Alpha"]],["status:desc",["Alpha","Gamma","Beta"]]] as const)("sorts the full returned data using %s without mutating it", async (sort, expected) => {
    const data = [
      { ...FRAMEWORKS[0], id: 10, name: "Beta", is_active: true, code: "B" },
      { ...FRAMEWORKS[0], id: 2, name: "Alpha", is_active: false, code: "A" },
      { ...FRAMEWORKS[0], id: 3, name: "Gamma", is_active: true, code: "C" },
    ];
    data.forEach(Object.freeze);
    Object.freeze(data);
    mockLoad.mockResolvedValue({ ok: true, status: 200, data });
    const user = userEvent.setup();
    render(<FrameworksSection />);
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Sort curriculum programs"), sort);
    expect(displayedRecordNames()).toEqual(expected);
    expect(data.map((record) => record.id)).toEqual([10, 2, 3]);
    expect(mockLoad).toHaveBeenCalledTimes(1);
  });

  it.each(["status:asc", "status:desc"])("uses ascending numeric ID ties for %s", async (sort) => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: [
      { ...FRAMEWORKS[0], id: 10, name: "First input", is_active: true },
      { ...FRAMEWORKS[0], id: 2, name: "Second input", is_active: true },
    ] });
    const user = userEvent.setup();
    render(<FrameworksSection />);
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Sort curriculum programs"), sort);
    expect(displayedRecordNames()).toEqual(["Second input", "First input"]);
  });

  it("sorts before pagination, combines search, and resets to page one", async () => {
    const data = tableRecords(23);
    mockLoad.mockResolvedValue({ ok: true, status: 200, data });
    const user = userEvent.setup();
    render(<FrameworksSection />);
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Sort curriculum programs"), "name:desc");
    expect(displayedRecordNames()[0]).toBe("Record 23");
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(displayedRecordNames()[0]).toBe("Record 13");
    await user.type(screen.getByLabelText("Search curriculum programs"), "Record 02");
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
    render(<FrameworksSection />);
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
    render(<FrameworksSection />);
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
    const view = render(<FrameworksSection />);
    const signal = mockLoad.mock.calls[0][1]!;
    expect(signal.aborted).toBe(false);
    view.unmount();
    expect(signal.aborted).toBe(true);
  });
});


describe("FrameworksSection", () => {
  it("shows a loading state before data resolves", () => {
    mockLoad.mockReturnValue(new Promise(() => {}));
    render(<FrameworksSection />);
    expect(screen.getByText("Loading curriculum programs.")).toBeInTheDocument();
  });

  it("renders compact semantic framework records with code, name, and actions", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: FRAMEWORKS });
    render(<FrameworksSection />);

    const name = await screen.findByText("Framework Alpha");
    const row = name.closest("tr")!;
    expect(within(row!).getByRole("rowheader")).toBeInTheDocument();
    expect(within(row).getByText("FW-A")).toBeInTheDocument();
    expect(
      within(row).getByRole("group", {
        name: "Actions for FW-A Framework Alpha",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Framework Beta")).toBeInTheDocument();
    expect(screen.getByText("FW-B")).toBeInTheDocument();
  });

  it("renders readable Active/Inactive states", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: FRAMEWORKS });
    render(<FrameworksSection />);

    await screen.findByText("Framework Alpha");
    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.getByText("Inactive")).toBeInTheDocument();
  });

  it("searches by code", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: FRAMEWORKS });
    const user = userEvent.setup();
    render(<FrameworksSection />);
    await screen.findByText("Framework Alpha");

    await user.type(screen.getByLabelText("Search curriculum programs"), "FW-B");

    expect(screen.queryByText("Framework Alpha")).not.toBeInTheDocument();
    expect(screen.getByText("Framework Beta")).toBeInTheDocument();
  });

  it("searches by name", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: FRAMEWORKS });
    const user = userEvent.setup();
    render(<FrameworksSection />);
    await screen.findByText("Framework Alpha");

    await user.type(screen.getByLabelText("Search curriculum programs"), "Beta");

    expect(screen.queryByText("Framework Alpha")).not.toBeInTheDocument();
    expect(screen.getByText("Framework Beta")).toBeInTheDocument();
  });

  it("requests active-only data by default and re-requests on include-inactive", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: FRAMEWORKS });
    const user = userEvent.setup();
    render(<FrameworksSection />);

    await waitFor(() => expect(mockLoad).toHaveBeenCalledTimes(1));
    expect(mockLoad.mock.calls[0][0]).toEqual({ includeInactive: false });

    await user.click(
      screen.getByRole("checkbox", { name: /include inactive records/i }),
    );
    await waitFor(() => expect(mockLoad).toHaveBeenCalledTimes(2));
    expect(mockLoad.mock.calls[1][0]).toEqual({ includeInactive: true });
  });

  it("shows an empty state, and no hard-coded framework appears, when the API returns nothing", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: [] });
    render(<FrameworksSection />);

    expect(
      await screen.findByText("No curriculum programs have been configured yet."),
    ).toBeInTheDocument();
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
  });

  it("shows an error state and supports retry", async () => {
    mockLoad.mockResolvedValueOnce({ ok: false, status: 403 });
    mockLoad.mockResolvedValueOnce({ ok: true, status: 200, data: FRAMEWORKS });
    const user = userEvent.setup();
    render(<FrameworksSection />);

    expect(
      await screen.findByText(
        "Curriculum configuration is available only to administrators.",
      ),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByText("Framework Alpha")).toBeInTheDocument();
    expect(mockLoad).toHaveBeenCalledTimes(2);
  });

  it("does not show Delete for an active framework", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: FRAMEWORKS });
    render(<FrameworksSection />);
    const activeRow = (await screen.findByText("Framework Alpha")).closest("tr")!;

    expect(
      within(activeRow).queryByRole("button", { name: /delete/i }),
    ).not.toBeInTheDocument();
  });

  it("shows Delete for an inactive framework", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: FRAMEWORKS });
    render(<FrameworksSection />);
    const inactiveRow = (await screen.findByText("Framework Beta")).closest("tr")!;

    expect(
      within(inactiveRow).getByRole("button", { name: /delete/i }),
    ).toBeInTheDocument();
  });

  it("opens the deletion dialog for the clicked framework and previews with the correct id and an AbortSignal", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: FRAMEWORKS });
    mockPreviewDeletion.mockResolvedValue({
      ok: true,
      status: 200,
      data: ALLOWED_DELETION_PREVIEW,
    });
    const user = userEvent.setup();
    render(<FrameworksSection />);
    const inactiveRow = (await screen.findByText("Framework Beta")).closest("tr")!;

    await user.click(
      within(inactiveRow).getByRole("button", { name: /delete/i }),
    );

    const dialog = await screen.findByRole("dialog", {
      name: /permanently delete curriculum program/i,
    });
    expect(within(dialog).getByText(/FW-B — Framework Beta/)).toBeInTheDocument();
    await waitFor(() => expect(mockPreviewDeletion).toHaveBeenCalledTimes(1));
    expect(mockPreviewDeletion.mock.calls[0][0]).toBe(2);
    expect(mockPreviewDeletion.mock.calls[0][1]).toBeInstanceOf(AbortSignal);
  });

  it("prevents deletion when the preview reports dependent subjects by grade", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: FRAMEWORKS });
    mockPreviewDeletion.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        ...ALLOWED_DELETION_PREVIEW,
        has_blockers: true,
        blocker_count: 3,
        can_delete: false,
        dependencies: [
          {
            code: "curriculum_subject_offerings",
            label: "Curriculum offerings",
            count: 3,
          },
        ],
      },
    });
    const user = userEvent.setup();
    render(<FrameworksSection />);
    const inactiveRow = (await screen.findByText("Framework Beta")).closest("tr")!;
    await user.click(
      within(inactiveRow).getByRole("button", { name: /delete/i }),
    );

    const dialog = await screen.findByRole("dialog");
    expect(
      await within(dialog).findByText("Subjects by Grade (3)"),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: /permanently delete/i }),
    ).toBeDisabled();
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("deletes the framework, refreshes the list, and shows a success banner", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: FRAMEWORKS });
    mockPreviewDeletion.mockResolvedValue({
      ok: true,
      status: 200,
      data: ALLOWED_DELETION_PREVIEW,
    });
    mockDelete.mockResolvedValue({ ok: true, status: 204 });
    const user = userEvent.setup();
    render(<FrameworksSection />);
    await waitFor(() => expect(mockLoad).toHaveBeenCalledTimes(1));
    const inactiveRow = (await screen.findByText("Framework Beta")).closest("tr")!;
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
      await screen.findByText("Curriculum program deleted permanently."),
    ).toBeInTheDocument();
    await waitFor(() => expect(mockLoad).toHaveBeenCalledTimes(2));
  });

  it("keeps the framework visible when deletion fails", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: FRAMEWORKS });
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
        detail:
          "We could not delete the curriculum program. Please try again.",
        blocker_count: null,
        dependencies: [],
      },
    });
    const user = userEvent.setup();
    render(<FrameworksSection />);
    const inactiveRow = (await screen.findByText("Framework Beta")).closest("tr")!;
    await user.click(
      within(inactiveRow).getByRole("button", { name: /delete/i }),
    );

    const dialog = await screen.findByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: /permanently delete/i }),
    );

    await screen.findByText(
      "We could not delete the curriculum program. Please try again.",
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Framework Beta")).toBeInTheDocument();
    expect(mockLoad).toHaveBeenCalledTimes(1);
  });

  it("shows an Add curriculum program action and opens the create form", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: FRAMEWORKS });
    const user = userEvent.setup();
    render(<FrameworksSection />);

    const addButton = await screen.findByRole("button", {
      name: /add curriculum program/i,
    });
    await user.click(addButton);

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Add curriculum program")).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^code/i)).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^name/i)).toBeInTheDocument();
  });

  it("creates a framework and refreshes the list on success", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: FRAMEWORKS });
    mockCreate.mockResolvedValue({
      ok: true,
      status: 201,
      data: { id: 3, code: "FW-C", name: "Framework Gamma", is_active: true },
    });
    const user = userEvent.setup();
    render(<FrameworksSection />);
    await waitFor(() => expect(mockLoad).toHaveBeenCalledTimes(1));

    await user.click(
      await screen.findByRole("button", { name: /add curriculum program/i }),
    );
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/^code/i), "FW-C");
    await user.type(within(dialog).getByLabelText(/^name/i), "Framework Gamma");
    await user.click(
      within(dialog).getByRole("button", { name: /create curriculum program/i }),
    );

    await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
    expect(mockCreate.mock.calls[0][0]).toEqual({
      code: "FW-C",
      name: "Framework Gamma",
      is_active: true,
    });
    await waitFor(() => expect(mockLoad).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Curriculum program created.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("requires code and name before submitting", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: FRAMEWORKS });
    const user = userEvent.setup();
    render(<FrameworksSection />);

    await user.click(
      await screen.findByRole("button", { name: /add curriculum program/i }),
    );
    const dialog = await screen.findByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: /create curriculum program/i }),
    );

    expect(within(dialog).getByText("Enter a curriculum program code.")).toBeInTheDocument();
    expect(within(dialog).getByText("Enter a curriculum program name.")).toBeInTheDocument();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("shows backend code and name errors directly under their fields", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: FRAMEWORKS });
    mockCreate.mockResolvedValue({
      ok: false,
      status: 400,
      fieldErrors: {
        code: "A framework with this code already exists.",
        name: "A framework with this name already exists.",
      },
      nonFieldError: null,
    });
    const user = userEvent.setup();
    render(<FrameworksSection />);

    await user.click(
      await screen.findByRole("button", { name: /add curriculum program/i }),
    );
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/^code/i), "FW-A");
    await user.type(within(dialog).getByLabelText(/^name/i), "Framework Alpha");
    await user.click(
      within(dialog).getByRole("button", { name: /create curriculum program/i }),
    );

    expect(
      await within(dialog).findByText(
        "A framework with this code already exists.",
      ),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText("A framework with this name already exists."),
    ).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^code/i)).toHaveAttribute(
      "aria-describedby",
      "framework-code-error",
    );
  });

  it("preloads code, name, and status in the edit form and patches only changed fields", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: FRAMEWORKS });
    mockUpdate.mockResolvedValue({
      ok: true,
      status: 200,
      data: { ...FRAMEWORKS[0], name: "Framework Alpha Renamed" },
    });
    const user = userEvent.setup();
    render(<FrameworksSection />);
    await screen.findByText("Framework Alpha");

    const row = screen.getByText("Framework Alpha").closest("tr")!;
    await user.click(within(row).getByRole("button", { name: /edit/i }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText(/^code/i)).toHaveValue("FW-A");
    expect(within(dialog).getByLabelText(/^name/i)).toHaveValue("Framework Alpha");
    expect(within(dialog).getByRole("checkbox", { name: "Active" })).toBeChecked();

    const nameField = within(dialog).getByLabelText(/^name/i);
    await user.clear(nameField);
    await user.type(nameField, "Framework Alpha Renamed");
    await user.click(
      within(dialog).getByRole("button", { name: /save changes/i }),
    );

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));
    expect(mockUpdate.mock.calls[0]).toEqual([
      1,
      { name: "Framework Alpha Renamed" },
      expect.anything(),
    ]);
  });

  it("disables Save when nothing has changed in the edit form", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: FRAMEWORKS });
    const user = userEvent.setup();
    render(<FrameworksSection />);
    await screen.findByText("Framework Alpha");

    const row = screen.getByText("Framework Alpha").closest("tr")!;
    await user.click(within(row).getByRole("button", { name: /edit/i }));
    const dialog = await screen.findByRole("dialog");

    expect(
      within(dialog).getByRole("button", { name: /save changes/i }),
    ).toBeDisabled();
  });

  it("requires confirmation and sends only is_active for activate/deactivate", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: FRAMEWORKS });
    mockUpdate.mockResolvedValue({
      ok: true,
      status: 200,
      data: { ...FRAMEWORKS[0], is_active: false },
    });
    const user = userEvent.setup();
    render(<FrameworksSection />);
    await screen.findByText("Framework Alpha");

    const row = screen.getByText("Framework Alpha").closest("tr")!;
    await user.click(within(row).getByRole("button", { name: /deactivate/i }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/deactivate curriculum program/i)).toBeInTheDocument();

    await user.click(
      within(dialog).getByRole("button", { name: "Deactivate" }),
    );

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));
    expect(mockUpdate.mock.calls[0][0]).toBe(1);
    expect(Object.keys(mockUpdate.mock.calls[0][1])).toEqual(["is_active"]);
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("leaves the visible status badge unchanged when the mutation fails", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: FRAMEWORKS });
    mockUpdate.mockResolvedValue({
      ok: false,
      status: 500,
      fieldErrors: {},
      nonFieldError: null,
    });
    const user = userEvent.setup();
    render(<FrameworksSection />);
    await screen.findByText("Framework Alpha");

    const row = screen.getByText("Framework Alpha").closest("tr")!;
    expect(within(row).getByText("Active")).toBeInTheDocument();

    await user.click(within(row).getByRole("button", { name: /deactivate/i }));
    const dialog = await screen.findByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: "Deactivate" }),
    );

    await within(dialog).findByText(
      "We could not update this curriculum program. Please try again.",
    );
    expect(mockLoad).toHaveBeenCalledTimes(1);
    expect(within(row).getByText("Active")).toBeInTheDocument();
  });

  it("never renders a hard-coded default framework in the create form", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: FRAMEWORKS });
    const user = userEvent.setup();
    render(<FrameworksSection />);

    await user.click(
      await screen.findByRole("button", { name: /add curriculum program/i }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText(/^code/i)).toHaveValue("");
    expect(within(dialog).getByLabelText(/^name/i)).toHaveValue("");
  });
});
