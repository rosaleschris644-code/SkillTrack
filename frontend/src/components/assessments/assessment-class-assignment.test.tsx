import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ classes: vi.fn(), assignClasses: vi.fn(), assignments: vi.fn(), metadata: vi.fn(),
  roster: vi.fn(), assignStudent: vi.fn(), unassign: vi.fn(), retake: vi.fn() }));
vi.mock("@/lib/academics/client", () => ({
  loadTeacherMyClasses: (...args: unknown[]) => mocks.classes(...args),
  loadTeacherClassRoster: (...args: unknown[]) => mocks.roster(...args),
}));
vi.mock("@/lib/assessments/client", async (original) => ({ ...await original<typeof import("@/lib/assessments/client")>(),
  assignClassesToAssessment: (...args: unknown[]) => mocks.assignClasses(...args), loadTeacherAssignments: (...args: unknown[]) => mocks.assignments(...args),
  loadAssignableAssessments: (...args: unknown[]) => mocks.metadata(...args), assignStudentToAssessment: (...args: unknown[]) => mocks.assignStudent(...args),
  unassignStudentFromAssessment: (...args: unknown[]) => mocks.unassign(...args), grantAssessmentRetake: (...args: unknown[]) => mocks.retake(...args),
}));
import { AssignClassesForm } from "./assign-classes-form";
import { AssessmentAssignmentDetailPage } from "./assessment-assignment-detail-page";
import type { TeacherMyClass } from "@/lib/academics/types";

function item(id = 12, name = "Rizal"): TeacherMyClass { return { id,
  academic_year: { id: 1, name: "2026–2027", starts_on: "2026-06-01", ends_on: "2027-03-31" },
  section: { id, name }, grade_level: { id: 7, name: "Grade 7" }, subject: { id: 1, name: "Mathematics" },
  teacher_assignment: { id, role: "PRIMARY", start_date: "2026-06-01", effective_end_date: "2027-03-31", status: "CURRENT" }, roster_available: true,
}; }
function page(results = [item()], number = 1, total = results.length) {
  return { ok: true, status: 200, data: { as_of: "2026-10-13", page: number, page_size: 50, total, results } };
}
const assignment = { id: 21, student_id: 31, student_username: "student-one", student_first_name: "Student", student_last_name: "One",
  available_from: null, due_at: null, assigned_at: "2026-10-13T00:00:00Z", is_submitted: false, has_submission_history: false,
  current_attempt_number: 1, current_attempt_status: "READY", can_grant_retake: false };
function form(props: Partial<React.ComponentProps<typeof AssignClassesForm>> = {}) {
  const onAssign = vi.fn();
  const view = render(<AssignClassesForm assignmentDisabled={false} disabledReason="Status not confirmed." controlsDisabled={false} isSubmitting={false} onAssign={onAssign} {...props} />);
  return { ...view, onAssign };
}
async function selectRizal() { fireEvent.click(await screen.findByRole("checkbox", { name: /^(?!Allow Late Submissions).*Rizal/ })); }
async function openClasses() {
  fireEvent.click(await screen.findByRole("button", { name: "Assign Students" }));
  await selectRizal();
}
function customize(name = "Rizal") {
  fireEvent.click(screen.getByRole("button", { name: "Customize schedule for " + name }));
}
function prepare() { fireEvent.click(screen.getByRole("button", { name: "Assign selected classes" })); }
function confirm() { fireEvent.click(screen.getByRole("button", { name: "Confirm class assignment" })); }
beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset());
  mocks.classes.mockResolvedValue(page());
  mocks.assignments.mockResolvedValue({ ok: true, status: 200, data: [assignment] });
  mocks.metadata.mockResolvedValue({ ok: true, status: 200, data: [{ id: 7, title: "Published quiz", subject: "Mathematics", assigned_student_count: 1 }] });
  mocks.roster.mockResolvedValue({ ok: true, status: 200, data: { page: 1, page_size: 25, total: 1,
    teaching_class: item(), results: [{ id: 32, username: "student-two", first_name: "Student", last_name: "Two" }] } });
  mocks.assignClasses.mockResolvedValue({ ok: true, status: 201, data: { assessment_id: 7, roster_reference_date: "2026-10-13", class_assignments_created: 1, student_assignments_created: 2, classes: [{ class_assignment_id: 3, teaching_class_id: 12, recipient_count: 2, available_from: null, due_at: null }] } });
  mocks.assignStudent.mockResolvedValue({ ok: true, status: 201, data: assignment });
  mocks.unassign.mockResolvedValue({ ok: true, status: 204 });
});

describe("class selector and schedules", () => {
  it("sends late-submission opt-in only for the selected class", async () => {
    const { onAssign } = form(); await selectRizal();
    customize();
    const checkbox = screen.getByRole("checkbox", { name: "Allow Late Submissions — Rizal" });
    expect(checkbox).not.toBeChecked();
    fireEvent.click(checkbox); prepare(); confirm();
    expect(onAssign).toHaveBeenCalledWith({ classes: [{ teaching_class_id: 12,
      available_from: null, due_at: null, allow_late_submissions: true }] });
  });
  it("cannot prepare confirmation during unresolved class pagination", async () => {
    let resolve!: (value: ReturnType<typeof page>) => void;
    mocks.classes.mockResolvedValueOnce(page([item()], 1, 51))
      .mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
    const { onAssign } = form(); await selectRizal();
    customize();
    fireEvent.change(screen.getByLabelText("Deadline — Rizal (optional)"), { target: { value: "2026-10-16T09:00" } });
    prepare();
    fireEvent.click(screen.getByRole("button", { name: "Next classes" }));
    const trigger = screen.getByRole("button", { name: "Assign selected classes" });
    expect(trigger).toBeDisabled();
    fireEvent.submit(trigger.closest("form")!);
    expect(screen.queryByRole("group", { name: "Confirm class assignment" })).not.toBeInTheDocument();
    await act(async () => resolve(page([{ ...item(), roster_available: false }], 2, 51)));
    prepare(); expect(screen.getByRole("alert")).toHaveTextContent("This class is currently unavailable.");
    expect(screen.getByLabelText("Deadline — Rizal (optional)")).toHaveValue("2026-10-16T09:00");
    expect(onAssign).not.toHaveBeenCalled();
  });
  it("invalidates an open confirmation after renewed metadata and never assigns a reduced subset", async () => {
    const props = { assignmentDisabled: false, disabledReason: "Checking status.", controlsDisabled: false, isSubmitting: false, onAssign: vi.fn() };
    mocks.classes.mockResolvedValueOnce(page([item(), item(13, "Bonifacio")]));
    const view = render(<AssignClassesForm {...props} />); await selectRizal();
    fireEvent.click(screen.getByRole("checkbox", { name: /^(?!Allow Late Submissions).*Bonifacio/ }));
    customize();
    fireEvent.change(screen.getByLabelText("Deadline — Rizal (optional)"), { target: { value: "2026-10-16T09:00" } }); prepare();
    let resolve!: (value: ReturnType<typeof page>) => void;
    mocks.classes.mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
    view.rerender(<AssignClassesForm {...props} assignmentDisabled />);
    view.rerender(<AssignClassesForm {...props} />);
    await act(async () => resolve(page([{ ...item(), teacher_assignment: { ...item().teacher_assignment, status: "UPCOMING" }, roster_available: false }, item(13, "Bonifacio")])));
    expect(screen.queryByRole("group", { name: "Confirm class assignment" })).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /^(?!Allow Late Submissions).*Rizal/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /^(?!Allow Late Submissions).*Rizal/ })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: /^(?!Allow Late Submissions).*Bonifacio/ })).toBeChecked();
    prepare(); expect(screen.getByRole("alert")).toHaveTextContent("This class is currently unavailable.");
    expect(screen.getByLabelText("Deadline — Rizal (optional)")).toHaveValue("2026-10-16T09:00");
    expect(props.onAssign).not.toHaveBeenCalled();
  });
  it("rejects dispatch through a confirmation retained during an unresolved metadata reload", async () => {
    const props = { assignmentDisabled: false, disabledReason: "Checking status.", controlsDisabled: false, isSubmitting: false, onAssign: vi.fn() };
    const view = render(<AssignClassesForm {...props} />); await selectRizal(); prepare();
    let resolve!: (value: ReturnType<typeof page>) => void;
    mocks.classes.mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
    view.rerender(<AssignClassesForm {...props} assignmentDisabled />);
    view.rerender(<AssignClassesForm {...props} />);
    confirm();
    expect(props.onAssign).not.toHaveBeenCalled();
    expect(screen.queryByRole("group", { name: "Confirm class assignment" })).not.toBeInTheDocument();
    await act(async () => resolve(page()));
    expect(screen.queryByRole("group", { name: "Confirm class assignment" })).not.toBeInTheDocument();
  });
  it("Cancel restores trigger focus after removal and preserves all edits", async () => {
    const { onAssign } = form(); const user = userEvent.setup(); await selectRizal();
    customize();
    const deadline = screen.getByLabelText("Deadline — Rizal (optional)");
    fireEvent.change(deadline, { target: { value: "2026-10-16T09:00" } }); prepare();
    await user.tab(); expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.queryByRole("group", { name: "Confirm class assignment" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Assign selected classes" })).toHaveFocus();
    expect(screen.getByRole("checkbox", { name: /^(?!Allow Late Submissions).*Rizal/ })).toBeChecked();
    expect(deadline).toHaveValue("2026-10-16T09:00"); expect(onAssign).not.toHaveBeenCalled();
  });
  it("does not restore confirmation focus into a disabled form", async () => {
    const props = { assignmentDisabled: false, disabledReason: "Checking status.", controlsDisabled: false, isSubmitting: false, onAssign: vi.fn() };
    const view = render(<AssignClassesForm {...props} />); await selectRizal(); prepare();
    const button = screen.getByRole("button", { name: "Confirm class assignment" });
    const focus = vi.spyOn(button, "focus");
    view.rerender(<AssignClassesForm {...props} controlsDisabled isSubmitting />);
    button.blur();
    expect(document.body).toHaveFocus();
    view.rerender(<AssignClassesForm {...props} controlsDisabled />);
    expect(screen.getByRole("button", { name: "Confirm class assignment" })).toBeDisabled();
    expect(focus).not.toHaveBeenCalled();
    expect(props.onAssign).not.toHaveBeenCalled();
  });
  it("loads authorized metadata and disables upcoming/unavailable classes", async () => {
    mocks.classes.mockResolvedValue(page([item(), { ...item(13, "Upcoming"), teacher_assignment: { ...item().teacher_assignment, status: "UPCOMING" }, roster_available: false }, { ...item(14, "Unavailable"), roster_available: false }]));
    form();
    expect(screen.getByRole("status")).toHaveTextContent("Loading your classes");
    expect(await screen.findByRole("checkbox", { name: /^(?!Allow Late Submissions).*Rizal/ })).toBeEnabled();
    expect(screen.getByText(/^Grade 7 · 2026–2027 · Current$/)).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /Upcoming/ })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: /Unavailable/ })).toBeDisabled();
    expect(mocks.classes).toHaveBeenCalledExactlyOnceWith({ page: 1, page_size: 50 }, expect.any(AbortSignal));
  });
  it("keeps selections across class pages and excludes duplicates", async () => {
    const first = Array.from({ length: 50 }, (_, i) => item(i + 1, `Section ${i + 1}`));
    mocks.classes.mockResolvedValueOnce(page(first, 1, 51)).mockResolvedValueOnce(page([item(51, "Last section")], 2, 51)).mockResolvedValueOnce(page(first, 1, 51));
    const { onAssign } = form();
    fireEvent.click(await screen.findByRole("checkbox", { name: /^Section 1 —/ }));
    fireEvent.click(screen.getByRole("button", { name: "Next classes" }));
    fireEvent.click(await screen.findByRole("checkbox", { name: /Last section/ }));
    fireEvent.click(screen.getByRole("button", { name: "Previous classes" }));
    expect(await screen.findByRole("checkbox", { name: /^Section 1 —/ })).toBeChecked();
    prepare(); confirm();
    expect(onAssign).toHaveBeenCalledExactlyOnceWith({ classes: [{ teaching_class_id: 1, available_from: null, due_at: null }, { teaching_class_id: 51, available_from: null, due_at: null }] });
  });
  it.each([0, 50])("recovers an empty later bulk page with total %s and keeps the draft", async (total) => {
    mocks.classes.mockResolvedValueOnce(page([item()], 1, 51))
      .mockResolvedValueOnce(page([], 2, total)).mockResolvedValueOnce(page([item()]));
    const { onAssign } = form();
    fireEvent.click(await screen.findByRole("checkbox", { name: /Rizal/ }));
    fireEvent.change(screen.getByLabelText("Deadline (optional)"), { target: { value: "2027-01-12T09:30" } });
    fireEvent.click(screen.getByRole("button", { name: "Next classes" }));
    expect(await screen.findByText("No teaching classes on this page.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next classes" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Previous classes" }));
    expect(await screen.findByRole("checkbox", { name: /Rizal/ })).toBeChecked();
    expect(screen.getByLabelText("Deadline (optional)")).toHaveValue("2027-01-12T09:30");
    expect(screen.queryByRole("navigation", { name: "Class selection pages" })).not.toBeInTheDocument();
    expect(onAssign).not.toHaveBeenCalled();
  });

  it("limits selection to 50 and permits deselection", async () => {
    const first = Array.from({ length: 50 }, (_, i) => item(i + 1, `Section ${i + 1}`));
    mocks.classes.mockResolvedValueOnce(page(first, 1, 51)).mockResolvedValueOnce(page([item(51, "Last section")], 2, 51));
    const { onAssign } = form();
    await screen.findByRole("checkbox", { name: /^Section 1 —/ });
    act(() => screen.getAllByRole("checkbox").forEach((checkbox) => fireEvent.click(checkbox)));
    fireEvent.click(screen.getByRole("button", { name: "Next classes" }));
    expect(await screen.findByRole("checkbox", { name: /Last section/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Remove Section 1 from selection" }));
    expect(screen.getByRole("checkbox", { name: /Last section/ })).toBeEnabled();
    prepare(); confirm();
    expect(onAssign.mock.calls[0][0].classes).toHaveLength(49);
    expect(new Set(onAssign.mock.calls[0][0].classes.map((entry: { teaching_class_id: number }) => entry.teaching_class_id)).size).toBe(49);
  });
  it("uses independent timezone-aware schedules and explicit confirmation", async () => {
    mocks.classes.mockResolvedValue(page([item(), item(13, "Bonifacio")]));
    const { onAssign } = form(); await selectRizal();
    fireEvent.click(screen.getByRole("checkbox", { name: /^(?!Allow Late Submissions).*Bonifacio/ }));
    customize();
    fireEvent.change(screen.getByLabelText("Opens at — Rizal (optional)"), { target: { value: "2026-10-16T09:00" } });
    fireEvent.change(screen.getByLabelText("Deadline — Rizal (optional)"), { target: { value: "2026-10-16T10:00" } });
    customize("Bonifacio");
    fireEvent.change(screen.getByLabelText("Deadline — Bonifacio (optional)"), { target: { value: "2026-10-17T11:00" } });
    prepare(); expect(onAssign).not.toHaveBeenCalled(); confirm();
    expect(onAssign).toHaveBeenCalledExactlyOnceWith({ classes: [
      { teaching_class_id: 12, available_from: new Date(2026, 9, 16, 9).toISOString(), due_at: new Date(2026, 9, 16, 10).toISOString() },
      { teaching_class_id: 13, available_from: null, due_at: new Date(2026, 9, 17, 11).toISOString() },
    ] });
  });
  it("applies shared times and late access with an independent class override", async () => {
    mocks.classes.mockResolvedValue(page([item(), item(13, "Bonifacio")]));
    const { onAssign } = form();
    await selectRizal();
    fireEvent.click(screen.getByRole("checkbox", { name: /^(?!Allow Late Submissions).*Bonifacio/ }));
    fireEvent.change(screen.getByLabelText("Opens at (optional)"), { target: { value: "2026-10-16T09:00" } });
    fireEvent.change(screen.getByLabelText("Deadline (optional)"), { target: { value: "2026-10-16T10:00" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Allow Late Submissions" }));
    customize("Bonifacio");
    fireEvent.change(screen.getByLabelText("Deadline — Bonifacio (optional)"), { target: { value: "2026-10-17T11:00" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Allow Late Submissions — Bonifacio" }));
    prepare();
    expect(screen.getByRole("group", { name: "Confirm class assignment" })).toHaveTextContent("Late disabled");
    confirm();
    expect(onAssign).toHaveBeenCalledExactlyOnceWith({ classes: [
      { teaching_class_id: 12, available_from: new Date(2026, 9, 16, 9).toISOString(), due_at: new Date(2026, 9, 16, 10).toISOString(), allow_late_submissions: true },
      { teaching_class_id: 13, available_from: new Date(2026, 9, 16, 9).toISOString(), due_at: new Date(2026, 9, 17, 11).toISOString() },
    ] });
  });

  it("does not use names to infer curriculum eligibility", async () => {
    mocks.classes.mockResolvedValue(page([item(), { ...item(13, "Same name"), subject: { id: 8, name: "Mathematics" } }]));
    form({ curriculum: { id: 8, is_active: true, framework: { id: 1, code: "F", name: "Framework" },
      grade_level: { id: 7, name: "Grade 7" }, subject: { id: 1, name: "Mathematics" }, course_type: null, track: null, cluster: "" } });
    expect(await screen.findByRole("checkbox", { name: /Rizal/ })).toBeEnabled();
    expect(screen.getByRole("checkbox", { name: /Same name.*Curriculum does not match/ })).toBeDisabled();
  });

  it("rejects reversed schedules without replacing entered values", async () => {
    const { onAssign } = form(); await selectRizal();
    customize();
    const opens = screen.getByLabelText("Opens at — Rizal (optional)"); const deadline = screen.getByLabelText("Deadline — Rizal (optional)");
    fireEvent.change(opens, { target: { value: "2026-10-17T09:00" } }); fireEvent.change(deadline, { target: { value: "2026-10-16T09:00" } });
    prepare(); expect(screen.getByRole("alert")).toHaveTextContent("The deadline must be after the opening time.");
    expect(opens).toHaveValue("2026-10-17T09:00"); expect(deadline).toHaveValue("2026-10-16T09:00"); expect(onAssign).not.toHaveBeenCalled();
    expect(deadline).toHaveAttribute("aria-invalid", "true");
  });
  it("rejects a local datetime that the scheduling utility cannot represent", async () => {
    const { onAssign } = form(); await selectRizal();
    customize();
    fireEvent.change(screen.getByLabelText("Deadline — Rizal (optional)"), { target: { value: "0099-10-16T09:00" } });
    prepare(); expect(screen.getByRole("alert")).toHaveTextContent("Enter a valid local date and time."); expect(onAssign).not.toHaveBeenCalled();
  });
  it("shows empty classes without fabricating recipients", async () => {
    mocks.classes.mockResolvedValue(page([])); form();
    expect(await screen.findByText("No assigned teaching classes are available.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Assign selected classes" })).toBeDisabled();
  });
  it("supports keyboard selection and confirmation with long readable metadata", async () => {
    const name = "Long section name ".repeat(12).trim();
    mocks.classes.mockResolvedValue(page([item(12, name)]));
    const { onAssign } = form(); const user = userEvent.setup();
    const checkbox = await screen.findByRole("checkbox", { name: /Long section name/ });
    await user.tab(); expect(checkbox).toHaveFocus(); await user.keyboard(" "); expect(checkbox).toBeChecked();
    screen.getByRole("button", { name: "Assign selected classes" }).focus(); await user.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "Confirm class assignment" })).toHaveFocus(); await user.keyboard("{Enter}");
    expect(onAssign).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("group", { name: "Confirm class assignment" })).toHaveTextContent(name);
  });
  it.each([401, 403, 503])("handles class-loading status %s and retry", async (status) => {
    mocks.classes.mockResolvedValueOnce({ ok: false, status }).mockResolvedValueOnce(page()); form();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry classes" }));
    expect(await screen.findByRole("checkbox", { name: /^(?!Allow Late Submissions).*Rizal/ })).toBeEnabled();
  });
  it("ignores an old class response after unmount", async () => {
    let resolve!: (value: ReturnType<typeof page>) => void;
    mocks.classes.mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
    const view = form(); const signal = mocks.classes.mock.calls[0][1]; view.unmount();
    form(); await screen.findByRole("checkbox", { name: /^(?!Allow Late Submissions).*Rizal/ });
    await act(async () => resolve(page([item(13, "Old class")])));
    expect(signal.aborted).toBe(true); expect(screen.queryByRole("checkbox", { name: /Old class/ })).not.toBeInTheDocument();
  });
  it("does not submit a selected class that a later page reload marks unavailable", async () => {
    mocks.classes.mockResolvedValueOnce(page([item()], 1, 51))
      .mockResolvedValueOnce(page([item(13, "Bonifacio")], 2, 51))
      .mockResolvedValueOnce(page([{ ...item(), roster_available: false }], 1, 51));
    const { onAssign } = form(); await selectRizal();
    fireEvent.click(screen.getByRole("button", { name: "Next classes" }));
    await screen.findByRole("checkbox", { name: /^(?!Allow Late Submissions).*Bonifacio/ });
    fireEvent.click(screen.getByRole("button", { name: "Previous classes" }));
    expect(await screen.findByRole("checkbox", { name: /^(?!Allow Late Submissions).*Rizal/ })).toBeDisabled(); prepare();
    expect(screen.getByRole("alert")).toHaveTextContent("This class is currently unavailable."); expect(onAssign).not.toHaveBeenCalled();
  });
});

describe("multi-class integration in Manage Assignments", () => {
  it("returns focus to the assignment opener after completion and list refresh", async () => {
    render(<AssessmentAssignmentDetailPage assessmentId="7" />); await openClasses(); prepare(); confirm();
    const opener = await screen.findByRole("button", { name: "Assign Students" });
    expect(await screen.findByText("1 class assigned to 2 students.")).toBeInTheDocument();
    await waitFor(() => expect(opener).toHaveFocus());
    expect(mocks.assignments).toHaveBeenCalledTimes(2);
  });
  it("does not steal navigation focus after successful completion", async () => {
    let resolve!: (value: unknown) => void;
    mocks.assignClasses.mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
    render(<AssessmentAssignmentDetailPage assessmentId="7" />); await openClasses(); prepare(); confirm();
    const navigation = screen.getByText("Back to assessments");
    await act(async () => resolve({ ok: true, status: 201, data: { class_assignments_created: 1, student_assignments_created: 2, classes: [] } }));
    expect(await screen.findByText("1 class assigned to 2 students.")).toBeInTheDocument(); expect(navigation).not.toHaveFocus();
  });
  it("recovers keyboard focus after a confirmed error and releases the shared lock", async () => {
    let resolve!: (value: unknown) => void;
    mocks.assignClasses.mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
    render(<AssessmentAssignmentDetailPage assessmentId="7" />); await openClasses(); prepare(); confirm();
    // Native disabled controls may lose focus while the request is pending.
    screen.getByRole("button", { name: "Assigning classes..." }).blur();
    await act(async () => resolve({ ok: false, status: 400, error: null }));
    expect(screen.getByRole("button", { name: "Confirm class assignment" })).toHaveFocus();
    confirm(); expect(mocks.assignClasses).toHaveBeenCalledTimes(2);
  });
  it("uses confirmed counts and refreshes the teacher list", async () => {
    render(<AssessmentAssignmentDetailPage assessmentId="7" />); await openClasses(); prepare(); confirm();
    expect(await screen.findByText("1 class assigned to 2 students.")).toBeInTheDocument();
    expect(mocks.assignClasses).toHaveBeenCalledExactlyOnceWith(7, { classes: [{ teaching_class_id: 12, available_from: null, due_at: null }] }, expect.any(AbortSignal));
    await waitFor(() => expect(mocks.assignments).toHaveBeenCalledTimes(2));
  });
  it.each([503, 404, 204])("preserves success when the refresh fails with %s", async (status) => {
    mocks.assignments.mockResolvedValueOnce({ ok: true, status: 200, data: [assignment] }).mockResolvedValueOnce({ ok: status === 204, status });
    render(<AssessmentAssignmentDetailPage assessmentId="7" />); await openClasses(); prepare(); confirm();
    expect(await screen.findByText(/The change was confirmed, but the saved view could not be verified/)).toBeInTheDocument();
    expect(screen.getByText("1 class assigned to 2 students.")).toBeInTheDocument(); expect(screen.getByText("Student One")).toBeInTheDocument();
  });
  it("preserves schedules after an atomic conflict", async () => {
    mocks.assignClasses.mockResolvedValue({ ok: false, status: 409, error: { code: "class_assignment.conflict", detail: "Assignment conflicts with existing records or changed eligibility. Refresh and try again." } });
    render(<AssessmentAssignmentDetailPage assessmentId="7" />); await openClasses();
    customize();
    const deadline = screen.getByLabelText("Deadline — Rizal (optional)"); fireEvent.change(deadline, { target: { value: "2026-10-16T09:00" } }); prepare(); confirm();
    expect(await screen.findByText(/No classes were assigned/)).toBeInTheDocument(); expect(deadline).toHaveValue("2026-10-16T09:00");
    await waitFor(() => expect(mocks.assignments).toHaveBeenCalledTimes(2));
  });
  it("does not claim atomic failure when the response is unavailable", async () => {
    mocks.assignClasses.mockResolvedValue({ ok: false, status: 503, error: null });
    render(<AssessmentAssignmentDetailPage assessmentId="7" />); await openClasses(); prepare(); confirm();
    expect(await screen.findByText(/The server outcome could not be confirmed/)).toBeInTheDocument();
    expect(screen.queryByText(/No classes were assigned/)).not.toBeInTheDocument();
  });
  it.each([400, 401, 403, 404])("handles a rejected mutation with status %s without clearing selection", async (status) => {
    mocks.assignClasses.mockResolvedValue({ ok: false, status, error: null });
    render(<AssessmentAssignmentDetailPage assessmentId="7" />); await openClasses(); prepare(); confirm();
    expect(await screen.findByText(/No classes were assigned/)).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /^(?!Allow Late Submissions).*Rizal/ })).toBeChecked();
    await waitFor(() => expect(mocks.assignments).toHaveBeenCalledTimes(status === 404 ? 2 : 1));
  });
  it("switches to read-only only after a confirmed not-published rejection", async () => {
    mocks.assignClasses.mockResolvedValue({ ok: false, status: 409, error: { code: "class_assignment.assessment_not_published", detail: "Select a published assessment." } });
    render(<AssessmentAssignmentDetailPage assessmentId="7" />); await openClasses(); prepare(); confirm();
    expect(await screen.findByText(/Assignment management is read-only/)).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });
  it.each(["unassign", "retake"] as const)("locks class submission while %s is pending", async (action) => {
    let resolve!: (value: unknown) => void;
    mocks[action].mockImplementation(() => new Promise((done) => { resolve = done; }));
    if (action === "retake") mocks.assignments.mockResolvedValue({ ok: true, status: 200, data: [{ ...assignment,
      is_submitted: true, has_submission_history: true, current_attempt_status: "SUBMITTED", can_grant_retake: true }] });
    render(<AssessmentAssignmentDetailPage assessmentId="7" />);
    if (action === "unassign") {
      fireEvent.click(await screen.findByRole("button", { name: "Unassign Student One" }));
      fireEvent.click(screen.getByRole("button", { name: "Confirm unassignment" }));
    } else {
      fireEvent.click(await screen.findByRole("button", { name: "Grant retake to Student One" }));
      fireEvent.click(screen.getByRole("button", { name: "Confirm retake" }));
    }
    const opener = screen.getByText("Assign Students").closest("button");
    expect(opener).toBeDisabled();
    fireEvent.click(opener!);
    expect(screen.queryByRole("button", { name: "By class" })).not.toBeInTheDocument();
    expect(mocks.assignClasses).not.toHaveBeenCalled();
    await act(async () => resolve({ ok: false, status: 409, error: null }));
  });
  it("blocks duplicate and conflicting mutations while class assignment is pending", async () => {
    let resolve!: (value: unknown) => void; mocks.assignClasses.mockImplementation(() => new Promise((done) => { resolve = done; }));
    render(<AssessmentAssignmentDetailPage assessmentId="7" />); await openClasses(); prepare();
    const confirmation = screen.getByRole("button", { name: "Confirm class assignment" });
    fireEvent.click(confirmation); fireEvent.click(confirmation);
    expect(mocks.assignClasses).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Unassign").closest("button")).toBeDisabled();
    const byStudent = screen.getByRole("button", { name: "By student" });
    expect(byStudent).toBeDisabled();
    fireEvent.click(byStudent);
    expect(mocks.assignStudent).not.toHaveBeenCalled();
    await act(async () => resolve({ ok: false, status: 409, error: null }));
  });
  it("individual assignment locks class controls as well", async () => {
    let resolve!: (value: unknown) => void; mocks.assignStudent.mockImplementation(() => new Promise((done) => { resolve = done; }));
    render(<AssessmentAssignmentDetailPage assessmentId="7" />);
    fireEvent.click(await screen.findByRole("button", { name: "Assign Students" }));
    fireEvent.click(screen.getByRole("button", { name: "By student" }));
    await screen.findByRole("option", { name: /Rizal/ });
    fireEvent.change(screen.getByLabelText("Teaching class"), { target: { value: "12" } });
    fireEvent.change(await screen.findByLabelText("Student"), { target: { value: "32" } });
    fireEvent.click(screen.getByRole("button", { name: "Assign student" }));
    expect(screen.getByRole("button", { name: "By class" })).toBeDisabled();
    expect(mocks.assignClasses).not.toHaveBeenCalled(); await act(async () => resolve({ ok: false, status: 409, error: null }));
  });
  it("keeps lifecycle read-only and does not fetch classes for non-published assessments", async () => {
    mocks.metadata.mockResolvedValue({ ok: true, status: 200, data: [] }); render(<AssessmentAssignmentDetailPage assessmentId="7" />);
    expect(await screen.findByText(/Assignment management is read-only/)).toBeInTheDocument();
    expect(mocks.classes).not.toHaveBeenCalled(); expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });
  it("does not mistake failed metadata for a lifecycle transition", async () => {
    mocks.metadata.mockResolvedValue({ ok: false, status: 503 }); render(<AssessmentAssignmentDetailPage assessmentId="7" />);
    expect(await screen.findByText(/We could not confirm whether this assessment can still receive/)).toBeInTheDocument();
    expect(screen.queryByText(/Assignment management is read-only/)).not.toBeInTheDocument(); expect(mocks.classes).not.toHaveBeenCalled();
  });
  it("aborts a pending mutation and ignores its response after assessment navigation", async () => {
    let resolve!: (value: unknown) => void; mocks.assignClasses.mockImplementation(() => new Promise((done) => { resolve = done; }));
    const view = render(<AssessmentAssignmentDetailPage assessmentId="7" />); await openClasses(); prepare(); confirm();
    const signal = mocks.assignClasses.mock.calls[0][2]; view.rerender(<AssessmentAssignmentDetailPage assessmentId="8" />);
    expect(signal.aborted).toBe(true); await act(async () => resolve({ ok: true, status: 201, data: { class_assignments_created: 1, student_assignments_created: 2 } }));
    expect(screen.queryByText("1 class assigned to 2 students.")).not.toBeInTheDocument();
    expect(mocks.assignments.mock.calls.map((call) => call[0])).toEqual([7, 8]);
  });
});
