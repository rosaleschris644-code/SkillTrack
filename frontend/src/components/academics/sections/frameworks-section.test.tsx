import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/lib/academics/client", () => ({
  loadCurriculumFrameworkList: vi.fn(),
}));

import { FrameworksSection } from "@/components/academics/sections/frameworks-section";
import { loadCurriculumFrameworkList } from "@/lib/academics/client";

const mockLoad = vi.mocked(loadCurriculumFrameworkList);

const FRAMEWORKS = [
  { id: 1, code: "FW-A", name: "Framework Alpha", is_active: true },
  { id: 2, code: "FW-B", name: "Framework Beta", is_active: false },
];

beforeEach(() => {
  mockLoad.mockReset();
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

  it("renders no create, edit, or delete controls", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: FRAMEWORKS });
    render(<FrameworksSection />);
    await screen.findByText("Framework Alpha");

    expect(
      screen.queryByRole("button", {
        name: /add|create|edit|delete|activate|deactivate/i,
      }),
    ).not.toBeInTheDocument();
  });
});
