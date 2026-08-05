import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/lib/academics/client", () => ({
  loadGradeLevelList: vi.fn(),
}));

import { GradeLevelsSection } from "@/components/academics/sections/grade-levels-section";
import { loadGradeLevelList } from "@/lib/academics/client";

const mockLoad = vi.mocked(loadGradeLevelList);

const GRADE_LEVELS = [
  { id: 1, name: "Level Alpha", position: 1, is_active: true },
  { id: 2, name: "Level Beta", position: 2, is_active: false },
];

beforeEach(() => {
  mockLoad.mockReset();
});

describe("GradeLevelsSection", () => {
  it("shows a loading state before data resolves", () => {
    mockLoad.mockReturnValue(new Promise(() => {}));
    render(<GradeLevelsSection />);
    expect(screen.getByText("Loading grade levels.")).toBeInTheDocument();
  });

  it("renders successful records with name, position, and status", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: GRADE_LEVELS });
    render(<GradeLevelsSection />);

    expect(await screen.findByText("Level Alpha")).toBeInTheDocument();
    expect(screen.getByText("Position 1")).toBeInTheDocument();
    expect(screen.getByText("Level Beta")).toBeInTheDocument();
    expect(screen.getByText("Position 2")).toBeInTheDocument();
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

    await user.type(
      screen.getByLabelText("Search grade levels"),
      "Beta",
    );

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

  it("renders no create, edit, or delete controls", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: GRADE_LEVELS });
    render(<GradeLevelsSection />);
    await screen.findByText("Level Alpha");

    expect(
      screen.queryByRole("button", { name: /add|create|edit|delete|activate|deactivate/i }),
    ).not.toBeInTheDocument();
  });
});
