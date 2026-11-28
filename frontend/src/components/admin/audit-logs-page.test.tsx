import { act, fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuditLogsPage } from "./audit-logs-page";
import { MOCK_USERS, renderWithAuth } from "@/test/test-utils";
const mocks = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock("@/lib/audit-logs/client", () => ({ loadAuditLogs: mocks.load }));
const row = { id: 2, event_id: "11111111-1111-4111-8111-111111111111", actor_id: 1, actor_role: "ADMIN", action: "USER_ACTIVATED", target_type: "USER", target_id: 3, recorded_at: "2026-11-02T02:00:00Z", result: "SUCCESS", context: { channel: "ADMIN_UI" } };
const result = (rows = [row], cursor: string | null = null) => ({ ok: true, data: {
  results: cursor ? [rows[0], ...Array.from({ length: 24 }, (_, i) => ({ ...row, id: 100 + i, event_id: `11111111-1111-4111-8111-${String(100 + i).padStart(12, "0")}` }))] : rows,
  next_cursor: cursor,
} });
const renderPage = () => renderWithAuth(<AuditLogsPage />, { user: MOCK_USERS.ADMIN });
beforeEach(() => { mocks.load.mockReset(); });
describe("Admin Audit Logs", () => {
  it.each([null, MOCK_USERS.TEACHER, MOCK_USERS.STUDENT, MOCK_USERS.PARENT])("never fetches for unauthorized identity %s", (user) => {
    renderWithAuth(<AuditLogsPage />, { user }); expect(screen.getByRole("alert")).toHaveTextContent("only to active administrators");
    expect(mocks.load).not.toHaveBeenCalled();
  });
  it("does not fetch during logout", () => {
    renderWithAuth(<AuditLogsPage />, { user: MOCK_USERS.ADMIN, authOverrides: { isLoggingOut: true } });
    expect(mocks.load).not.toHaveBeenCalled();
  });
  it("renders actual snapshots in a keyboard-scrollable semantic table with theme support", async () => {
    mocks.load.mockResolvedValue(result()); const view = renderPage();
    expect(await screen.findByRole("table")).toBeInTheDocument();
    const table = screen.getByRole("table");
    expect(within(table).getAllByRole("columnheader").map((item) => item.textContent)).toEqual(["Recorded at", "Action", "Actor", "Target", "Result"]);
    expect(within(table).getByText("Admin · ID 1")).toBeInTheDocument(); expect(within(table).getByText("User · ID 3")).toBeInTheDocument();
    expect(within(table).getByText("Success")).toBeInTheDocument();
    const region = screen.getByRole("region", { name: "Audit history table" }); region.focus(); expect(region).toHaveFocus();
    expect(region).toHaveClass("overflow-x-auto", "max-w-full");
    expect(region.closest(".op-surface")).not.toBeNull();
    expect(view.container.querySelector("time")).toHaveAttribute("datetime", row.recorded_at);
    expect(screen.getByText(/not a tamper-proof ledger/)).toBeInTheDocument();
  });
  it("loads cursor pages without appending duplicates and can return or refresh", async () => {
    mocks.load.mockResolvedValueOnce(result([row], "signed:cursor")).mockResolvedValueOnce(result([{ ...row, id: 1 }]))
      .mockResolvedValueOnce(result([row], "signed:cursor")).mockResolvedValueOnce(result());
    renderPage(); await screen.findByRole("table");
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Next" })); await screen.findByText("Record 1");
    expect(mocks.load.mock.calls[1][0].get("cursor")).toBe("signed:cursor");
    expect(screen.queryByText("Record 2")).not.toBeInTheDocument(); expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Previous" })); await screen.findByText("Record 2");
    fireEvent.click(screen.getByRole("button", { name: "Refresh history" })); await screen.findByRole("table");
    expect(screen.getByText("Page 1")).toBeInTheDocument(); expect(mocks.load).toHaveBeenCalledTimes(4);
  });
  it("applies server filters explicitly, resets pagination and distinguishes filtered empty", async () => {
    mocks.load.mockResolvedValueOnce(result([row], "signed:cursor")).mockResolvedValueOnce(result())
      .mockResolvedValueOnce(result([])).mockResolvedValueOnce(result([]));
    renderPage(); await screen.findByRole("table");
    fireEvent.click(screen.getByRole("button", { name: "Next" })); await screen.findByText("Page 2"); await screen.findByRole("table");
    fireEvent.change(screen.getByLabelText("Action"), { target: { value: "REPORT_APPROVED" } });
    fireEvent.change(screen.getByLabelText("Actor ID"), { target: { value: "7" } });
    expect(mocks.load).toHaveBeenCalledTimes(2);
    fireEvent.submit(screen.getByRole("form", { name: "Audit filters" }));
    await screen.findByText("No audit records match these filters.");
    expect(mocks.load.mock.calls[2][0].toString()).toBe("action=REPORT_APPROVED&actor_id=7"); expect(screen.getByText("Page 1")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));
    await screen.findByText("No audit records on this page."); expect(mocks.load.mock.calls[3][0].toString()).toBe("");
  });
  it.each([400, 401, 403, 502, 503])("does not retain prior data on HTTP %s and provides recovery", async (status) => {
    mocks.load.mockResolvedValueOnce(result()).mockResolvedValueOnce({ ok: false, status });
    renderPage(); await screen.findByRole("table"); fireEvent.click(screen.getByRole("button", { name: "Refresh history" }));
    await screen.findByRole("alert"); expect(screen.queryByRole("table")).not.toBeInTheDocument();
    if (status === 401) expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
    else expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled();
  });
  it("aborts stale filter requests and ignores late resolution after unmount", async () => {
    let resolve!: (value: unknown) => void;
    mocks.load.mockReturnValueOnce(new Promise((done) => { resolve = done; })).mockResolvedValueOnce(result([]));
    const view = renderPage(); const signal = mocks.load.mock.calls[0][1];
    expect(screen.getByRole("status")).toHaveTextContent("Loading audit history.");
    fireEvent.click(screen.getByRole("button", { name: "Reset filters" })); await screen.findByText("No audit records on this page.");
    expect(signal.aborted).toBe(true); await act(async () => resolve(result()));
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    const current = mocks.load.mock.calls[1][1]; view.unmount(); expect(current.aborted).toBe(true);
  });
  it("isolates thrown network details and supports retry", async () => {
    mocks.load.mockRejectedValueOnce(new Error("PRIVATE")).mockResolvedValueOnce(result()); renderPage();
    expect(await screen.findByRole("alert")).not.toHaveTextContent("PRIVATE");
    fireEvent.click(screen.getByRole("button", { name: "Try again" })); expect(await screen.findByRole("table")).toBeInTheDocument();
  });
});
