import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/lib/academics/client", () => ({
  loadCurriculumFrameworkList: vi.fn(),
  createCurriculumFramework: vi.fn(),
  updateCurriculumFramework: vi.fn(),
}));

import { FrameworksSection } from "@/components/academics/sections/frameworks-section";
import {
  createCurriculumFramework,
  loadCurriculumFrameworkList,
  updateCurriculumFramework,
} from "@/lib/academics/client";

const mockLoad = vi.mocked(loadCurriculumFrameworkList);
const mockCreate = vi.mocked(createCurriculumFramework);
const mockUpdate = vi.mocked(updateCurriculumFramework);

const FRAMEWORKS = [
  { id: 1, code: "FW-A", name: "Framework Alpha", is_active: true },
  { id: 2, code: "FW-B", name: "Framework Beta", is_active: false },
];

beforeEach(() => {
  mockLoad.mockReset();
  mockCreate.mockReset();
  mockUpdate.mockReset();
});

describe("FrameworksSection", () => {
  it("shows a loading state before data resolves", () => {
    mockLoad.mockReturnValue(new Promise(() => {}));
    render(<FrameworksSection />);
    expect(screen.getByText("Loading curriculum frameworks.")).toBeInTheDocument();
  });

  it("renders code and name for each framework", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: FRAMEWORKS });
    render(<FrameworksSection />);

    expect(await screen.findByText("Framework Alpha")).toBeInTheDocument();
    expect(screen.getByText("FW-A")).toBeInTheDocument();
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

    await user.type(screen.getByLabelText("Search frameworks"), "FW-B");

    expect(screen.queryByText("Framework Alpha")).not.toBeInTheDocument();
    expect(screen.getByText("Framework Beta")).toBeInTheDocument();
  });

  it("searches by name", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: FRAMEWORKS });
    const user = userEvent.setup();
    render(<FrameworksSection />);
    await screen.findByText("Framework Alpha");

    await user.type(screen.getByLabelText("Search frameworks"), "Beta");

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
      await screen.findByText("No curriculum frameworks have been configured yet."),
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

  it("renders no permanent-delete control", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: FRAMEWORKS });
    render(<FrameworksSection />);
    await screen.findByText("Framework Alpha");

    expect(
      screen.queryByRole("button", { name: /delete/i }),
    ).not.toBeInTheDocument();
  });

  it("shows an Add framework action and opens the create form", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: FRAMEWORKS });
    const user = userEvent.setup();
    render(<FrameworksSection />);

    const addButton = await screen.findByRole("button", {
      name: /add framework/i,
    });
    await user.click(addButton);

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Add framework")).toBeInTheDocument();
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
      await screen.findByRole("button", { name: /add framework/i }),
    );
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/^code/i), "FW-C");
    await user.type(within(dialog).getByLabelText(/^name/i), "Framework Gamma");
    await user.click(
      within(dialog).getByRole("button", { name: /create framework/i }),
    );

    await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
    expect(mockCreate.mock.calls[0][0]).toEqual({
      code: "FW-C",
      name: "Framework Gamma",
      is_active: true,
    });
    await waitFor(() => expect(mockLoad).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Framework created.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("requires code and name before submitting", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: FRAMEWORKS });
    const user = userEvent.setup();
    render(<FrameworksSection />);

    await user.click(
      await screen.findByRole("button", { name: /add framework/i }),
    );
    const dialog = await screen.findByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: /create framework/i }),
    );

    expect(within(dialog).getByText("Enter a framework code.")).toBeInTheDocument();
    expect(within(dialog).getByText("Enter a framework name.")).toBeInTheDocument();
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
      await screen.findByRole("button", { name: /add framework/i }),
    );
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/^code/i), "FW-A");
    await user.type(within(dialog).getByLabelText(/^name/i), "Framework Alpha");
    await user.click(
      within(dialog).getByRole("button", { name: /create framework/i }),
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

    const row = screen.getByText("Framework Alpha").closest("li")!;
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

    const row = screen.getByText("Framework Alpha").closest("li")!;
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

    const row = screen.getByText("Framework Alpha").closest("li")!;
    await user.click(within(row).getByRole("button", { name: /deactivate/i }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/deactivate framework/i)).toBeInTheDocument();

    await user.click(
      within(dialog).getByRole("button", { name: "Deactivate" }),
    );

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));
    expect(mockUpdate.mock.calls[0][0]).toBe(1);
    expect(Object.keys(mockUpdate.mock.calls[0][1])).toEqual(["is_active"]);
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

    const row = screen.getByText("Framework Alpha").closest("li")!;
    expect(within(row).getByText("Active")).toBeInTheDocument();

    await user.click(within(row).getByRole("button", { name: /deactivate/i }));
    const dialog = await screen.findByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: "Deactivate" }),
    );

    await within(dialog).findByText(
      "We could not update this framework. Please try again.",
    );
    expect(mockLoad).toHaveBeenCalledTimes(1);
    expect(within(row).getByText("Active")).toBeInTheDocument();
  });

  it("never renders a hard-coded default framework in the create form", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: FRAMEWORKS });
    const user = userEvent.setup();
    render(<FrameworksSection />);

    await user.click(
      await screen.findByRole("button", { name: /add framework/i }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText(/^code/i)).toHaveValue("");
    expect(within(dialog).getByLabelText(/^name/i)).toHaveValue("");
  });
});
