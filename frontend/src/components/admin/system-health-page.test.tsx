import { act, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock("@/lib/system-health/client", () => ({ loadSystemHealth: mocks.load }));
import { SystemHealthPage } from "./system-health-page";
import { render } from "@testing-library/react";
import { AuthContext, type AuthContextValue } from "@/components/auth/auth-provider";
import { MOCK_USERS, renderWithAuth } from "@/test/test-utils";
import { validHealth } from "@/lib/system-health/test-fixtures";

beforeEach(() => mocks.load.mockReset());
const renderPage = () => renderWithAuth(<SystemHealthPage />, { user: MOCK_USERS.ADMIN });

describe("Admin System Health", () => {
  it("labels the pilot flow and identifies an excluded provider", async () => {
    const data = validHealth();
    data.question_generation.eligible_flows = { topic: ["GEMINI", "GROQ"] };
    data.question_generation.providers[2].status = "UNKNOWN";
    mocks.load.mockResolvedValue({ ok: true, data });
    renderPage();
    await screen.findByText("Not eligible");
    expect(screen.getAllByText(/Eligible flows: Topic MCQ/)).toHaveLength(2);
  });
  it.each([null, MOCK_USERS.TEACHER, MOCK_USERS.STUDENT, MOCK_USERS.PARENT])("does not fetch diagnostics for unauthorized identities: %s", (user) => {
    renderWithAuth(<SystemHealthPage />, { user });
    expect(screen.getByRole("alert")).toHaveTextContent("only to administrators");
    expect(mocks.load).not.toHaveBeenCalled();
  });
  it("shows loading, then five accurate rows and worker-local limitations from one request", async () => {
    let resolve!: (data: unknown) => void;
    mocks.load.mockReturnValue(new Promise((done) => { resolve = done; }));
    const view = renderPage();
    expect(screen.getByRole("status")).toHaveTextContent("Loading health information.");
    expect(screen.getByRole("button", { name: "Refresh" })).toBeDisabled();
    await act(async () => resolve({ ok: true, data: validHealth() }));
    expect(screen.getAllByRole("term").map((item) => item.textContent)).toEqual(["Application/API", "Database", "Gemini", "Groq", "Cloudflare"]);
    expect(screen.getByText("Temporarily paused")).toBeInTheDocument();
    expect(screen.getByText("Recent success")).toBeInTheDocument();
    expect(screen.getByText("Configured · not checked")).toBeInTheDocument();
    expect(screen.getByText(/Observed 2 seconds before/)).toBeInTheDocument();
    expect(screen.getByText(/local to this application worker/)).toBeInTheDocument();
    expect(screen.getByText(/not guarantee availability/)).toBeInTheDocument();
    expect(view.container.querySelector("time")).toHaveAttribute("dateTime", validHealth().checked_at);
    expect(view.container.querySelector("dl")?.closest(".op-featured")).not.toBeNull();
    expect(view.container.querySelector("dd")).toHaveClass("min-w-0", "break-words");
    expect(mocks.load).toHaveBeenCalledTimes(1);
  });
  it("keeps database failure distinct from a responding API and handles unknown/missing providers", async () => {
    const data = validHealth(); data.database = "UNAVAILABLE";
    data.question_generation.providers = data.question_generation.providers.map((row, index) => ({
      ...row, status: index === 0 ? "NOT_CONFIGURED" : "UNKNOWN", observation_age_seconds: null, cooldown_remaining_seconds: 0,
    }));
    mocks.load.mockResolvedValue({ ok: true, data }); renderPage();
    await screen.findByText("Responding");
    expect(screen.getByText("Unavailable", { exact: true })).toBeInTheDocument();
    expect(screen.getByText("Not configured", { exact: true })).toBeInTheDocument();
    expect(screen.getAllByText("Unknown", { exact: true })).toHaveLength(2);
    expect(screen.queryByText("Online")).not.toBeInTheDocument();
  });
  it.each([401, 403, 404, 502, 503])("shows no fake health information on HTTP %s", async (status) => {
    mocks.load.mockResolvedValue({ ok: false, status }); renderPage();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Health information unavailable.");
    expect(screen.queryByRole("term")).not.toBeInTheDocument();
    if (status === 401) expect(alert).toHaveTextContent("session has expired");
    if (status === 403) expect(alert).toHaveTextContent("only to administrators");
    if (status === 404) expect(alert).toHaveTextContent("not deployed");
  });
  it("refreshes via keyboard, prevents concurrent refresh, and removes stale successes on failure", async () => {
    let resolve!: (value: unknown) => void;
    mocks.load.mockResolvedValueOnce({ ok: true, data: validHealth() }).mockReturnValueOnce(new Promise((done) => { resolve = done; }));
    renderPage(); await screen.findByText("Recent success");
    const user = userEvent.setup();
    const refresh = screen.getByRole("button", { name: "Refresh" });
    refresh.focus(); expect(refresh).toHaveFocus(); await user.keyboard("{Enter}");
    fireEvent.click(refresh); fireEvent.click(refresh);
    expect(mocks.load).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("Recent success")).not.toBeInTheDocument();
    await act(async () => resolve({ ok: false, status: 503 }));
    expect(screen.getByRole("alert")).toHaveTextContent("No previous snapshot");
    expect(screen.queryByText("Last checked:")).not.toBeInTheDocument();
    expect(refresh).toBeEnabled();
  });
  it("recovers from network failure through manual refresh", async () => {
    mocks.load.mockRejectedValueOnce(new TypeError("private network details"))
      .mockResolvedValueOnce({ ok: true, data: validHealth() });
    renderPage();
    expect(await screen.findByRole("alert")).not.toHaveTextContent("private");
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(await screen.findByText("Responding")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
  it("aborts on unmount and ignores a late snapshot", async () => {
    let resolve!: (value: unknown) => void;
    mocks.load.mockReturnValue(new Promise((done) => { resolve = done; }));
    const view = renderPage();
    const signal = mocks.load.mock.calls[0][0] as AbortSignal;
    view.unmount(); expect(signal.aborted).toBe(true);
    await act(async () => resolve({ ok: true, data: validHealth() }));
    expect(screen.queryByRole("term")).not.toBeInTheDocument();
  });
  it("removes the old Admin snapshot and aborts its request when identity changes", async () => {
    let resolve!: (value: unknown) => void;
    mocks.load.mockResolvedValueOnce({ ok: true, data: validHealth() })
      .mockReturnValueOnce(new Promise((done) => { resolve = done; }));
    const value: AuthContextValue = { status: "authenticated", user: MOCK_USERS.ADMIN, sessionError: null,
      isLoggingOut: false, acceptUser: () => {}, reloadSession: async () => {}, logout: async () => true };
    const view = render(<AuthContext.Provider value={value}><SystemHealthPage /></AuthContext.Provider>);
    await screen.findByText("Recent success");
    const first = mocks.load.mock.calls[0][0] as AbortSignal;
    view.rerender(<AuthContext.Provider value={{ ...value, user: { ...MOCK_USERS.ADMIN, id: 90 } }}><SystemHealthPage /></AuthContext.Provider>);
    expect(first.aborted).toBe(true);
    expect(screen.queryByText("Recent success")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Loading health information.");
    await act(async () => resolve({ ok: false, status: 403 }));
    expect(screen.getByRole("alert")).toHaveTextContent("only to administrators");
  });
  it("shows recent failure without exposing raw errors or technical credentials", async () => {
    const data = validHealth();
    data.question_generation.providers[0] = { provider: "GEMINI", status: "RECENT_FAILURE", observation_age_seconds: 3, cooldown_remaining_seconds: 0 };
    mocks.load.mockResolvedValue({ ok: true, data }); renderPage();
    await screen.findByText("Recent failure");
    const row = screen.getByText("Recent failure").closest("dd")!;
    expect(within(row).getByText(/Other providers may still work/)).toBeInTheDocument();
  });
});
