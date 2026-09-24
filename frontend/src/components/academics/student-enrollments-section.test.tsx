import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockLoadEnrollments = vi.fn();
const mockLoadSections = vi.fn();

vi.mock("@/lib/academics/client", () => ({
  loadStudentEnrollments: (...args: unknown[]) => mockLoadEnrollments(...args),
  loadSections: (...args: unknown[]) => mockLoadSections(...args),
}));

vi.mock("@/components/academics/student-enrollment-form-dialog", () => ({
  StudentEnrollmentFormDialog: ({ mode, enrollment, onSaved }: { mode: "create" | "edit"; enrollment?: typeof CURRENT; onSaved: (record: typeof CURRENT) => void }) => (
    <div role="dialog" aria-label={`${mode} enrollment`}>
      <button type="button" onClick={() => onSaved(enrollment ?? CURRENT)}>Complete {mode}</button>
    </div>
  ),
}));

import { StudentEnrollmentsSection } from "@/components/academics/student-enrollments-section";

const SECTION = {
  id: 12,
  name: "Rizal",
  academic_year: { id: 4, name: "2026-2027", starts_on: "2026-06-01", ends_on: "2027-03-31", is_active: true },
  grade_level: { id: 7, name: "Grade 7", position: 7, is_active: true },
};

const CURRENT = {
  id: 41,
  student: { id: 32, username: "grace", first_name: "Grace", last_name: "Hopper", is_active: true },
  section: SECTION,
  start_date: "2026-06-01",
  end_date: null,
  effective_end_date: "2027-03-31",
  status: "CURRENT" as const,
};

const HISTORICAL = {
  ...CURRENT,
  id: 42,
  student: { id: 33, username: "fallback", first_name: "", last_name: "", is_active: false },
  section: { ...SECTION, id: 13, name: "Bonifacio", academic_year: { ...SECTION.academic_year, is_active: false } },
  end_date: "2026-12-31",
  effective_end_date: "2026-12-31",
  status: "ENDED" as const,
};

const UPCOMING = {
  ...CURRENT,
  id: 43,
  student: {
    ...CURRENT.student,
    id: 34,
    username: "future",
    first_name: "Future",
    last_name: "Student",
  },
  status: "UPCOMING" as const,
};

beforeEach(() => {
  mockLoadEnrollments.mockReset();
  mockLoadSections.mockReset();
  mockLoadEnrollments.mockResolvedValue({ ok: true, status: 200, data: [CURRENT] });
  mockLoadSections.mockResolvedValue({ ok: true, status: 200, data: [SECTION] });
});

describe("StudentEnrollmentsSection", () => {
  it("shows loading, retryable error, and both empty states", async () => {
    mockLoadEnrollments.mockReturnValueOnce(new Promise(() => {}));
    const loading = render(<StudentEnrollmentsSection />);
    expect(screen.getByText("Loading Student Roster.")).toBeInTheDocument();
    loading.unmount();

    mockLoadEnrollments.mockResolvedValueOnce({ ok: false, status: 503 }).mockResolvedValueOnce({ ok: true, status: 200, data: [] });
    const user = userEvent.setup();
    render(<StudentEnrollmentsSection />);
    await user.click(await screen.findByRole("button", { name: /try again/i }));
    expect(await screen.findByText("No students enrolled yet.")).toBeInTheDocument();

    mockLoadEnrollments.mockResolvedValueOnce({ ok: true, status: 200, data: [] });
    await user.selectOptions(screen.getByLabelText("Section"), "12");
    expect(await screen.findByText("No enrollments found for this Section.")).toBeInTheDocument();
  });

  it("renders names, fallback, statuses, dates, and historical badges", async () => {
    mockLoadEnrollments.mockResolvedValueOnce({ ok: true, status: 200, data: [CURRENT, HISTORICAL, UPCOMING] });
    render(<StudentEnrollmentsSection />);

    const currentRow = (await screen.findByText("Grace Hopper")).closest("li")!;
    expect(currentRow.querySelector("article")).toBeInTheDocument();
    expect(within(currentRow).getByText("Current")).toBeInTheDocument();
    expect(within(currentRow).getByText(/Through School Year end.*Mar 31, 2027/i)).toBeInTheDocument();
    expect(
      within(currentRow).getByRole("group", { name: "Actions for Grace Hopper" }),
    ).toBeInTheDocument();
    const historicalRow = screen.getByText("fallback").closest("li")!;
    expect(within(historicalRow).getByText("Inactive Student")).toBeInTheDocument();
    expect(within(historicalRow).getByText("Historical Section")).toBeInTheDocument();
    expect(within(historicalRow).getByText("Ended")).toBeInTheDocument();
    expect(within(historicalRow).getByText("Dec 31, 2026")).toBeInTheDocument();
    expect(screen.getByText("Upcoming")).toBeInTheDocument();
  });

  it("reloads using a numeric Section filter", async () => {
    const user = userEvent.setup();
    render(<StudentEnrollmentsSection />);
    await user.selectOptions(await screen.findByLabelText("Section"), "12");
    await waitFor(() => expect(mockLoadEnrollments).toHaveBeenLastCalledWith({ sectionId: 12 }, expect.any(AbortSignal)));
  });

  it("keeps roster records usable when filter choices fail and retries choices", async () => {
    mockLoadSections.mockResolvedValueOnce({ ok: false, status: 503 });
    const user = userEvent.setup();
    render(<StudentEnrollmentsSection />);
    expect(await screen.findByText("Grace Hopper")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /try again/i }));
    await waitFor(() => expect(mockLoadSections).toHaveBeenCalledTimes(2));
  });

  it("opens create and edit dialogs without exposing destructive actions", async () => {
    const user = userEvent.setup();
    render(<StudentEnrollmentsSection />);
    await screen.findByText("Grace Hopper");
    expect(screen.queryByRole("button", { name: /delete|remove/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /enroll student/i }));
    expect(screen.getByRole("dialog", { name: "create enrollment" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /edit enrollment for Grace Hopper/i }));
    expect(screen.getByRole("dialog", { name: "edit enrollment" })).toBeInTheDocument();
  });

  it("reloads and announces successful create and edit mutations", async () => {
    const user = userEvent.setup();
    render(<StudentEnrollmentsSection />);
    await screen.findByText("Grace Hopper");
    await user.click(screen.getByRole("button", { name: /enroll student/i }));
    await user.click(screen.getByRole("button", { name: "Complete create" }));
    expect(await screen.findByText("Student enrolled successfully.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /edit enrollment for Grace Hopper/i }));
    await user.click(screen.getByRole("button", { name: "Complete edit" }));
    expect(await screen.findByText("Enrollment updated successfully.")).toBeInTheDocument();
    await waitFor(() => expect(mockLoadEnrollments).toHaveBeenCalledTimes(3));
  });
});
