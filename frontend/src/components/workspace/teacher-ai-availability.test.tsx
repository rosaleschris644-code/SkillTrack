import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const available = vi.hoisted(() => ({ loadAiAvailability: vi.fn() }));
vi.mock("@/lib/system-health/ai-availability-client", () => available);
import { TeacherAiAvailability } from "./teacher-ai-availability";

beforeEach(() => {
  available.loadAiAvailability.mockReset();
});
afterEach(() => vi.restoreAllMocks());
const refresh = () => screen.getByRole("button", { name: "Refresh AI service status" });

describe("Teacher AI status snapshot", () => {
  it.each([["ONLINE","Online"],["LIMITED","Limited"],["OFFLINE","Offline"],["UNKNOWN","Unknown"]])(
    "labels %s accessibly", async (status, label) => {
      available.loadAiAvailability.mockResolvedValue({ status, valid_for_seconds: 120 });
      render(<TeacherAiAvailability />);
      expect(screen.getByRole("status")).toHaveTextContent("Checking AI status");
      expect(await screen.findByText(label, { exact: true })).toBeVisible();
    },
  );

  it("permits one keyboard refresh and blocks duplicate reads while checking", async () => {
    let settle!: (data: unknown) => void;
    available.loadAiAvailability.mockResolvedValueOnce({ status: "ONLINE", valid_for_seconds: 120 })
      .mockReturnValueOnce(new Promise(done => { settle = done; }));
    const user = userEvent.setup();
    render(<TeacherAiAvailability />);
    await screen.findByText("Online", { exact: true });
    refresh().focus();
    await user.keyboard("{Enter}");
    fireEvent.click(refresh());
    expect(available.loadAiAvailability).toHaveBeenCalledTimes(2);
    expect(refresh()).toBeDisabled();
    await act(async () => settle(null));
    expect(await screen.findByText("Unknown", { exact: true })).toBeVisible();
  });

  it("invalidates a suspended snapshot on visibility restoration, without a polling request", async () => {
    const now = vi.spyOn(Date, "now");
    now.mockReturnValue(1_000);
    available.loadAiAvailability.mockResolvedValue({ status: "ONLINE", valid_for_seconds: 1 });
    render(<TeacherAiAvailability />);
    await screen.findByText("Online", { exact: true });
    now.mockReturnValue(2_001);
    fireEvent(document, new Event("visibilitychange"));
    expect(screen.getByText("Unknown", { exact: true })).toBeVisible();
    expect(available.loadAiAvailability).toHaveBeenCalledTimes(1);
  });

  it("deducts elapsed request time and keeps an expired receipt from becoming Online", async () => {
    const now = vi.spyOn(Date, "now").mockReturnValue(1_000);
    available.loadAiAvailability.mockImplementation(async () => {
      now.mockReturnValue(2_010);
      return { status: "ONLINE", valid_for_seconds: 1 };
    });
    render(<TeacherAiAvailability />);
    expect(await screen.findByText("Unknown", { exact: true })).toBeVisible();
    expect(screen.queryByText("Online", { exact: true })).not.toBeInTheDocument();
  });

  it("expires a snapshot on the local timer without a new read", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date", "performance"] });
    try {
      available.loadAiAvailability.mockResolvedValue({ status: "ONLINE", valid_for_seconds: 1 });
      render(<TeacherAiAvailability />);
      await act(async () => {});
      expect(screen.getByText("Online", { exact: true })).toBeVisible();
      await act(async () => { vi.advanceTimersByTime(1_001); });
      expect(screen.getByText("Unknown", { exact: true })).toBeVisible();
      expect(available.loadAiAvailability).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("aborts the pending read on departure", async () => {
    available.loadAiAvailability.mockReturnValue(new Promise(() => {}));
    const view = render(<TeacherAiAvailability />);
    await waitFor(() => expect(available.loadAiAvailability).toHaveBeenCalledTimes(1));
    const signal = available.loadAiAvailability.mock.calls[0][0] as AbortSignal;
    view.unmount();
    expect(signal.aborted).toBe(true);
  });
});
