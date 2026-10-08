import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mockCreateAcademicYear = vi.fn();
const mockUpdateAcademicYear = vi.fn();

vi.mock("@/lib/academics/client", () => ({
  createAcademicYear: (...args: unknown[]) => mockCreateAcademicYear(...args),
  updateAcademicYear: (...args: unknown[]) => mockUpdateAcademicYear(...args),
}));

import { SchoolYearFormDialog } from "@/components/academics/school-year-form-dialog";
import type { AcademicYearRecord } from "@/lib/academics/types";

type OnSaved = (
  record: AcademicYearRecord,
  mode: "create" | "edit",
) => void;

const SCHOOL_YEAR = {
  id: 5,
  name: "2026-2027",
  starts_on: "2026-06-01",
  ends_on: "2027-03-31",
  is_active: false,
};

beforeEach(() => {
  mockCreateAcademicYear.mockReset();
  mockUpdateAcademicYear.mockReset();
});

function renderCreate(onSaved: OnSaved = vi.fn<OnSaved>()) {
  const onOpenChange = vi.fn();
  render(
    <SchoolYearFormDialog
      mode="create"
      open
      onOpenChange={onOpenChange}
      onSaved={onSaved}
    />,
  );
  return { onOpenChange, onSaved };
}

function CreateDialogHarness({ onSaved }: { onSaved: OnSaved }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open create dialog
      </button>
      <SchoolYearFormDialog
        mode="create"
        open={open}
        onOpenChange={setOpen}
        onSaved={onSaved}
      />
    </>
  );
}

function fillForm(values = SCHOOL_YEAR) {
  fireEvent.change(screen.getByLabelText(/^name/i), {
    target: { value: values.name },
  });
  fireEvent.change(screen.getByLabelText(/start date/i), {
    target: { value: values.starts_on },
  });
  fireEvent.change(screen.getByLabelText(/end date/i), {
    target: { value: values.ends_on },
  });
}

describe("SchoolYearFormDialog", () => {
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

  it("requires metadata and never exposes an active toggle", async () => {
    const user = userEvent.setup();
    renderCreate();

    expect(
      screen.getByText(/remain inactive until you activate it separately/i),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(/^active$/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /create school year/i }));

    expect(screen.getByText("Enter a School Year name.")).toBeInTheDocument();
    expect(screen.getByText("Enter a start date.")).toBeInTheDocument();
    expect(screen.getByText("Enter an end date.")).toBeInTheDocument();
    expect(mockCreateAcademicYear).not.toHaveBeenCalled();
  });

  it("creates with entered metadata and no is_active field", async () => {
    mockCreateAcademicYear.mockResolvedValue({
      ok: true,
      status: 201,
      data: SCHOOL_YEAR,
    });
    const onSaved = vi.fn();
    const user = userEvent.setup();
    renderCreate(onSaved);
    fillForm();

    await user.click(screen.getByRole("button", { name: /create school year/i }));

    await waitFor(() => expect(mockCreateAcademicYear).toHaveBeenCalledTimes(1));
    expect(mockCreateAcademicYear.mock.calls[0][0]).toEqual({
      name: "2026-2027",
      starts_on: "2026-06-01",
      ends_on: "2027-03-31",
    });
    expect(mockCreateAcademicYear.mock.calls[0][0]).not.toHaveProperty(
      "is_active",
    );
    expect(onSaved).toHaveBeenCalledWith(SCHOOL_YEAR, "create");
  });

  it("renders backend date and overlap errors by their fields and preserves values", async () => {
    mockCreateAcademicYear.mockResolvedValue({
      ok: false,
      status: 400,
      fieldErrors: {
        starts_on: "This academic year overlaps another year.",
        ends_on: "The end date must be after the start date.",
      },
      nonFieldError: "The dates conflict with existing school data.",
    });
    const user = userEvent.setup();
    renderCreate();
    fillForm();

    await user.click(screen.getByRole("button", { name: /create school year/i }));

    expect(
      await screen.findByText("This academic year overlaps another year."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("The end date must be after the start date."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("The dates conflict with existing school data."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^name/i)).toHaveValue("2026-2027");
    expect(screen.getByLabelText(/start date/i)).toHaveValue("2026-06-01");
    expect(screen.getByLabelText(/end date/i)).toHaveValue("2027-03-31");
  });

  it("starts a fresh create form after canceling and reopening", async () => {
    mockCreateAcademicYear.mockResolvedValue({
      ok: false,
      status: 400,
      fieldErrors: { name: "A School Year with this name already exists." },
      nonFieldError: "Review the School Year details.",
    });
    const user = userEvent.setup();
    render(<CreateDialogHarness onSaved={vi.fn()} />);

    await user.click(
      screen.getByRole("button", { name: /open create dialog/i }),
    );
    fillForm();
    await user.click(screen.getByRole("button", { name: /create school year/i }));
    expect(
      await screen.findByText("A School Year with this name already exists."),
    ).toBeInTheDocument();
    expect(screen.getByText("Review the School Year details.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /cancel/i }));
    await user.click(
      screen.getByRole("button", { name: /open create dialog/i }),
    );

    expect(screen.getByLabelText(/^name/i)).toHaveValue("");
    expect(screen.getByLabelText(/start date/i)).toHaveValue("");
    expect(screen.getByLabelText(/end date/i)).toHaveValue("");
    expect(
      screen.queryByText("A School Year with this name already exists."),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("Review the School Year details."),
    ).not.toBeInTheDocument();
  });

  it("starts a fresh create form after a successful submission and reopening", async () => {
    mockCreateAcademicYear.mockResolvedValue({
      ok: true,
      status: 201,
      data: SCHOOL_YEAR,
    });
    const onSaved = vi.fn();
    const user = userEvent.setup();
    render(<CreateDialogHarness onSaved={onSaved} />);

    await user.click(
      screen.getByRole("button", { name: /open create dialog/i }),
    );
    fillForm();
    await user.click(screen.getByRole("button", { name: /create school year/i }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    await user.click(
      screen.getByRole("button", { name: /open create dialog/i }),
    );

    expect(screen.getByLabelText(/^name/i)).toHaveValue("");
    expect(screen.getByLabelText(/start date/i)).toHaveValue("");
    expect(screen.getByLabelText(/end date/i)).toHaveValue("");
  });

  it("preloads the current record when editing another School Year", () => {
    const nextSchoolYear = {
      ...SCHOOL_YEAR,
      id: 6,
      name: "2027-2028",
      starts_on: "2027-06-01",
      ends_on: "2028-03-31",
    };
    const { rerender } = render(
      <SchoolYearFormDialog
        key={SCHOOL_YEAR.id}
        mode="edit"
        open
        onOpenChange={vi.fn()}
        academicYear={SCHOOL_YEAR}
        onSaved={vi.fn()}
      />,
    );

    expect(screen.getByLabelText(/^name/i)).toHaveValue("2026-2027");
    expect(screen.getByLabelText(/start date/i)).toHaveValue("2026-06-01");
    expect(screen.getByLabelText(/end date/i)).toHaveValue("2027-03-31");

    rerender(
      <SchoolYearFormDialog
        key={nextSchoolYear.id}
        mode="edit"
        open
        onOpenChange={vi.fn()}
        academicYear={nextSchoolYear}
        onSaved={vi.fn()}
      />,
    );

    expect(screen.getByLabelText(/^name/i)).toHaveValue("2027-2028");
    expect(screen.getByLabelText(/start date/i)).toHaveValue("2027-06-01");
    expect(screen.getByLabelText(/end date/i)).toHaveValue("2028-03-31");
  });

  it("edits only changed metadata and displays edit field errors", async () => {
    mockUpdateAcademicYear.mockResolvedValueOnce({
      ok: false,
      status: 400,
      fieldErrors: { name: "An academic year with this name already exists." },
      nonFieldError: null,
    });
    const user = userEvent.setup();
    render(
      <SchoolYearFormDialog
        mode="edit"
        open
        onOpenChange={vi.fn()}
        academicYear={SCHOOL_YEAR}
        onSaved={vi.fn()}
      />,
    );

    await user.clear(screen.getByLabelText(/^name/i));
    await user.type(screen.getByLabelText(/^name/i), "Existing year");
    await user.click(screen.getByRole("button", { name: /save changes/i }));

    expect(mockUpdateAcademicYear).toHaveBeenCalledWith(
      5,
      { name: "Existing year" },
      expect.any(AbortSignal),
    );
    expect(
      await screen.findByText("An academic year with this name already exists."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^name/i)).toHaveValue("Existing year");
  });

  it("prevents duplicate submission and disables every control while pending", async () => {
    mockCreateAcademicYear.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    renderCreate();
    fillForm();

    const submit = screen.getByRole("button", { name: /create school year/i });
    await user.click(submit);
    await user.click(submit);

    expect(mockCreateAcademicYear).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText(/^name/i)).toBeDisabled();
    expect(screen.getByLabelText(/start date/i)).toBeDisabled();
    expect(screen.getByLabelText(/end date/i)).toBeDisabled();
    expect(screen.getByRole("button", { name: /cancel/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /creating/i })).toBeDisabled();
  });
});
