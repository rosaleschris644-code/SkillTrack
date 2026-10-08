import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mockLoadAcademicYearList = vi.fn();
const mockLoadGradeLevelList = vi.fn();
const mockCreateSection = vi.fn();
const mockUpdateSection = vi.fn();

vi.mock("@/lib/academics/client", () => ({
  loadAcademicYearList: (...args: unknown[]) =>
    mockLoadAcademicYearList(...args),
  loadGradeLevelList: (...args: unknown[]) => mockLoadGradeLevelList(...args),
  createSection: (...args: unknown[]) => mockCreateSection(...args),
  updateSection: (...args: unknown[]) => mockUpdateSection(...args),
}));

import { SectionFormDialog } from "@/components/academics/section-form-dialog";

const ACTIVE_YEAR = {
  id: 1,
  name: "2026-2027",
  starts_on: "2026-06-01",
  ends_on: "2027-03-31",
  is_active: true,
};
const INACTIVE_YEAR = {
  id: 2,
  name: "2025-2026",
  starts_on: "2025-06-01",
  ends_on: "2026-03-31",
  is_active: false,
};
const OTHER_INACTIVE_YEAR = {
  ...INACTIVE_YEAR,
  id: 3,
  name: "2024-2025",
};
const ACTIVE_GRADE = {
  id: 7,
  name: "Grade 7",
  position: 7,
  is_active: true,
};
const INACTIVE_GRADE = {
  id: 8,
  name: "Grade 8",
  position: 8,
  is_active: false,
};
const OTHER_INACTIVE_GRADE = {
  ...INACTIVE_GRADE,
  id: 9,
  name: "Grade 9",
  position: 9,
};
const HISTORICAL_SECTION = {
  id: 12,
  name: "Rizal",
  academic_year: INACTIVE_YEAR,
  grade_level: INACTIVE_GRADE,
};

beforeEach(() => {
  mockLoadAcademicYearList.mockReset();
  mockLoadGradeLevelList.mockReset();
  mockCreateSection.mockReset();
  mockUpdateSection.mockReset();
  mockLoadAcademicYearList.mockResolvedValue({
    ok: true,
    status: 200,
    data: [ACTIVE_YEAR, INACTIVE_YEAR, OTHER_INACTIVE_YEAR],
  });
  mockLoadGradeLevelList.mockResolvedValue({
    ok: true,
    status: 200,
    data: [ACTIVE_GRADE, INACTIVE_GRADE, OTHER_INACTIVE_GRADE],
  });
});

function renderCreate(onSaved = vi.fn()) {
  render(
    <SectionFormDialog
      mode="create"
      open
      onOpenChange={vi.fn()}
      onSaved={onSaved}
    />,
  );
}

function renderEdit(onSaved = vi.fn()) {
  render(
    <SectionFormDialog
      mode="edit"
      open
      onOpenChange={vi.fn()}
      section={HISTORICAL_SECTION}
      onSaved={onSaved}
    />,
  );
}

describe("SectionFormDialog create mode", () => {
  it("keeps the form body scrollable between a fixed header and footer", () => {
    renderCreate();

    const dialog = screen.getByRole("dialog");
    const form = dialog.querySelector<HTMLFormElement>("form");
    const body = dialog.querySelector<HTMLElement>('[data-slot="dialog-body"]');
    const footer = dialog.querySelector<HTMLElement>('[data-slot="dialog-footer"]');

    expect(form).toHaveClass("flex", "min-h-0", "flex-1", "flex-col");
    expect(body).toHaveClass("min-h-0", "flex-1", "overflow-y-auto");
    expect(footer).toHaveClass("shrink-0");
    expect(form).toContainElement(body);
    expect(form).toContainElement(footer);
  });

  it("preselects the sole active School Year and validates required fields", async () => {
    const user = userEvent.setup();
    renderCreate();

    expect(await screen.findByLabelText(/^school year/i)).toHaveValue("1");
    expect(screen.getByLabelText(/^school year/i)).not.toHaveTextContent(
      "2025-2026",
    );
    await user.click(screen.getByRole("button", { name: /create section/i }));

    expect(screen.getByText("Enter a Section name.")).toBeInTheDocument();
    expect(screen.getByText("Select a Grade Level.")).toBeInTheDocument();
    expect(mockCreateSection).not.toHaveBeenCalled();
  });

  it("blocks creation when no active School Year is available", async () => {
    mockLoadAcademicYearList.mockResolvedValue({
      ok: true,
      status: 200,
      data: [INACTIVE_YEAR],
    });
    renderCreate();

    expect(
      await screen.findByText(/must activate a School Year before a Section/i),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^school year/i)).toBeDisabled();
    expect(screen.getByRole("button", { name: /create section/i })).toBeDisabled();
  });

  it("blocks creation when no active Grade Level is available", async () => {
    mockLoadGradeLevelList.mockResolvedValue({
      ok: true,
      status: 200,
      data: [INACTIVE_GRADE],
    });
    renderCreate();

    expect(
      await screen.findByText(/configure an active Grade Level before a Section/i),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^grade level/i)).toBeDisabled();
    expect(screen.getByRole("button", { name: /create section/i })).toBeDisabled();
  });

  it("submits numeric active IDs and preserves values with mapped backend errors", async () => {
    mockCreateSection.mockResolvedValue({
      ok: false,
      status: 400,
      fieldErrors: {
        name: "A Section with this name already exists.",
        academic_year: "Select an active academic year.",
        grade_level: "Select an active grade level.",
      },
      nonFieldError: "Review the Section details.",
    });
    const user = userEvent.setup();
    renderCreate();
    await screen.findByLabelText(/^school year/i);

    await user.type(screen.getByLabelText(/^section name/i), "  Rizal  ");
    await user.selectOptions(screen.getByLabelText(/^grade level/i), "7");
    await user.click(screen.getByRole("button", { name: /create section/i }));

    expect(mockCreateSection).toHaveBeenCalledWith(
      { name: "Rizal", academic_year: 1, grade_level: 7 },
      expect.any(AbortSignal),
    );
    expect(
      await screen.findByText("A Section with this name already exists."),
    ).toBeInTheDocument();
    expect(screen.getByText("Select an active academic year.")).toBeInTheDocument();
    expect(screen.getByText("Select an active grade level.")).toBeInTheDocument();
    expect(screen.getByText("Review the Section details.")).toBeInTheDocument();
    expect(screen.getByLabelText(/^section name/i)).toHaveValue("  Rizal  ");
    expect(screen.getByLabelText(/^school year/i)).toHaveValue("1");
    expect(screen.getByLabelText(/^grade level/i)).toHaveValue("7");
  });

  it("prevents duplicate submission and disables controls while pending", async () => {
    mockCreateSection.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    renderCreate();
    await screen.findByLabelText(/^school year/i);
    fireEvent.change(screen.getByLabelText(/^section name/i), {
      target: { value: "Rizal" },
    });
    await user.selectOptions(screen.getByLabelText(/^grade level/i), "7");

    const submit = screen.getByRole("button", { name: /create section/i });
    await user.click(submit);
    await user.click(submit);

    expect(mockCreateSection).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText(/^section name/i)).toBeDisabled();
    expect(screen.getByLabelText(/^school year/i)).toBeDisabled();
    expect(screen.getByLabelText(/^grade level/i)).toBeDisabled();
    expect(screen.getByRole("button", { name: /cancel/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /creating/i })).toBeDisabled();
  });

  it("shows lookup failure, blocks submission, and retries both choices", async () => {
    mockLoadAcademicYearList
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, status: 200, data: [ACTIVE_YEAR] });
    const user = userEvent.setup();
    renderCreate();

    expect(
      await screen.findByText(/could not load School Year or Grade Level choices/i),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /create section/i })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: /try again/i }));

    await waitFor(() => expect(mockLoadAcademicYearList).toHaveBeenCalledTimes(2));
    expect(mockLoadGradeLevelList).toHaveBeenCalledTimes(2);
    expect(await screen.findByLabelText(/^school year/i)).toHaveValue("1");
  });
});

describe("SectionFormDialog edit mode", () => {
  it("preloads and retains only the current inactive parents plus active alternatives", async () => {
    renderEdit();

    expect(await screen.findByLabelText(/^section name/i)).toHaveValue("Rizal");
    const yearSelect = screen.getByLabelText(/^school year/i);
    const gradeSelect = screen.getByLabelText(/^grade level/i);
    expect(yearSelect).toHaveValue("2");
    expect(gradeSelect).toHaveValue("8");
    expect(within(yearSelect).getByRole("option", { name: /2025-2026.*historical/i })).toBeInTheDocument();
    expect(within(yearSelect).getByRole("option", { name: "2026-2027" })).toBeInTheDocument();
    expect(within(yearSelect).queryByRole("option", { name: /2024-2025/i })).not.toBeInTheDocument();
    expect(within(gradeSelect).getByRole("option", { name: /Grade 8.*inactive/i })).toBeInTheDocument();
    expect(within(gradeSelect).getByRole("option", { name: "Grade 7" })).toBeInTheDocument();
    expect(within(gradeSelect).queryByRole("option", { name: /Grade 9/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /save changes/i })).toBeDisabled();
  });

  it("sends a name-only patch without inactive parent IDs", async () => {
    mockUpdateSection.mockResolvedValue({
      ok: true,
      status: 200,
      data: { ...HISTORICAL_SECTION, name: "Mabini" },
    });
    const user = userEvent.setup();
    renderEdit();
    await screen.findByLabelText(/^school year/i);

    await user.clear(screen.getByLabelText(/^section name/i));
    await user.type(screen.getByLabelText(/^section name/i), "Mabini");
    await user.click(screen.getByRole("button", { name: /save changes/i }));

    expect(mockUpdateSection).toHaveBeenCalledWith(
      12,
      { name: "Mabini" },
      expect.any(AbortSignal),
    );
  });

  it("patches only changed active parent fields", async () => {
    mockUpdateSection.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        ...HISTORICAL_SECTION,
        academic_year: ACTIVE_YEAR,
        grade_level: ACTIVE_GRADE,
      },
    });
    const user = userEvent.setup();
    renderEdit();
    await screen.findByLabelText(/^school year/i);

    await user.selectOptions(screen.getByLabelText(/^school year/i), "1");
    await user.selectOptions(screen.getByLabelText(/^grade level/i), "7");
    await user.click(screen.getByRole("button", { name: /save changes/i }));

    expect(mockUpdateSection).toHaveBeenCalledWith(
      12,
      { academic_year: 1, grade_level: 7 },
      expect.any(AbortSignal),
    );
  });
});
