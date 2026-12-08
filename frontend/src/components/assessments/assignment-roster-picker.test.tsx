import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { AssignmentRosterPicker } from "./assignment-roster-picker";

const mocks = vi.hoisted(() => ({ classes: vi.fn(), roster: vi.fn() }));
vi.mock("@/lib/academics/client", () => ({
  loadTeacherMyClasses: (...args: unknown[]) => mocks.classes(...args),
  loadTeacherClassRoster: (...args: unknown[]) => mocks.roster(...args),
}));

const first = { id: 100, section: { name: "Rizal" }, subject: { name: "Math" },
  grade_level: { name: "Grade 7" }, teacher_assignment: { status: "CURRENT" }, roster_available: true };
const second = { ...first, id: 200, section: { name: "Bonifacio" } };
const upcoming = { ...first, id: 300, section: { name: "Upcoming" }, teacher_assignment: { status: "UPCOMING" } };
const person = (id: number, first_name: string) => ({ id, first_name, last_name: "Learner", username: "learner-" + id });
const reply = (teaching_class: typeof first, results: ReturnType<typeof person>[], page = 1, total = results.length) => ({
  ok: true, status: 200, data: { teaching_class, results, page, total, page_size: 25 },
});

beforeEach(() => {
  mocks.classes.mockReset().mockResolvedValue({ ok: true, status: 200, data: {
    page: 1, page_size: 50, total: 3, results: [first, second, upcoming],
  } });
  mocks.roster.mockReset();
});

function picker(assignedStudentIds = new Set<number>()) {
  const onAssign = vi.fn();
  render(<AssignmentRosterPicker assignedStudentIds={assignedStudentIds} disabled={false} submitting={false}
    reloadVersion={0} onAssign={onAssign} />);
  return onAssign;
}

function chooseClass(id: number) {
  fireEvent.change(screen.getByLabelText("Teaching class"), { target: { value: String(id) } });
}

it("keeps unstaffed choices and assigned students out and uses the actual roster page", async () => {
  mocks.roster.mockResolvedValueOnce(reply(first, [person(4, "Assigned"), person(5, "Another")], 1, 26))
    .mockResolvedValueOnce(reply(first, [person(26, "Last")], 2, 26));
  const onAssign = picker(new Set([4]));
  await screen.findByRole("option", { name: /Rizal/ });
  expect(screen.queryByRole("option", { name: /Upcoming/ })).not.toBeInTheDocument();
  chooseClass(100);
  expect(await screen.findByRole("option", { name: /Another Learner/ })).toBeInTheDocument();
  expect(screen.queryByRole("option", { name: /Assigned Learner/ })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Student"), { target: { value: "5" } });
  fireEvent.click(screen.getByRole("button", { name: "Next students" }));
  expect(await screen.findByRole("option", { name: /Last Learner/ })).toBeInTheDocument();
  expect(screen.getByLabelText("Student")).toHaveValue("");
  expect(screen.getByRole("button", { name: "Assign student" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Student"), { target: { value: "26" } });
  fireEvent.click(screen.getByRole("button", { name: "Assign student" }));
  expect(onAssign).toHaveBeenCalledExactlyOnceWith({ student_id: 26 });
  expect(mocks.roster).toHaveBeenLastCalledWith(100, { page: 2, page_size: 25 }, expect.any(AbortSignal));
});

it("rejects an older A response after A to B to A and retains the current empty roster", async () => {
  let old!: (value: ReturnType<typeof reply>) => void;
  mocks.roster.mockImplementationOnce(() => new Promise((resolve) => { old = resolve; }))
    .mockResolvedValueOnce(reply(second, [person(2, "Second")]))
    .mockResolvedValueOnce(reply(first, []));
  const onAssign = picker();
  await screen.findByRole("option", { name: /Rizal/ });
  chooseClass(100);
  chooseClass(200);
  expect(await screen.findByRole("option", { name: /Second Learner/ })).toBeInTheDocument();
  chooseClass(100);
  expect(await screen.findByText("No selectable students on this roster page.")).toBeInTheDocument();
  const signal = mocks.roster.mock.calls[0][2] as AbortSignal;
  await act(async () => old(reply(first, [person(1, "Stale")])));
  expect(signal.aborted).toBe(true);
  expect(screen.queryByRole("option", { name: /Stale Learner/ })).not.toBeInTheDocument();
  expect(onAssign).not.toHaveBeenCalled();
});

it("retries the identical roster request and keeps a same-class selection usable", async () => {
  mocks.roster.mockResolvedValueOnce({ ok: false, status: 503 }).mockResolvedValue(reply(first, [person(1, "Current")]));
  const onAssign = picker();
  await screen.findByRole("option", { name: /Rizal/ });
  chooseClass(100);
  fireEvent.click(await screen.findByRole("button", { name: "Retry roster" }));
  await screen.findByRole("option", { name: /Current Learner/ });
  chooseClass(100);
  const student = await screen.findByLabelText("Student");
  fireEvent.change(student, { target: { value: "1" } });
  fireEvent.click(screen.getByRole("button", { name: "Assign student" }));
  expect(onAssign).toHaveBeenCalledExactlyOnceWith({ student_id: 1 });
  expect(mocks.roster.mock.calls.map(([id, params]) => [id, params])).toEqual([
    [100, { page: 1, page_size: 25 }], [100, { page: 1, page_size: 25 }], [100, { page: 1, page_size: 25 }],
  ]);
  expect(mocks.roster.mock.calls[0][2].aborted).toBe(true);
});

it.each([0, 25])("returns from an empty later roster page with total %s", async (total) => {
  mocks.roster.mockResolvedValueOnce(reply(first, [person(1, "Initial")], 1, 26))
    .mockResolvedValueOnce(reply(first, [], 2, total))
    .mockResolvedValueOnce(reply(first, [person(2, "Refreshed")], 1, 1));
  const assign = picker();
  await screen.findByRole("option", { name: /Rizal/ });
  chooseClass(100);
  fireEvent.change(await screen.findByLabelText("Student"), { target: { value: "1" } });
  fireEvent.change(screen.getByLabelText("Deadline (optional)"), { target: { value: "2027-01-12T09:30" } });
  fireEvent.click(screen.getByRole("button", { name: "Next students" }));
  expect(await screen.findByText(/This roster page is empty/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Next students" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Previous students" }));
  expect(await screen.findByRole("option", { name: /Refreshed Learner/ })).toBeInTheDocument();
  expect(screen.queryByRole("option", { name: /Initial Learner/ })).not.toBeInTheDocument();
  expect(screen.getByLabelText("Student")).toHaveValue("");
  expect(screen.getByLabelText("Deadline (optional)")).toHaveValue("2027-01-12T09:30");
  expect(screen.queryByRole("navigation", { name: "Roster pages" })).not.toBeInTheDocument();
  expect(mocks.roster).toHaveBeenLastCalledWith(100, { page: 1, page_size: 25 }, expect.any(AbortSignal));
  expect(assign).not.toHaveBeenCalled();
});

it("recovers individual class page three after it shrinks to one page", async () => {
  const classes = (page: number, total: number, results: typeof first[]) => ({ ok: true, status: 200, data: { page, total, results, page_size: 50 } });
  mocks.classes.mockResolvedValueOnce(classes(1, 101, [first])).mockResolvedValueOnce(classes(2, 101, [second]))
    .mockResolvedValueOnce(classes(3, 1, [])).mockResolvedValueOnce(classes(2, 1, [])).mockResolvedValueOnce(classes(1, 1, [first]));
  const assign = picker();
  await screen.findByRole("option", { name: /Rizal/ });
  fireEvent.click(screen.getByRole("button", { name: "Next classes" }));
  await screen.findByRole("option", { name: /Bonifacio/ });
  fireEvent.click(screen.getByRole("button", { name: "Next classes" }));
  await screen.findByText("Page 3");
  expect(screen.getByRole("button", { name: "Next classes" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Previous classes" }));
  await screen.findByText("Page 2");
  fireEvent.click(screen.getByRole("button", { name: "Previous classes" }));
  expect(await screen.findByRole("option", { name: /Rizal/ })).toBeInTheDocument();
  expect(screen.queryByRole("navigation", { name: "Teaching class pages" })).not.toBeInTheDocument();
  expect(mocks.classes.mock.calls.map(([input]) => input.page)).toEqual([1, 2, 3, 2, 1]);
  expect(assign).not.toHaveBeenCalled();
});

it("rejects a roster receipt scoped to another class", async () => {
  mocks.roster.mockResolvedValueOnce(reply(second, [person(2, "Wrong Class")]));
  const onAssign = picker();
  await screen.findByRole("option", { name: /Rizal/ });
  chooseClass(100);
  expect(await screen.findByRole("alert")).toHaveTextContent("We could not load the class roster.");
  expect(screen.queryByRole("option", { name: /Wrong Class/ })).not.toBeInTheDocument();
  expect(onAssign).not.toHaveBeenCalled();
});
