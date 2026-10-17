import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ load: vi.fn(), read: vi.fn() }));
vi.mock("@/lib/notifications/client", () => ({ loadNotifications: mocks.load, markNotificationRead: mocks.read }));
import { NotificationCenter } from "./notification-center";
import { AuthContext, type AuthContextValue } from "@/components/auth/auth-provider";
import { MOCK_USERS, renderWithAuth } from "@/test/test-utils";

const row = (id = 1) => ({ id, kind: "STUDENT_ASSIGNED" as const, occurred_at: "2026-10-17T01:00:00Z", title: `Assigned ${id}`,
  detail: "An assessment has been assigned to you.", href: "/workspace/assigned", read_at: null as string | null });
const page = (results = [row()], next_cursor: string | null = null) => ({ ok: true, data: { results, next_cursor } });
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
}
const open = () => fireEvent.click(screen.getByRole("button", { name: "Open notifications" }));
beforeEach(() => { mocks.load.mockReset().mockResolvedValue(page([])); mocks.read.mockReset(); });

describe("Notification center", () => {
  it.each(["ADMIN", "TEACHER", "STUDENT", "PARENT"] as const)("shows the bell for %s without fetching on unrelated renders", (role) => {
    renderWithAuth(<NotificationCenter />, { user: MOCK_USERS[role] });
    expect(screen.getByRole("button", { name: "Open notifications" })).toBeInTheDocument();
    expect(mocks.load).not.toHaveBeenCalled();
    expect(mocks.read).not.toHaveBeenCalled();
  });
  it("renders nothing without a signed-in identity", () => {
    renderWithAuth(<NotificationCenter />, { user: null });
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
  it("fetches only on open, shows loading then an empty inbox, and never marks read automatically", async () => {
    const current = deferred<ReturnType<typeof page>>(); mocks.load.mockReturnValue(current.promise);
    renderWithAuth(<NotificationCenter />, { user: MOCK_USERS.STUDENT }); open();
    expect(await screen.findByText("Loading notifications…")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(mocks.load).toHaveBeenCalledTimes(1);
    await act(async () => current.resolve(page([])));
    expect(screen.getByText("No notifications yet.")).toBeInTheDocument();
    expect(mocks.read).not.toHaveBeenCalled();
  });
  it("renders semantic metadata, read state, safe links, time and wrapping", async () => {
    mocks.load.mockResolvedValue(page([row(), { ...row(2), read_at: "2026-10-17T02:00:00Z" }]));
    renderWithAuth(<NotificationCenter />, { user: MOCK_USERS.STUDENT }); open();
    const list = await screen.findByRole("list", { name: "Notifications" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByRole("link", { name: "Assigned 1" })).toHaveAttribute("href", "/workspace/assigned");
    expect(list.querySelector("time")).toHaveAttribute("dateTime", row().occurred_at);
    expect(screen.getByText("Unread")).toBeInTheDocument(); expect(screen.getByText("Read", { exact: true })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Assigned 1" })).toHaveClass("break-words", "max-w-full", "dark:text-sky-200");
    expect(screen.getByRole("dialog")).toHaveClass("max-w-xl", "dark:border-sky-900/50");
  });
  it("updates only a server-confirmed receipt and restores usable keyboard focus", async () => {
    const current = deferred<{ ok: true; data: ReturnType<typeof row> }>();
    mocks.load.mockResolvedValue(page()); mocks.read.mockReturnValue(current.promise);
    renderWithAuth(<NotificationCenter />, { user: MOCK_USERS.STUDENT }); open();
    const button = await screen.findByRole("button", { name: "Mark as read: Assigned 1" });
    button.focus(); fireEvent.click(button); fireEvent.click(button);
    expect(mocks.read).toHaveBeenCalledTimes(1); expect(screen.getByText("Unread")).toBeInTheDocument();
    await act(async () => current.resolve({ ok: true, data: { ...row(), read_at: "2026-10-17T02:00:00Z" } }));
    expect(screen.getByText("Read", { exact: true })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Mark as read:/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh" })).toHaveFocus();
    expect(screen.getByText("Notification marked as read.")).toHaveAttribute("role", "status");
  });
  it("preserves unread state when grading-independent receipt saving fails", async () => {
    mocks.load.mockResolvedValue(page()); mocks.read.mockResolvedValue({ ok: false, status: 503 });
    renderWithAuth(<NotificationCenter />, { user: MOCK_USERS.STUDENT }); open();
    fireEvent.click(await screen.findByRole("button", { name: "Mark as read: Assigned 1" }));
    await screen.findByRole("alert"); expect(screen.getByText("Unread")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("could not be marked as read");
  });
  it("clears inaccessible notifications after a revoked-source read failure", async () => {
    mocks.load.mockResolvedValue(page()); mocks.read.mockResolvedValue({ ok: false, status: 404 });
    renderWithAuth(<NotificationCenter />, { user: MOCK_USERS.STUDENT }); open();
    fireEvent.click(await screen.findByRole("button", { name: "Mark as read: Assigned 1" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("no longer available");
    expect(screen.queryByRole("link", { name: "Assigned 1" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh" })).toHaveFocus();
  });
  it.each([[401, "session has expired"], [403, "unavailable for this account"], [404, "not available on this server yet"], [502, "could not be validated"], [503, "could not be loaded"]])("shows safe HTTP %s failures with retry", async (status, text) => {
    mocks.load.mockResolvedValueOnce({ ok: false, status }).mockResolvedValueOnce(page());
    renderWithAuth(<NotificationCenter />, { user: MOCK_USERS.STUDENT }); open();
    expect(await screen.findByRole("alert")).toHaveTextContent(String(text));
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("link", { name: "Assigned 1" })).toBeInTheDocument();
  });
  it("clears old data during refresh and does not retain it after failure", async () => {
    mocks.load.mockResolvedValueOnce(page()).mockResolvedValueOnce({ ok: false, status: 503 });
    renderWithAuth(<NotificationCenter />, { user: MOCK_USERS.STUDENT }); open();
    await screen.findByRole("link", { name: "Assigned 1" }); fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(screen.queryByRole("link", { name: "Assigned 1" })).not.toBeInTheDocument();
    await screen.findByRole("alert"); expect(mocks.load).toHaveBeenCalledTimes(2);
  });
  it("loads the next cursor explicitly without duplicating prior items", async () => {
    mocks.load.mockResolvedValueOnce(page([row()], "cursor-2")).mockResolvedValueOnce(page([row(), row(2)]));
    renderWithAuth(<NotificationCenter />, { user: MOCK_USERS.STUDENT }); open();
    fireEvent.click(await screen.findByRole("button", { name: "Load more" }));
    await screen.findByRole("link", { name: "Assigned 2" });
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(mocks.load.mock.calls[1][1]).toBe("cursor-2");
  });
  it("supports keyboard opening, Escape, focus restoration, and ignores a cancelled late response", async () => {
    const current = deferred<ReturnType<typeof page>>(); mocks.load.mockReturnValueOnce(current.promise);
    const user = userEvent.setup(); renderWithAuth(<NotificationCenter />, { user: MOCK_USERS.STUDENT });
    const trigger = screen.getByRole("button", { name: "Open notifications" }); trigger.focus();
    await user.keyboard("{Enter}"); await screen.findByRole("dialog");
    const signal = mocks.load.mock.calls[0][0] as AbortSignal;
    await user.keyboard("{Escape}"); await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(signal.aborted).toBe(true); expect(trigger).toHaveFocus();
    await act(async () => current.resolve(page()));
    open(); expect(await screen.findByText("No notifications yet.")).toBeInTheDocument();
    expect(screen.queryByText("Assigned 1")).not.toBeInTheDocument();
  });
  it("aborts on identity change and unmount and never shows the previous user's list", async () => {
    const current = deferred<ReturnType<typeof page>>(); mocks.load.mockReturnValueOnce(current.promise);
    const value: AuthContextValue = { status: "authenticated", user: MOCK_USERS.STUDENT, sessionError: null,
      isLoggingOut: false, acceptUser: () => {}, reloadSession: async () => {}, logout: async () => true };
    const view = render(<AuthContext.Provider value={value}><NotificationCenter /></AuthContext.Provider>); open();
    const signal = mocks.load.mock.calls[0][0] as AbortSignal;
    view.rerender(<AuthContext.Provider value={{ ...value, user: { ...MOCK_USERS.STUDENT, id: 99 } }}><NotificationCenter /></AuthContext.Provider>);
    expect(signal.aborted).toBe(true); expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await act(async () => current.resolve(page()));
    open(); expect(await screen.findByText("No notifications yet.")).toBeInTheDocument();
    expect(screen.queryByText("Assigned 1")).not.toBeInTheDocument();
    const pending = deferred<ReturnType<typeof page>>(); mocks.load.mockReturnValueOnce(pending.promise);
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    const nextSignal = mocks.load.mock.calls[2][0] as AbortSignal; view.unmount(); expect(nextSignal.aborted).toBe(true);
    await act(async () => pending.resolve(page()));
  });
  it("ignores an old rejected request after close and a new successful open", async () => {
    const old = deferred<ReturnType<typeof page>>(); mocks.load.mockReturnValueOnce(old.promise).mockResolvedValueOnce(page());
    renderWithAuth(<NotificationCenter />, { user: MOCK_USERS.STUDENT }); open(); await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    open(); await screen.findByRole("link", { name: "Assigned 1" });
    await act(async () => old.reject(new Error("PRIVATE old failure")));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Assigned 1" })).toBeInTheDocument();
  });
  it("aborts a pending read and clears all data immediately on logout", async () => {
    const pending = deferred<{ ok: true; data: ReturnType<typeof row> }>();
    mocks.load.mockResolvedValue(page()); mocks.read.mockReturnValue(pending.promise);
    const value: AuthContextValue = { status: "authenticated", user: MOCK_USERS.STUDENT, sessionError: null,
      isLoggingOut: false, acceptUser: () => {}, reloadSession: async () => {}, logout: async () => true };
    const view = render(<AuthContext.Provider value={value}><NotificationCenter /></AuthContext.Provider>); open();
    fireEvent.click(await screen.findByRole("button", { name: "Mark as read: Assigned 1" }));
    const signal = mocks.read.mock.calls[0][1] as AbortSignal;
    view.rerender(<AuthContext.Provider value={{ ...value, isLoggingOut: true }}><NotificationCenter /></AuthContext.Provider>);
    expect(signal.aborted).toBe(true); expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open notifications" })).not.toBeInTheDocument();
    await act(async () => pending.resolve({ ok: true, data: { ...row(), read_at: row().occurred_at } }));
    expect(screen.queryByText("Notification marked as read.")).not.toBeInTheDocument();
  });
});
