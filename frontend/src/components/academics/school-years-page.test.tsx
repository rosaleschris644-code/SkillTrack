import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mockLoadAcademicYearList = vi.fn();
const mockCreateAcademicYear = vi.fn();
const mockUpdateAcademicYear = vi.fn();
const mockActivateAcademicYear = vi.fn();

vi.mock("@/lib/academics/client", () => ({
  loadAcademicYearList: (...args: unknown[]) => mockLoadAcademicYearList(...args),
  createAcademicYear: (...args: unknown[]) => mockCreateAcademicYear(...args),
  updateAcademicYear: (...args: unknown[]) => mockUpdateAcademicYear(...args),
  activateAcademicYear: (...args: unknown[]) => mockActivateAcademicYear(...args),
}));

import { SchoolYearsPage } from "@/components/academics/school-years-page";

const ACTIVE_YEAR = {
  id: 1,
  name: "2026-2027",
  starts_on: "2026-06-01",
  ends_on: "2027-03-31",
  is_active: true,
};

const INACTIVE_YEAR = {
  id: 2,
  name: "2027-2028",
  starts_on: "2027-06-01",
  ends_on: "2028-03-31",
  is_active: false,
};

beforeEach(() => {
  mockLoadAcademicYearList.mockReset();
  mockCreateAcademicYear.mockReset();
  mockUpdateAcademicYear.mockReset();
  mockActivateAcademicYear.mockReset();
});

describe("SchoolYearsPage", () => {
  it("loads with an AbortSignal and shows the loading state", () => {
    mockLoadAcademicYearList.mockReturnValue(new Promise(() => {}));

    render(<SchoolYearsPage />);

    expect(screen.getByText("Loading School Years.")).toBeInTheDocument();
    expect(mockLoadAcademicYearList).toHaveBeenCalledWith(expect.any(AbortSignal));
  });

  it("renders dates and clearly identifies the current School Year", async () => {
    mockLoadAcademicYearList.mockResolvedValue({
      ok: true,
      status: 200,
      data: [ACTIVE_YEAR, INACTIVE_YEAR],
    });

    render(<SchoolYearsPage />);

    const activeRow = (await screen.findByText("2026-2027")).closest("li")!;
    const inactiveRow = screen.getByText("2027-2028").closest("li")!;
    expect(activeRow.querySelector("article")).toBeInTheDocument();
    expect(inactiveRow.querySelector("article")).toBeInTheDocument();
    expect(within(activeRow).getByText("Current School Year")).toBeInTheDocument();
    expect(within(activeRow).getByText("Jun 1, 2026")).toBeInTheDocument();
    expect(
      within(activeRow).getByRole("group", {
        name: "Actions for 2026-2027",
      }),
    ).toBeInTheDocument();
    expect(within(activeRow).queryByRole("button", { name: /activate/i })).not.toBeInTheDocument();
    expect(within(inactiveRow).getByText("Inactive")).toBeInTheDocument();
    expect(within(inactiveRow).getByRole("button", { name: /activate 2027-2028/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /delete/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /deactivate/i })).not.toBeInTheDocument();
  });

  it("shows a truthful empty state without unfinished modules", async () => {
    mockLoadAcademicYearList.mockResolvedValue({ ok: true, status: 200, data: [] });

    render(<SchoolYearsPage />);

    expect(await screen.findByText("No School Years yet.")).toBeInTheDocument();
    expect(screen.queryByText(/coming soon/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/classes/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/sections/i)).not.toBeInTheDocument();
  });

  it("retries after a load failure", async () => {
    mockLoadAcademicYearList
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, status: 200, data: [ACTIVE_YEAR] });
    const user = userEvent.setup();

    render(<SchoolYearsPage />);

    expect(
      await screen.findByText("SkillTrack is temporarily unavailable. Please try again."),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByText("2026-2027")).toBeInTheDocument();
    expect(mockLoadAcademicYearList).toHaveBeenCalledTimes(2);
  });

  it("creates an inactive School Year then refreshes the list", async () => {
    const created = { ...INACTIVE_YEAR, id: 3, name: "2028-2029" };
    mockLoadAcademicYearList.mockResolvedValue({
      ok: true,
      status: 200,
      data: [created],
    });
    mockCreateAcademicYear.mockResolvedValue({
      ok: true,
      status: 201,
      data: created,
    });
    const user = userEvent.setup();

    render(<SchoolYearsPage />);
    await screen.findByText("2028-2029");
    await user.click(screen.getByRole("button", { name: /add school year/i }));
    fireEvent.change(screen.getByLabelText(/^name/i), {
      target: { value: "2028-2029" },
    });
    fireEvent.change(screen.getByLabelText(/start date/i), {
      target: { value: "2028-06-01" },
    });
    fireEvent.change(screen.getByLabelText(/end date/i), {
      target: { value: "2029-03-31" },
    });
    await user.click(screen.getByRole("button", { name: /create school year/i }));

    expect(
      await screen.findByText(/created\. Activate it when it should become current/i),
    ).toBeInTheDocument();
    expect(mockLoadAcademicYearList).toHaveBeenCalledTimes(2);
  });

  it("confirms activation, refreshes, and updates the current-year indicator", async () => {
    const activated = { ...INACTIVE_YEAR, is_active: true };
    mockLoadAcademicYearList
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: [ACTIVE_YEAR, INACTIVE_YEAR],
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: [{ ...ACTIVE_YEAR, is_active: false }, activated],
      });
    mockActivateAcademicYear.mockResolvedValue({
      ok: true,
      status: 200,
      data: activated,
    });
    const user = userEvent.setup();

    render(<SchoolYearsPage />);
    await user.click(
      await screen.findByRole("button", { name: /activate 2027-2028/i }),
    );
    expect(mockActivateAcademicYear).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: /activate school year/i }));

    await waitFor(() => expect(mockLoadAcademicYearList).toHaveBeenCalledTimes(2));
    const updatedRow = (await screen.findByText("2027-2028")).closest("li")!;
    expect(within(updatedRow).getByText("Current School Year")).toBeInTheDocument();
  });
});
