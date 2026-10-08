import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mockLoadSections = vi.fn();
const mockLoadSubjectList = vi.fn();
const mockCreateTeachingClass = vi.fn();
const mockUpdateTeachingClass = vi.fn();

vi.mock("@/lib/academics/client", () => ({
  loadSections: (...args: unknown[]) => mockLoadSections(...args),
  loadSubjectList: (...args: unknown[]) => mockLoadSubjectList(...args),
  createTeachingClass: (...args: unknown[]) =>
    mockCreateTeachingClass(...args),
  updateTeachingClass: (...args: unknown[]) =>
    mockUpdateTeachingClass(...args),
}));

import { TeachingClassFormDialog } from "@/components/academics/teaching-class-form-dialog";

const ACTIVE_YEAR = {
  id: 4,
  name: "2026-2027",
  starts_on: "2026-06-01",
  ends_on: "2027-03-31",
  is_active: true,
};
const INACTIVE_YEAR = {
  ...ACTIVE_YEAR,
  id: 3,
  name: "2025-2026",
  starts_on: "2025-06-01",
  ends_on: "2026-03-31",
  is_active: false,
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
const ACTIVE_SECTION = {
  id: 12,
  name: "Rizal",
  academic_year: ACTIVE_YEAR,
  grade_level: ACTIVE_GRADE,
};
const SECOND_ACTIVE_SECTION = {
  ...ACTIVE_SECTION,
  id: 14,
  name: "Bonifacio",
};
const HISTORICAL_SECTION = {
  id: 13,
  name: "Mabini",
  academic_year: INACTIVE_YEAR,
  grade_level: INACTIVE_GRADE,
};
const OTHER_INACTIVE_SECTION = {
  ...HISTORICAL_SECTION,
  id: 15,
  name: "Luna",
};
const ACTIVE_SUBJECT = {
  id: 9,
  name: "Mathematics",
  parent_subject: null,
  parent_subject_name: null,
  is_active: true,
};
const SECOND_ACTIVE_SUBJECT = {
  ...ACTIVE_SUBJECT,
  id: 11,
  name: "English",
};
const INACTIVE_SUBJECT = {
  ...ACTIVE_SUBJECT,
  id: 10,
  name: "Science",
  is_active: false,
};
const OTHER_INACTIVE_SUBJECT = {
  ...INACTIVE_SUBJECT,
  id: 16,
  name: "History",
};
const ACTIVE_CLASS = {
  id: 18,
  section: ACTIVE_SECTION,
  subject: {
    id: ACTIVE_SUBJECT.id,
    name: ACTIVE_SUBJECT.name,
    is_active: true,
  },
  is_active: true,
};
const HISTORICAL_CLASS = {
  id: 19,
  section: HISTORICAL_SECTION,
  subject: {
    id: INACTIVE_SUBJECT.id,
    name: INACTIVE_SUBJECT.name,
    is_active: false,
  },
  is_active: false,
};
const INACTIVE_OPERATIONAL_CLASS = {
  ...ACTIVE_CLASS,
  id: 20,
  is_active: false,
};

beforeEach(() => {
  mockLoadSections.mockReset();
  mockLoadSubjectList.mockReset();
  mockCreateTeachingClass.mockReset();
  mockUpdateTeachingClass.mockReset();
  mockLoadSections.mockResolvedValue({
    ok: true,
    status: 200,
    data: [
      ACTIVE_SECTION,
      SECOND_ACTIVE_SECTION,
      HISTORICAL_SECTION,
      OTHER_INACTIVE_SECTION,
    ],
  });
  mockLoadSubjectList.mockResolvedValue({
    ok: true,
    status: 200,
    data: [
      ACTIVE_SUBJECT,
      SECOND_ACTIVE_SUBJECT,
      INACTIVE_SUBJECT,
      OTHER_INACTIVE_SUBJECT,
    ],
  });
});

function renderCreate(onSaved = vi.fn()) {
  render(
    <TeachingClassFormDialog
      mode="create"
      open
      onOpenChange={vi.fn()}
      onSaved={onSaved}
    />,
  );
}

function renderEdit(teachingClass = HISTORICAL_CLASS, onSaved = vi.fn()) {
  render(
    <TeachingClassFormDialog
      mode="edit"
      open
      teachingClass={teachingClass}
      onOpenChange={vi.fn()}
      onSaved={onSaved}
    />,
  );
}

describe("TeachingClassFormDialog create mode", () => {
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

  it("offers only operational parents and submits numeric ids active by default", async () => {
    mockCreateTeachingClass.mockResolvedValue({
      ok: true,
      status: 201,
      data: ACTIVE_CLASS,
    });
    const user = userEvent.setup();
    renderCreate();

    const sectionSelect = await screen.findByLabelText(/^section/i);
    const subjectSelect = screen.getByLabelText(/^subject/i);
    expect(mockLoadSections).toHaveBeenCalledWith(expect.any(AbortSignal));
    expect(mockLoadSubjectList).toHaveBeenCalledWith(
      { includeInactive: true },
      expect.any(AbortSignal),
    );
    expect(
      within(sectionSelect).getByRole("option", { name: /Rizal.*Grade 7.*2026-2027/i }),
    ).toBeInTheDocument();
    expect(
      within(sectionSelect).queryByRole("option", { name: /Mabini/i }),
    ).not.toBeInTheDocument();
    expect(
      within(subjectSelect).getByRole("option", { name: "Mathematics" }),
    ).toBeInTheDocument();
    expect(
      within(subjectSelect).queryByRole("option", { name: "Science" }),
    ).not.toBeInTheDocument();

    await user.selectOptions(sectionSelect, "12");
    await user.selectOptions(subjectSelect, "9");
    expect(screen.getByRole("checkbox", { name: "Active" })).toBeChecked();
    await user.click(screen.getByRole("button", { name: /create class/i }));

    expect(mockCreateTeachingClass).toHaveBeenCalledWith(
      { section: 12, subject: 9, is_active: true },
      expect.any(AbortSignal),
    );
  });

  it("blocks creation when no operational Section exists", async () => {
    mockLoadSections.mockResolvedValue({
      ok: true,
      status: 200,
      data: [HISTORICAL_SECTION],
    });
    renderCreate();

    expect(
      await screen.findByText("An operational Section is required."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^section/i)).toBeDisabled();
    expect(screen.getByRole("button", { name: /create class/i })).toBeDisabled();
  });

  it("blocks creation when no active Subject exists", async () => {
    mockLoadSubjectList.mockResolvedValue({
      ok: true,
      status: 200,
      data: [INACTIVE_SUBJECT],
    });
    renderCreate();

    expect(
      await screen.findByText("An active Subject is required."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^subject/i)).toBeDisabled();
    expect(screen.getByRole("button", { name: /create class/i })).toBeDisabled();
  });

  it("renders backend field errors and preserves entered values", async () => {
    mockCreateTeachingClass.mockResolvedValue({
      ok: false,
      status: 400,
      fieldErrors: {
        section: "Select an operational Section.",
        subject: "Select an active Subject.",
        is_active: "Select a valid status.",
      },
      nonFieldError: "Review the Class details.",
    });
    const user = userEvent.setup();
    renderCreate();
    const sectionSelect = await screen.findByLabelText(/^section/i);
    const subjectSelect = screen.getByLabelText(/^subject/i);

    await user.selectOptions(sectionSelect, "12");
    await user.selectOptions(subjectSelect, "9");
    await user.click(screen.getByRole("checkbox", { name: "Active" }));
    await user.click(screen.getByRole("button", { name: /create class/i }));

    expect(await screen.findByText("Review the Class details.")).toBeInTheDocument();
    expect(screen.getByText("Select an operational Section.")).toBeInTheDocument();
    expect(screen.getByText("Select an active Subject.")).toBeInTheDocument();
    expect(screen.getByText("Select a valid status.")).toBeInTheDocument();
    expect(sectionSelect).toHaveValue("12");
    expect(subjectSelect).toHaveValue("9");
    expect(screen.getByRole("checkbox", { name: "Active" })).not.toBeChecked();
    await waitFor(() =>
      expect(screen.getByText("Review the Class details.").closest("[role=alert]")).toHaveFocus(),
    );
  });

  it("prevents duplicate submission and disables controls while pending", async () => {
    mockCreateTeachingClass.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    renderCreate();
    const sectionSelect = await screen.findByLabelText(/^section/i);
    const subjectSelect = screen.getByLabelText(/^subject/i);
    await user.selectOptions(sectionSelect, "12");
    await user.selectOptions(subjectSelect, "9");

    const submit = screen.getByRole("button", { name: /create class/i });
    fireEvent.click(submit);
    fireEvent.click(submit);

    expect(mockCreateTeachingClass).toHaveBeenCalledTimes(1);
    expect(sectionSelect).toBeDisabled();
    expect(subjectSelect).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Active" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(screen.getByRole("button", { name: /cancel/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Close" })).toBeDisabled();
    expect(screen.getByRole("button", { name: /creating/i })).toBeDisabled();
  });

  it("blocks on lookup failure and retries both lookups", async () => {
    mockLoadSections
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: [ACTIVE_SECTION],
      });
    const user = userEvent.setup();
    renderCreate();

    expect(
      await screen.findByText(/could not load Section or Subject choices/i),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /create class/i })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: /try again/i }));

    await waitFor(() => expect(mockLoadSections).toHaveBeenCalledTimes(2));
    expect(mockLoadSubjectList).toHaveBeenCalledTimes(2);
    expect(screen.getByLabelText(/^section/i)).toBeEnabled();
  });
});

describe("TeachingClassFormDialog edit mode", () => {
  it("preloads current historical parents and excludes other inactive options", async () => {
    renderEdit();

    const sectionSelect = await screen.findByLabelText(/^section/i);
    const subjectSelect = screen.getByLabelText(/^subject/i);
    expect(sectionSelect).toHaveValue("13");
    expect(subjectSelect).toHaveValue("10");
    expect(
      within(sectionSelect).getByRole("option", { name: /Mabini.*historical current/i }),
    ).toBeInTheDocument();
    expect(
      within(sectionSelect).queryByRole("option", { name: /Luna/i }),
    ).not.toBeInTheDocument();
    expect(
      within(subjectSelect).getByRole("option", { name: /Science.*inactive current/i }),
    ).toBeInTheDocument();
    expect(
      within(subjectSelect).queryByRole("option", { name: /History/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Active" })).not.toBeChecked();
    expect(screen.getByRole("button", { name: /save changes/i })).toBeDisabled();
  });

  it("sends only a status change", async () => {
    mockUpdateTeachingClass.mockResolvedValue({
      ok: true,
      status: 200,
      data: ACTIVE_CLASS,
    });
    const user = userEvent.setup();
    renderEdit(INACTIVE_OPERATIONAL_CLASS);
    await screen.findByLabelText(/^section/i);

    await user.click(screen.getByRole("checkbox", { name: "Active" }));
    await user.click(screen.getByRole("button", { name: /save changes/i }));

    expect(mockUpdateTeachingClass).toHaveBeenCalledWith(
      20,
      { is_active: true },
      expect.any(AbortSignal),
    );
  });

  it("blocks a Section change while the current Subject is inactive", async () => {
    const user = userEvent.setup();
    renderEdit();
    const sectionSelect = await screen.findByLabelText(/^section/i);

    await user.selectOptions(sectionSelect, "12");

    expect(
      screen.getByText(
        "Changing this Class relationship requires an active Subject.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /save changes/i })).toBeDisabled();
    expect(mockUpdateTeachingClass).not.toHaveBeenCalled();
  });

  it("blocks a Subject change while the current Section is non-operational", async () => {
    const user = userEvent.setup();
    renderEdit();
    const subjectSelect = await screen.findByLabelText(/^subject/i);

    await user.selectOptions(subjectSelect, "9");

    expect(
      screen.getByText(
        "Changing this Class relationship requires an operational Section.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /save changes/i })).toBeDisabled();
    expect(mockUpdateTeachingClass).not.toHaveBeenCalled();
  });

  it("allows an identity change when both resulting parents are operational", async () => {
    mockUpdateTeachingClass.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        ...HISTORICAL_CLASS,
        section: ACTIVE_SECTION,
        subject: { id: 9, name: "Mathematics", is_active: true },
      },
    });
    const user = userEvent.setup();
    renderEdit();
    const sectionSelect = await screen.findByLabelText(/^section/i);
    const subjectSelect = screen.getByLabelText(/^subject/i);

    await user.selectOptions(sectionSelect, "12");
    await user.selectOptions(subjectSelect, "9");
    await user.click(screen.getByRole("button", { name: /save changes/i }));

    expect(mockUpdateTeachingClass).toHaveBeenCalledWith(
      19,
      { section: 12, subject: 9 },
      expect.any(AbortSignal),
    );
  });

  it("blocks reactivation when the current Section is not operational", async () => {
    const classWithActiveSubject = {
      ...HISTORICAL_CLASS,
      subject: ACTIVE_CLASS.subject,
    };
    const user = userEvent.setup();
    renderEdit(classWithActiveSubject);
    await screen.findByLabelText(/^section/i);

    await user.click(screen.getByRole("checkbox", { name: "Active" }));

    expect(
      screen.getByText("This Section is not operational."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /save changes/i })).toBeDisabled();
    expect(mockUpdateTeachingClass).not.toHaveBeenCalled();
  });

  it("blocks reactivation when the current Subject is inactive", async () => {
    const classWithOperationalSection = {
      ...HISTORICAL_CLASS,
      section: ACTIVE_SECTION,
    };
    const user = userEvent.setup();
    renderEdit(classWithOperationalSection);
    await screen.findByLabelText(/^section/i);

    await user.click(screen.getByRole("checkbox", { name: "Active" }));

    expect(screen.getByText("This Subject is inactive.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /save changes/i })).toBeDisabled();
    expect(mockUpdateTeachingClass).not.toHaveBeenCalled();
  });

  it("allows reactivation after operational parents are selected", async () => {
    mockUpdateTeachingClass.mockResolvedValue({
      ok: true,
      status: 200,
      data: ACTIVE_CLASS,
    });
    const user = userEvent.setup();
    renderEdit();
    const sectionSelect = await screen.findByLabelText(/^section/i);
    const subjectSelect = screen.getByLabelText(/^subject/i);

    await user.selectOptions(sectionSelect, "12");
    await user.selectOptions(subjectSelect, "9");
    await user.click(screen.getByRole("checkbox", { name: "Active" }));
    await user.click(screen.getByRole("button", { name: /save changes/i }));

    expect(mockUpdateTeachingClass).toHaveBeenCalledWith(
      19,
      { section: 12, subject: 9, is_active: true },
      expect.any(AbortSignal),
    );
  });
});
