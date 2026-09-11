import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mockActivateAcademicYear = vi.fn();

vi.mock("@/lib/academics/client", () => ({
  activateAcademicYear: (...args: unknown[]) => mockActivateAcademicYear(...args),
}));

import { SchoolYearActivateDialog } from "@/components/academics/school-year-activate-dialog";

const SCHOOL_YEAR = {
  id: 8,
  name: "2027-2028",
  starts_on: "2027-06-01",
  ends_on: "2028-03-31",
  is_active: false,
};

beforeEach(() => mockActivateAcademicYear.mockReset());

function renderDialog(onActivated = vi.fn()) {
  render(
    <SchoolYearActivateDialog
      open
      onOpenChange={vi.fn()}
      academicYear={SCHOOL_YEAR}
      onActivated={onActivated}
    />,
  );
  return onActivated;
}

describe("SchoolYearActivateDialog", () => {
  it("explains the active-year switch and waits for confirmation", () => {
    renderDialog();

    expect(screen.getByRole("heading", { name: /activate this school year/i })).toBeInTheDocument();
    expect(
      screen.getByText(/previously active School Year will be made inactive/i),
    ).toBeInTheDocument();
    expect(mockActivateAcademicYear).not.toHaveBeenCalled();
  });

  it("activates through the dedicated client action", async () => {
    const activated = { ...SCHOOL_YEAR, is_active: true };
    mockActivateAcademicYear.mockResolvedValue({
      ok: true,
      status: 200,
      data: activated,
    });
    const onActivated = vi.fn();
    const user = userEvent.setup();
    renderDialog(onActivated);

    await user.click(screen.getByRole("button", { name: /activate school year/i }));

    await waitFor(() => expect(mockActivateAcademicYear).toHaveBeenCalledTimes(1));
    expect(mockActivateAcademicYear).toHaveBeenCalledWith(
      8,
      expect.any(AbortSignal),
    );
    expect(onActivated).toHaveBeenCalledWith(activated);
  });

  it("prevents duplicate activation and disables controls while pending", async () => {
    let resolveActivation: (value: unknown) => void = () => {};
    mockActivateAcademicYear.mockReturnValue(
      new Promise((resolve) => {
        resolveActivation = resolve;
      }),
    );
    const user = userEvent.setup();
    renderDialog();

    const activate = screen.getByRole("button", { name: /activate school year/i });
    await user.click(activate);
    await user.click(activate);

    expect(mockActivateAcademicYear).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: /cancel/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /activating/i })).toBeDisabled();

    resolveActivation({
      ok: true,
      status: 200,
      data: { ...SCHOOL_YEAR, is_active: true },
    });
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: /activating/i }),
      ).not.toBeInTheDocument(),
    );
  });
});
