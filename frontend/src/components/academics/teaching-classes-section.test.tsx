import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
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
    <div role="dialog" aria-label={`${mode} Class`}>
      <p>{teachingClass?.section.name}</p>
      <button type="button" onClick={() => onSaved(ACTIVE_CLASS, mode)}>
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

describe("TeachingClassesSection", () => {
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

    const activeRow = (await screen.findByText("Mathematics")).closest("li")!;
    expect(activeRow.querySelector("article")).toBeInTheDocument();
    expect(within(activeRow).getByText("Rizal")).toBeInTheDocument();
    expect(within(activeRow).getByText("Grade 7")).toBeInTheDocument();
    expect(within(activeRow).getByText("2026-2027")).toBeInTheDocument();
    expect(within(activeRow).getByText("Active")).toBeInTheDocument();

    const historicalRow = screen.getByText("Science").closest("li")!;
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
