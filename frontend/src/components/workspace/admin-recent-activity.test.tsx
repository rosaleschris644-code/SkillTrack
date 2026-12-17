import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthContextValue } from "@/components/auth/auth-provider";
import { MOCK_USERS } from "@/test/test-utils";
import type { SafeUser } from "@/lib/auth/types";
import type { AuditAction } from "@/lib/audit-logs/types";
import { AdminRecentActivity } from "./admin-recent-activity";

function identity(user: SafeUser | null = MOCK_USERS.ADMIN, isLoggingOut = false): AuthContextValue {
  return { status: user ? "authenticated" : "unauthenticated", user, isLoggingOut, sessionError: null,
    acceptUser: () => {}, reloadSession: async () => {}, logout: async () => true };
}
function view(value = identity()) {
  return <AuthContext.Provider value={value}><AdminRecentActivity /></AuthContext.Provider>;
}
function event(id = 1, action: AuditAction = "USER_ACTIVATED") {
  return { id, event_id: `00000000-0000-4000-8000-${String(id).padStart(12, "0")}`, actor_id: 2,
    actor_role: "ADMIN", action, target_type: "USER", target_id: id,
    recorded_at: "2026-11-14T01:00:00.123456Z", result: "SUCCESS", context: { channel: "ADMIN_UI" } };
}
function response(results: unknown[] = []) {
  return new Response(JSON.stringify({ results, next_cursor: null }));
}
const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });

describe("Admin recent activity", () => {
  it.each(["TEACHER", "STUDENT", "PARENT"] as const)("never requests audit data for %s", (role) => {
    render(view(identity(MOCK_USERS[role])));
    expect(screen.queryByRole("heading", { name: "Recent Activity" })).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("uses the exact bounded successful-events request and preserves server ordering", async () => {
    const records = [5, 4, 3, 2, 1].map((id) => event(id));
    fetchMock.mockResolvedValue(response(records));
    render(view());
    expect(screen.getByRole("status")).toHaveTextContent("Loading recent activity.");
    const list = await screen.findByRole("list", { name: "Recent recorded changes" });
    expect(within(list).getAllByRole("listitem").map((row) => within(row).getByText(/Record #/).textContent))
      .toEqual([5, 4, 3, 2, 1].map((id) => `Record #${id} · Admin #2`));
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith("/api/audit-logs?page_size=5&result=SUCCESS", {
      method: "GET", credentials: "same-origin", cache: "no-store", signal: expect.any(AbortSignal),
    });
    expect(list.querySelectorAll("time")).toHaveLength(5);
    expect(list.querySelector("time")).toHaveAttribute("datetime", records[0].recorded_at);
    expect(list.querySelector("time")?.textContent).toMatch(/Nov 14, 2026/);
    expect(screen.getByRole("link", { name: "View audit logs" })).toHaveAttribute("href", "/workspace/audit-logs");
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByRole("region", { name: "Recent Activity" })).toHaveClass("min-w-0", "max-w-full");
  });

  it.each([
    ["USER_ACTIVATED", "USER", "Account activated"],
    ["USER_DEACTIVATED", "USER", "Account deactivated"],
    ["ENROLLMENT_CREATED", "STUDENT_ENROLLMENT", "Enrollment created"],
    ["ENROLLMENT_TRANSFERRED", "STUDENT_ENROLLMENT", "Enrollment transferred"],
    ["TEACHER_ASSIGNMENT_CHANGED", "TEACHER_CLASS_ASSIGNMENT", "Teacher assignment changed"],
    ["PARENT_LINK_VERIFIED", "PARENT_STUDENT_LINK", "Parent–learner link verified"],
    ["ASSESSMENT_PUBLISHED", "ASSESSMENT", "Assessment published"],
    ["REPORT_APPROVED", "PARENT_REPORT_REQUEST", "Report approved"],
    ["REPORT_REJECTED", "PARENT_REPORT_REQUEST", "Report rejected"],
    ["RECOMMENDATION_APPROVED", "RESULT_RECOMMENDATION", "Recommendation approved"],
    ["CURRICULUM_CHANGED", "SKILL", "Curriculum record changed"],
  ] as const)("accurately describes %s without inventing target names or sub-operations", async (action, target, description) => {
    fetchMock.mockResolvedValue(response([{ ...event(1, action), target_type: target, actor_role: "TEACHER", context: { channel: "TEACHER_UI" } }]));
    render(view());
    expect(await screen.findByText(description)).toBeInTheDocument();
    expect(screen.getByText("Record #1 · Teacher #2")).toBeInTheDocument();
    expect(screen.queryByText("TEACHER_UI")).not.toBeInTheDocument();
    expect(screen.queryByText(/Roster imported|School year activated|Teacher assigned$/)).not.toBeInTheDocument();
  });

  it("shows an honest empty state", async () => {
    fetchMock.mockResolvedValue(response()); render(view());
    expect(await screen.findByText("No successful recorded activity yet.")).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("keeps maximum safe IDs readable without exposing additional context", async () => {
    fetchMock.mockResolvedValue(response([{ ...event(), actor_id: Number.MAX_SAFE_INTEGER, target_id: Number.MAX_SAFE_INTEGER }]));
    render(view());
    const label = await screen.findByText(`Record #${Number.MAX_SAFE_INTEGER} · Admin #${Number.MAX_SAFE_INTEGER}`);
    expect(label.parentElement).toHaveClass("min-w-0", "[overflow-wrap:anywhere]");
    expect(label.closest("li")).toHaveClass("grid", "@min-[28rem]:grid-cols-[minmax(0,1fr)_auto]");
    expect(label.closest("li")?.querySelector("time")).toHaveClass("min-w-0", "[overflow-wrap:anywhere]");
    expect(screen.queryByText("ADMIN_UI")).not.toBeInTheDocument();
  });

  it.each([401, 403, 503])("handles HTTP %s without showing response diagnostics", async (status) => {
    fetchMock.mockResolvedValue(new Response("PRIVATE error details", { status })); render(view());
    expect(await screen.findByRole("alert")).not.toHaveTextContent("PRIVATE");
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    expect(Boolean(screen.queryByRole("button", { name: "Retry recent activity" }))).toBe(status === 503);
  });

  it.each(["invalid JSON", JSON.stringify({ results: [{ ...event(), context: { secret: "PRIVATE" } }], next_cursor: null })])("rejects malformed responses safely: %s", async (body) => {
    fetchMock.mockResolvedValue(new Response(body)); render(view());
    expect(await screen.findByRole("alert")).toHaveTextContent("No records are shown.");
    expect(screen.queryByText(/PRIVATE/)).not.toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("retries a network failure only on explicit request", async () => {
    fetchMock.mockRejectedValueOnce(new Error("PRIVATE")).mockResolvedValueOnce(response([event()]));
    const user = userEvent.setup(); render(view());
    await user.click(await screen.findByRole("button", { name: "Retry recent activity" }));
    expect(await screen.findByText("Account activated")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each(["account", "role", "logout", "anonymous", "unmount"])("aborts and ignores late data after %s change", async (change) => {
    let finish!: (response: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise<Response>((resolve) => { finish = resolve; }))
      .mockResolvedValue(response());
    const rendered = render(view());
    const signal = fetchMock.mock.calls[0][1]?.signal as AbortSignal;
    if (change === "unmount") rendered.unmount();
    else rendered.rerender(view(change === "account" ? identity({ ...MOCK_USERS.ADMIN, id: 123 })
      : change === "role" ? identity(MOCK_USERS.TEACHER)
      : change === "logout" ? identity(MOCK_USERS.ADMIN, true) : identity(null)));
    expect(signal.aborted).toBe(true);
    await act(async () => finish(response([event()])));
    expect(screen.queryByText("Account activated")).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(change === "account" ? 2 : 1);
  });

  it("clears loaded records immediately on identity change and supports later Admin entry", async () => {
    fetchMock.mockResolvedValueOnce(response([event()])).mockResolvedValue(response());
    const rendered = render(view()); await screen.findByText("Account activated");
    rendered.rerender(view(identity(MOCK_USERS.TEACHER)));
    expect(screen.queryByText("Account activated")).not.toBeInTheDocument();
    rendered.rerender(view());
    expect(await screen.findByText("No successful recorded activity yet.")).toBeInTheDocument();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });
});
