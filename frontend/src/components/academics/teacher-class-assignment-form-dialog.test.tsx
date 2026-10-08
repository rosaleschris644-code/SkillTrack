import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockLoadTeachingClasses = vi.fn();
const mockLoadAdminUsers = vi.fn();
const mockCreateAssignment = vi.fn();
const mockUpdateAssignment = vi.fn();

vi.mock("@/lib/academics/client", () => ({
  loadTeachingClasses: (...args: unknown[]) => mockLoadTeachingClasses(...args),
  createTeacherClassAssignment: (...args: unknown[]) =>
    mockCreateAssignment(...args),
  updateTeacherClassAssignment: (...args: unknown[]) =>
    mockUpdateAssignment(...args),
}));

vi.mock("@/lib/accounts/client", () => ({
  loadAdminUsers: (...args: unknown[]) => mockLoadAdminUsers(...args),
}));

import { TeacherClassAssignmentFormDialog } from "@/components/academics/teacher-class-assignment-form-dialog";
import type { TeacherClassAssignmentRecord } from "@/lib/academics/types";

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
      starts_on: "2025-06-01",
      ends_on: "2026-03-31",
      is_active: false,
    },
  },
  subject: { id: 10, name: "Science", is_active: false },
  is_active: false,
};

const ACTIVE_TEACHER = {
  id: 31,
  username: "ada",
  first_name: "Ada",
  last_name: "Lovelace",
  role: "TEACHER",
  is_active: true,
};

const SECOND_TEACHER = {
  ...ACTIVE_TEACHER,
  id: 32,
  username: "grace",
  first_name: "Grace",
  last_name: "Hopper",
};

const INACTIVE_TEACHER = {
  ...ACTIVE_TEACHER,
  id: 30,
  username: "historical",
  first_name: "Historical",
  last_name: "Teacher",
  is_active: false,
};

const ASSIGNMENT: TeacherClassAssignmentRecord = {
  id: 27,
  teaching_class: ACTIVE_CLASS,
  teacher: {
    id: ACTIVE_TEACHER.id,
    username: ACTIVE_TEACHER.username,
    first_name: ACTIVE_TEACHER.first_name,
    last_name: ACTIVE_TEACHER.last_name,
    is_active: true,
  },
  role: "PRIMARY" as const,
  start_date: "2026-06-01",
  end_date: "2027-02-28",
  effective_end_date: "2027-02-28",
  status: "CURRENT" as const,
};

const HISTORICAL_ASSIGNMENT: TeacherClassAssignmentRecord = {
  ...ASSIGNMENT,
  id: 26,
  teaching_class: HISTORICAL_CLASS,
  teacher: {
    id: INACTIVE_TEACHER.id,
    username: INACTIVE_TEACHER.username,
    first_name: INACTIVE_TEACHER.first_name,
    last_name: INACTIVE_TEACHER.last_name,
    is_active: false,
  },
  end_date: null,
  effective_end_date: "2026-03-31",
  status: "ENDED" as const,
};

beforeEach(() => {
  mockLoadTeachingClasses.mockReset();
  mockLoadAdminUsers.mockReset();
  mockCreateAssignment.mockReset();
  mockUpdateAssignment.mockReset();
  mockLoadTeachingClasses.mockResolvedValue({
    ok: true,
    status: 200,
    data: [ACTIVE_CLASS, HISTORICAL_CLASS],
  });
  mockLoadAdminUsers.mockResolvedValue({
    ok: true,
    status: 200,
    data: [ACTIVE_TEACHER, SECOND_TEACHER, INACTIVE_TEACHER],
  });
});

function renderCreate(onSaved = vi.fn()) {
  render(
    <TeacherClassAssignmentFormDialog
      mode="create"
      open
      onOpenChange={vi.fn()}
      onSaved={onSaved}
    />,
  );
}

function renderEdit(assignment = ASSIGNMENT, onSaved = vi.fn()) {
  render(
    <TeacherClassAssignmentFormDialog
      mode="edit"
      open
      assignment={assignment}
      onOpenChange={vi.fn()}
      onSaved={onSaved}
    />,
  );
}

describe("TeacherClassAssignmentFormDialog create mode", () => {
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

  it("loads operational Classes and active Teachers and submits exact values", async () => {
    mockCreateAssignment.mockResolvedValue({
      ok: true,
      status: 201,
      data: ASSIGNMENT,
    });
    const user = userEvent.setup();
    renderCreate();

    const classSelect = await screen.findByLabelText(/^class/i);
    const teacherSelect = screen.getByLabelText(/^teacher/i);
    expect(mockLoadTeachingClasses).toHaveBeenCalledWith(expect.any(AbortSignal));
    expect(mockLoadAdminUsers).toHaveBeenCalledWith(
      { role: "TEACHER", status: "active" },
      expect.any(AbortSignal),
    );
    expect(within(classSelect).getByRole("option", { name: /Mathematics.*Rizal/i })).toBeInTheDocument();
    expect(within(classSelect).queryByRole("option", { name: /Science/i })).not.toBeInTheDocument();
    expect(within(teacherSelect).getByRole("option", { name: /Ada Lovelace.*@ada/i })).toBeInTheDocument();
    expect(within(teacherSelect).queryByRole("option", { name: /historical/i })).not.toBeInTheDocument();
    expect(screen.getByLabelText(/^role/i)).toHaveValue("PRIMARY");

    await user.selectOptions(classSelect, "18");
    await user.selectOptions(teacherSelect, "31");
    await user.type(screen.getByLabelText(/^start date/i), "2026-06-01");
    await user.click(screen.getByRole("button", { name: /create assignment/i }));

    expect(mockCreateAssignment).toHaveBeenCalledWith(
      {
        teaching_class: 18,
        teacher: 31,
        role: "PRIMARY",
        start_date: "2026-06-01",
        end_date: null,
      },
      expect.any(AbortSignal),
    );
  });

  it("reports required Class, Teacher, Role, and Start date fields", async () => {
    const user = userEvent.setup();
    renderCreate();
    await screen.findByLabelText(/^class/i);
    await user.selectOptions(screen.getByLabelText(/^role/i), "");

    await user.click(screen.getByRole("button", { name: /create assignment/i }));

    expect(screen.getByText("Select a Class.")).toBeInTheDocument();
    expect(screen.getByText("Select a Teacher.")).toBeInTheDocument();
    expect(screen.getByText("Select a Role.")).toBeInTheDocument();
    expect(screen.getByText("Enter a Start date.")).toBeInTheDocument();
    expect(mockCreateAssignment).not.toHaveBeenCalled();
  });

  it("renders structured backend errors and preserves entered values", async () => {
    mockCreateAssignment.mockResolvedValue({
      ok: false,
      status: 400,
      fieldErrors: {
        teaching_class: "Select an operational Class.",
        teacher: "Select an active Teacher.",
        role: "Select a valid Role.",
        start_date: "Start date is outside the School Year.",
        end_date: "End date must follow Start date.",
      },
      nonFieldError: "Review the assignment details.",
    });
    const user = userEvent.setup();
    renderCreate();
    const classSelect = await screen.findByLabelText(/^class/i);
    const teacherSelect = screen.getByLabelText(/^teacher/i);
    await user.selectOptions(classSelect, "18");
    await user.selectOptions(teacherSelect, "31");
    await user.type(screen.getByLabelText(/^start date/i), "2026-06-01");
    await user.type(screen.getByLabelText(/^end date/i), "2027-02-28");

    await user.click(screen.getByRole("button", { name: /create assignment/i }));

    expect(await screen.findByText("Review the assignment details.")).toBeInTheDocument();
    expect(screen.getByText("Select an operational Class.")).toBeInTheDocument();
    expect(screen.getByText("Select an active Teacher.")).toBeInTheDocument();
    expect(screen.getByText("Select a valid Role.")).toBeInTheDocument();
    expect(screen.getByText("Start date is outside the School Year.")).toBeInTheDocument();
    expect(screen.getByText("End date must follow Start date.")).toBeInTheDocument();
    expect(classSelect).toHaveValue("18");
    expect(teacherSelect).toHaveValue("31");
    expect(screen.getByLabelText(/^start date/i)).toHaveValue("2026-06-01");
  });

  it("blocks create on lookup failure and retries both lookups", async () => {
    mockLoadTeachingClasses
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, status: 200, data: [ACTIVE_CLASS] });
    const user = userEvent.setup();
    renderCreate();

    expect(await screen.findByText(/could not load Class or Teacher choices/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /create assignment/i })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: /try again/i }));

    await waitFor(() => expect(mockLoadTeachingClasses).toHaveBeenCalledTimes(2));
    expect(mockLoadAdminUsers).toHaveBeenCalledTimes(2);
    expect(screen.getByLabelText(/^class/i)).toBeEnabled();
  });

  it("prevents duplicate submission and disables controls while pending", async () => {
    mockCreateAssignment.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    renderCreate();
    const classSelect = await screen.findByLabelText(/^class/i);
    await user.selectOptions(classSelect, "18");
    await user.selectOptions(screen.getByLabelText(/^teacher/i), "31");
    await user.type(screen.getByLabelText(/^start date/i), "2026-06-01");

    const submit = screen.getByRole("button", { name: /create assignment/i });
    fireEvent.click(submit);
    fireEvent.click(submit);

    expect(mockCreateAssignment).toHaveBeenCalledTimes(1);
    expect(classSelect).toBeDisabled();
    expect(screen.getByLabelText(/^teacher/i)).toBeDisabled();
    expect(screen.getByLabelText(/^role/i)).toBeDisabled();
    expect(screen.getByLabelText(/^start date/i)).toBeDisabled();
    expect(screen.getByRole("button", { name: /cancel/i })).toBeDisabled();
  });
});

describe("TeacherClassAssignmentFormDialog edit mode", () => {
  it("preserves current relationships and disables them until failed lookups retry successfully", async () => {
    mockLoadTeachingClasses
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: [ACTIVE_CLASS, HISTORICAL_CLASS],
      });
    const user = userEvent.setup();
    renderEdit(HISTORICAL_ASSIGNMENT);

    expect(
      await screen.findByText(/could not load Class or Teacher choices/i),
    ).toBeInTheDocument();
    const classSelect = screen.getByLabelText(/^class/i);
    const teacherSelect = screen.getByLabelText(/^teacher/i);
    expect(classSelect).toHaveValue("19");
    expect(
      within(classSelect).getByRole("option", {
        name: /Science.*historical current value/i,
      }),
    ).toBeInTheDocument();
    expect(teacherSelect).toHaveValue("30");
    expect(
      within(teacherSelect).getByRole("option", {
        name: /Historical Teacher.*inactive current value/i,
      }),
    ).toBeInTheDocument();
    expect(classSelect).toBeDisabled();
    expect(teacherSelect).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));
    expect(mockUpdateAssignment).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: /try again/i }));

    await waitFor(() => expect(mockLoadTeachingClasses).toHaveBeenCalledTimes(2));
    expect(mockLoadAdminUsers).toHaveBeenCalledTimes(2);
    expect(classSelect).toBeEnabled();
    expect(teacherSelect).toBeEnabled();
    expect(within(classSelect).getByRole("option", { name: /Mathematics/i })).toBeInTheDocument();
    expect(within(teacherSelect).getByRole("option", { name: /Ada Lovelace/i })).toBeInTheDocument();
  });

  it("preserves fallback historical values and excludes unrelated inactive choices", async () => {
    mockLoadTeachingClasses.mockResolvedValue({
      ok: true,
      status: 200,
      data: [ACTIVE_CLASS],
    });
    mockLoadAdminUsers.mockResolvedValue({
      ok: true,
      status: 200,
      data: [ACTIVE_TEACHER, { ...INACTIVE_TEACHER, id: 40, username: "other" }],
    });
    renderEdit(HISTORICAL_ASSIGNMENT);

    const classSelect = await screen.findByLabelText(/^class/i);
    const teacherSelect = screen.getByLabelText(/^teacher/i);
    expect(classSelect).toHaveValue("19");
    expect(within(classSelect).getByRole("option", { name: /Science.*historical current value/i })).toBeInTheDocument();
    expect(teacherSelect).toHaveValue("30");
    expect(within(teacherSelect).getByRole("option", { name: /Historical Teacher.*inactive current value/i })).toBeInTheDocument();
    expect(within(teacherSelect).queryByRole("option", { name: /@other/i })).not.toBeInTheDocument();
  });

  it("sends only changed fields and sends null when End date is cleared", async () => {
    mockUpdateAssignment.mockResolvedValue({
      ok: true,
      status: 200,
      data: { ...ASSIGNMENT, role: "CO_TEACHER", end_date: null },
    });
    const user = userEvent.setup();
    renderEdit();
    await screen.findByLabelText(/^class/i);

    await user.selectOptions(screen.getByLabelText(/^role/i), "CO_TEACHER");
    await user.clear(screen.getByLabelText(/^end date/i));
    await user.click(screen.getByRole("button", { name: /save changes/i }));

    expect(mockUpdateAssignment).toHaveBeenCalledWith(
      27,
      { role: "CO_TEACHER", end_date: null },
      expect.any(AbortSignal),
    );
  });

  it("keeps Save disabled for an unchanged assignment", async () => {
    renderEdit();
    await screen.findByLabelText(/^class/i);
    expect(screen.getByRole("button", { name: /save changes/i })).toBeDisabled();
    expect(mockUpdateAssignment).not.toHaveBeenCalled();
  });

  it("preserves edited values after a backend coverage error", async () => {
    mockUpdateAssignment.mockResolvedValue({
      ok: false,
      status: 400,
      fieldErrors: {
        teaching_class:
          "This change would leave a co-teacher assignment without coverage.",
      },
      nonFieldError: null,
    });
    const user = userEvent.setup();
    renderEdit();
    await screen.findByLabelText(/^class/i);
    await user.selectOptions(screen.getByLabelText(/^role/i), "CO_TEACHER");

    await user.click(screen.getByRole("button", { name: /save changes/i }));

    expect(
      await screen.findByText(/leave a co-teacher assignment without coverage/i),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^role/i)).toHaveValue("CO_TEACHER");
    expect(screen.getByLabelText(/^class/i)).toHaveValue("18");
  });
});
