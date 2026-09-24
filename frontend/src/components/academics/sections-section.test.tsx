import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mockLoadSections = vi.fn();

vi.mock("@/lib/academics/client", () => ({
  loadSections: (...args: unknown[]) => mockLoadSections(...args),
}));

vi.mock("@/components/academics/section-form-dialog", () => ({
  SectionFormDialog: ({
    mode,
    onSaved,
  }: {
    mode: "create" | "edit";
    onSaved: (record: typeof SECTION, mode: "create" | "edit") => void;
  }) => (
    <div role="dialog" aria-label={`${mode} Section`}>
      <button type="button" onClick={() => onSaved(SECTION, mode)}>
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

describe("SectionsSection", () => {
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
    const row = (await screen.findByText("Rizal")).closest("li")!;
    expect(row.querySelector("article")).toBeInTheDocument();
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
