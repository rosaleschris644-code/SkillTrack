import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockLoadAdminUsers = vi.fn();
const mockLoadSections = vi.fn();
const mockCreateEnrollment = vi.fn();
const mockUpdateEnrollment = vi.fn();

vi.mock("@/lib/accounts/client", () => ({ loadAdminUsers: (...args: unknown[]) => mockLoadAdminUsers(...args) }));
vi.mock("@/lib/academics/client", () => ({
  loadSections: (...args: unknown[]) => mockLoadSections(...args),
  createStudentEnrollment: (...args: unknown[]) => mockCreateEnrollment(...args),
  updateStudentEnrollment: (...args: unknown[]) => mockUpdateEnrollment(...args),
}));

import { StudentEnrollmentFormDialog } from "@/components/academics/student-enrollment-form-dialog";

const ACTIVE_SECTION = {
  id: 12, name: "Rizal",
  academic_year: { id: 4, name: "2026-2027", starts_on: "2026-06-01", ends_on: "2027-03-31", is_active: true },
  grade_level: { id: 7, name: "Grade 7", position: 7, is_active: true },
};
const HISTORICAL_SECTION = { ...ACTIVE_SECTION, id: 13, name: "Historical", academic_year: { ...ACTIVE_SECTION.academic_year, is_active: false } };
const ACTIVE_STUDENT = { id: 32, username: "grace", first_name: "Grace", last_name: "Hopper", role: "STUDENT", is_active: true };
const INACTIVE_STUDENT = { id: 33, username: "past", first_name: "Past", last_name: "Student", role: "STUDENT", is_active: false };
const UNRELATED_INACTIVE_STUDENT = { ...INACTIVE_STUDENT, id: 34, username: "unrelated", first_name: "Unrelated" };
const UNRELATED_HISTORICAL_SECTION = { ...HISTORICAL_SECTION, id: 14, name: "Old Section" };
const ENROLLMENT = {
  id: 41,
  student: { id: 33, username: "past", first_name: "Past", last_name: "Student", is_active: false },
  section: HISTORICAL_SECTION,
  start_date: "2026-06-01",
  end_date: "2026-12-31",
  effective_end_date: "2026-12-31",
  status: "ENDED" as const,
};

beforeEach(() => {
  mockLoadAdminUsers.mockReset().mockResolvedValue({ ok: true, status: 200, data: [ACTIVE_STUDENT, INACTIVE_STUDENT, UNRELATED_INACTIVE_STUDENT] });
  mockLoadSections.mockReset().mockResolvedValue({ ok: true, status: 200, data: [ACTIVE_SECTION, HISTORICAL_SECTION, UNRELATED_HISTORICAL_SECTION] });
  mockCreateEnrollment.mockReset();
  mockUpdateEnrollment.mockReset();
});

function renderCreate(onSaved = vi.fn()) {
  return render(<StudentEnrollmentFormDialog mode="create" open onOpenChange={vi.fn()} onSaved={onSaved} />);
}

function renderEdit(onSaved = vi.fn()) {
  return render(<StudentEnrollmentFormDialog mode="edit" open enrollment={ENROLLMENT} onOpenChange={vi.fn()} onSaved={onSaved} />);
}

describe("StudentEnrollmentFormDialog", () => {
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

  it("loads active Students and Sections and exposes only eligible create choices", async () => {
    renderCreate();
    await screen.findByRole("option", { name: /Grace Hopper/ });
    expect(mockLoadAdminUsers).toHaveBeenCalledWith({ role: "STUDENT", status: "active" }, expect.any(AbortSignal));
    expect(screen.queryByRole("option", { name: /Past Student/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Historical/ })).not.toBeInTheDocument();
  });

  it("requires Student, Section, and Start date", async () => {
    const user = userEvent.setup();
    renderCreate();
    await screen.findByRole("option", { name: /Grace Hopper/ });
    await user.click(screen.getByRole("button", { name: "Enroll student" }));
    expect(screen.getByText("Select a Student.")).toBeInTheDocument();
    expect(screen.getByText("Select a Section.")).toBeInTheDocument();
    expect(screen.getByText("Enter a Start date.")).toBeInTheDocument();
    expect(mockCreateEnrollment).not.toHaveBeenCalled();
  });

  it("submits numeric relationship IDs and a null blank End date once", async () => {
    let resolveMutation!: (value: unknown) => void;
    mockCreateEnrollment.mockReturnValue(new Promise((resolve) => { resolveMutation = resolve; }));
    const user = userEvent.setup();
    renderCreate();
    await user.selectOptions(await screen.findByLabelText(/Student/), "32");
    await user.selectOptions(screen.getByLabelText(/Section/), "12");
    await user.type(screen.getByLabelText(/Start date/), "2026-06-01");
    const save = screen.getByRole("button", { name: "Enroll student" });
    await user.click(save);
    await user.click(save);
    expect(mockCreateEnrollment).toHaveBeenCalledTimes(1);
    expect(mockCreateEnrollment).toHaveBeenCalledWith({ student: 32, section: 12, start_date: "2026-06-01", end_date: null }, expect.any(AbortSignal));
    expect(screen.getByLabelText(/Student/)).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    resolveMutation({ ok: false, status: 400, fieldErrors: {}, nonFieldError: null });
  });

  it("renders structured errors and preserves entered values", async () => {
    mockCreateEnrollment.mockResolvedValue({ ok: false, status: 400, fieldErrors: { student: "Student already has an enrollment.", section: "Section is unavailable.", start_date: "Start date is invalid.", end_date: "End date is invalid." }, nonFieldError: "Enrollment dates overlap." });
    const user = userEvent.setup();
    renderCreate();
    await user.selectOptions(await screen.findByLabelText(/Student/), "32");
    await user.selectOptions(screen.getByLabelText(/Section/), "12");
    await user.type(screen.getByLabelText(/Start date/), "2026-06-01");
    await user.type(screen.getByLabelText(/End date/), "2026-12-31");
    await user.click(screen.getByRole("button", { name: "Enroll student" }));
    expect(await screen.findByText("Student already has an enrollment.")).toBeInTheDocument();
    expect(screen.getByText("Section is unavailable.")).toBeInTheDocument();
    expect(screen.getByText("Start date is invalid.")).toBeInTheDocument();
    expect(screen.getByText("End date is invalid.")).toBeInTheDocument();
    expect(screen.getByText("Enrollment dates overlap.")).toBeInTheDocument();
    expect(screen.getByLabelText(/End date/)).toHaveValue("2026-12-31");
  });

  it("preloads and preserves only current historical relationships", async () => {
    renderEdit();
    expect(await screen.findByRole("option", { name: /Past Student.*Inactive current value/ })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /Historical.*Historical current value/ })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Unrelated/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Old Section/ })).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Start date/)).toHaveValue("2026-06-01");
    expect(screen.getByLabelText(/End date/)).toHaveValue("2026-12-31");
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
  });

  it("sends only changed fields and sends null when End date is cleared", async () => {
    mockUpdateEnrollment.mockResolvedValue({ ok: true, status: 200, data: { ...ENROLLMENT, end_date: null } });
    const user = userEvent.setup();
    renderEdit();
    await screen.findByRole("option", { name: /Grace Hopper/ });
    await user.clear(screen.getByLabelText(/End date/));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(mockUpdateEnrollment).toHaveBeenCalledWith(41, { end_date: null }, expect.any(AbortSignal));
  });

  it("preserves current relationships and date editing when lookups fail, then retries", async () => {
    mockLoadAdminUsers.mockResolvedValueOnce({ ok: false, status: 503 });
    const user = userEvent.setup();
    renderEdit();
    expect(await screen.findByRole("option", { name: /Past Student/ })).toBeInTheDocument();
    expect(screen.getByLabelText(/Student/)).toBeDisabled();
    expect(screen.getByLabelText(/Section/)).toBeDisabled();
    expect(screen.getByLabelText(/Start date/)).toBeEnabled();
    await user.click(screen.getByRole("button", { name: /try again/i }));
    await waitFor(() => expect(screen.getByLabelText(/Student/)).toBeEnabled());
  });
});
