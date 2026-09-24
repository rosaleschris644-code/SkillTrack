import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockLoadAssignments = vi.fn();
const mockLoadTeachingClasses = vi.fn();

vi.mock("@/lib/academics/client", () => ({
  loadTeacherClassAssignments: (...args: unknown[]) => mockLoadAssignments(...args),
  loadTeachingClasses: (...args: unknown[]) => mockLoadTeachingClasses(...args),
}));

vi.mock("@/components/academics/teacher-class-assignment-form-dialog", () => ({
  TeacherClassAssignmentFormDialog: ({
    mode,
    assignment,
    onSaved,
  }: {
    mode: "create" | "edit";
    assignment?: typeof ASSIGNMENT;
    onSaved: (record: typeof ASSIGNMENT) => void;
  }) => (
    <div role="dialog" aria-label={`${mode} assignment`}>
      <button type="button" onClick={() => onSaved(assignment ?? ASSIGNMENT)}>
        Complete {mode}
      </button>
    </div>
  ),
}));

vi.mock("@/components/academics/teacher-class-assignment-remove-dialog", () => ({
  TeacherClassAssignmentRemoveDialog: ({
    onRemoved,
  }: {
    onRemoved: () => void;
  }) => (
    <div role="dialog" aria-label="remove assignment">
      <button type="button" onClick={onRemoved}>
        Complete remove
      </button>
    </div>
  ),
}));

import { TeacherClassAssignmentsSection } from "@/components/academics/teacher-class-assignments-section";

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

const ASSIGNMENT = {
  id: 27,
  teaching_class: ACTIVE_CLASS,
  teacher: {
    id: 31,
    username: "ada",
    first_name: "Ada",
    last_name: "Lovelace",
    is_active: true,
  },
  role: "PRIMARY" as const,
  start_date: "2026-06-01",
  end_date: null,
  effective_end_date: "2027-03-31",
  status: "CURRENT" as const,
};

const HISTORICAL_ASSIGNMENT = {
  ...ASSIGNMENT,
  id: 26,
  teaching_class: {
    ...ACTIVE_CLASS,
    id: 17,
    is_active: false,
  },
  teacher: {
    ...ASSIGNMENT.teacher,
    id: 30,
    username: "historical",
    first_name: "Historical",
    last_name: "Teacher",
    is_active: false,
  },
  role: "CO_TEACHER" as const,
  end_date: "2026-12-31",
  effective_end_date: "2026-12-31",
  status: "ENDED" as const,
};

beforeEach(() => {
  mockLoadAssignments.mockReset();
  mockLoadTeachingClasses.mockReset();
  mockLoadAssignments.mockResolvedValue({
    ok: true,
    status: 200,
    data: [ASSIGNMENT],
  });
  mockLoadTeachingClasses.mockResolvedValue({
    ok: true,
    status: 200,
    data: [ACTIVE_CLASS],
  });
});

describe("TeacherClassAssignmentsSection", () => {
  it("shows loading, error with retry, and empty states", async () => {
    mockLoadAssignments.mockReturnValueOnce(new Promise(() => {}));
    const loadingRender = render(<TeacherClassAssignmentsSection />);
    expect(screen.getByText("Loading Teacher Assignments.")).toBeInTheDocument();
    loadingRender.unmount();

    mockLoadAssignments
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, status: 200, data: [] });
    const user = userEvent.setup();
    render(<TeacherClassAssignmentsSection />);
    expect(await screen.findByText(/temporarily unavailable/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByText("No Teacher Assignments found.")).toBeInTheDocument();
  });

  it("renders teacher, role, status, Class, dates, and historical end meaning", async () => {
    render(<TeacherClassAssignmentsSection />);

    const teacher = await screen.findByText("Ada Lovelace");
    const row = teacher.closest("li")!;
    expect(row.querySelector("article")).toBeInTheDocument();
    expect(within(row).getByText("@ada")).toBeInTheDocument();
    expect(within(row).getByText("Primary Teacher")).toBeInTheDocument();
    expect(within(row).getByText("Current")).toBeInTheDocument();
    expect(within(row).getByText("Mathematics")).toBeInTheDocument();
    expect(within(row).getByText("Rizal")).toBeInTheDocument();
    expect(within(row).getByText("Grade 7")).toBeInTheDocument();
    expect(within(row).getByText("2026-2027")).toBeInTheDocument();
    expect(within(row).getByText("Jun 1, 2026")).toBeInTheDocument();
    expect(within(row).getByText(/Through School Year end.*Mar 31, 2027/i)).toBeInTheDocument();
    expect(
      within(row).getByRole("group", { name: "Actions for Ada Lovelace" }),
    ).toBeInTheDocument();
  });

  it("labels inactive teachers and historical Classes without hiding history", async () => {
    mockLoadAssignments.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: [HISTORICAL_ASSIGNMENT],
    });
    render(<TeacherClassAssignmentsSection />);

    const teacher = await screen.findByText("Historical Teacher");
    const row = teacher.closest("li")!;
    expect(within(row).getByText("Inactive Teacher")).toBeInTheDocument();
    expect(within(row).getByText("Historical Class")).toBeInTheDocument();
    expect(within(row).getByText("Co-teacher")).toBeInTheDocument();
    expect(within(row).getByText("Ended")).toBeInTheDocument();
    expect(within(row).getByText("Dec 31, 2026")).toBeInTheDocument();
  });

  it("filters assignments by the selected Class", async () => {
    const user = userEvent.setup();
    render(<TeacherClassAssignmentsSection />);
    const filter = await screen.findByLabelText("Class");

    await user.selectOptions(filter, "18");

    await waitFor(() =>
      expect(mockLoadAssignments).toHaveBeenLastCalledWith(
        { teachingClassId: 18 },
        expect.any(AbortSignal),
      ),
    );
  });

  it("keeps assignment loading usable when Class filter lookup fails", async () => {
    mockLoadTeachingClasses.mockResolvedValueOnce({ ok: false, status: 503 });
    const user = userEvent.setup();
    render(<TeacherClassAssignmentsSection />);

    expect(await screen.findByText("Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByText(/Class choices are temporarily unavailable/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /try again/i }));
    await waitFor(() => expect(mockLoadTeachingClasses).toHaveBeenCalledTimes(2));
  });

  it("reloads the authoritative list and announces a successful create", async () => {
    const user = userEvent.setup();
    render(<TeacherClassAssignmentsSection />);
    await screen.findByText("Ada Lovelace");

    await user.click(screen.getByRole("button", { name: /add assignment/i }));
    await user.click(screen.getByRole("button", { name: "Complete create" }));

    await waitFor(() => expect(mockLoadAssignments).toHaveBeenCalledTimes(2));
    expect(
      screen.getByText("Teacher Assignment for @ada created."),
    ).toBeInTheDocument();
  });

  it("reloads the authoritative list and announces a successful update", async () => {
    const user = userEvent.setup();
    render(<TeacherClassAssignmentsSection />);
    await screen.findByText("Ada Lovelace");

    await user.click(
      screen.getByRole("button", { name: /edit assignment for Ada Lovelace/i }),
    );
    await user.click(screen.getByRole("button", { name: "Complete edit" }));

    await waitFor(() => expect(mockLoadAssignments).toHaveBeenCalledTimes(2));
    expect(
      screen.getByText("Teacher Assignment for @ada updated."),
    ).toBeInTheDocument();
  });

  it("reloads the authoritative list and announces a successful removal", async () => {
    const user = userEvent.setup();
    render(<TeacherClassAssignmentsSection />);
    await screen.findByText("Ada Lovelace");

    await user.click(
      screen.getByRole("button", { name: /remove assignment for Ada Lovelace/i }),
    );
    await user.click(screen.getByRole("button", { name: "Complete remove" }));

    await waitFor(() => expect(mockLoadAssignments).toHaveBeenCalledTimes(2));
    expect(
      screen.getByText("Teacher Assignment for @ada removed."),
    ).toBeInTheDocument();
  });
});
