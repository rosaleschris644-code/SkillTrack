import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { AuthContext, type AuthContextValue } from "@/components/auth/auth-provider";
import { StudentIntegrityDisclosure, TeacherIntegrityPanel, TeacherIntegritySetting } from "./assessment-integrity";
import type { SkillTrackRole } from "@/lib/auth/types";

const mocks = vi.hoisted(() => ({ loadStudentIntegrityPolicy: vi.fn(), loadTeacherIntegrityPolicy: vi.fn(),
  loadTeacherIntegritySummary: vi.fn(), recordStudentIntegritySignal: vi.fn(), updateTeacherIntegrityPolicy: vi.fn() }));
vi.mock("@/lib/assessments/integrity-client", () => mocks);

const policy = { tracking_enabled: true, attempt_id: 41, event_type: "PAGE_HIDDEN", max_events: 200,
  recorded_count: 0, limit_reached: false, recording_allowed: true, unavailable_reason: null };
const eventId = "4fa31f33-7748-4afc-b84c-19c619223565";
const timestamp = "2026-10-17T08:00:00.123456Z";
const summary = { tracking_enabled: true, recorded_count: 1, max_events: 200, limit_reached: false,
  events: [{ recorded_at: timestamp }] };
const ok = (data: unknown) => ({ ok: true, status: 200, data });
function auth(role: SkillTrackRole, id = 2): AuthContextValue {
  return { status: "authenticated", user: { id, role, username: "synthetic", first_name: "", last_name: "" },
    isLoggingOut: false, sessionError: null, acceptUser: vi.fn(), reloadSession: vi.fn(), logout: vi.fn() };
}
function session(children: ReactNode, value = auth("TEACHER")) {
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
let visibility: DocumentVisibilityState;
function changeVisibility(state: DocumentVisibilityState) {
  visibility = state;
  fireEvent(document, new Event("visibilitychange"));
}
async function disclosureReady() {
  await screen.findByText("Page-visibility recording enabled");
  // The notice must commit before the passive effect installs collection.
  // Flush that effect explicitly before simulating a later browser transition.
  await act(async () => {});
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}
beforeEach(() => {
  vi.resetAllMocks();
  visibility = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  vi.stubGlobal("crypto", { randomUUID: vi.fn().mockReturnValue(eventId) });
  mocks.loadStudentIntegrityPolicy.mockResolvedValue(ok(policy));
  mocks.loadTeacherIntegrityPolicy.mockResolvedValue(ok({ tracking_enabled: false }));
  mocks.updateTeacherIntegrityPolicy.mockImplementation((_id, body) => Promise.resolve(ok(body)));
  mocks.loadTeacherIntegritySummary.mockResolvedValue(ok(summary));
  mocks.recordStudentIntegritySignal.mockResolvedValue({ ok: true, status: 201, data: { limit_reached: false } });
});
afterEach(() => vi.unstubAllGlobals());

describe("Teacher tracking opt-in", () => {
  it("loads the authoritative OFF setting and saves only an explicit Teacher change", async () => {
    render(session(<TeacherIntegritySetting assessmentId={8} ownerId={2} status="DRAFT" />));
    const checkbox = screen.getByRole("checkbox", { name: "Track when students leave the assessment page" });
    expect(checkbox).toBeDisabled();
    await waitFor(() => expect(checkbox).toBeEnabled());
    expect(checkbox).not.toBeChecked();
    expect(mocks.updateTeacherIntegrityPolicy).not.toHaveBeenCalled();
    await userEvent.click(checkbox);
    await waitFor(() => expect(checkbox).toBeChecked());
    expect(mocks.updateTeacherIntegrityPolicy).toHaveBeenCalledExactlyOnceWith(8, { tracking_enabled: true }, expect.any(AbortSignal));
    await userEvent.click(checkbox);
    await waitFor(() => expect(checkbox).not.toBeChecked());
  });
  it("shows an authoritative existing opt-in without automatically saving", async () => {
    mocks.loadTeacherIntegrityPolicy.mockResolvedValueOnce(ok({ tracking_enabled: true }));
    render(session(<TeacherIntegritySetting assessmentId={8} ownerId={2} status="DRAFT" />));
    await waitFor(() => expect(screen.getByRole("checkbox")).toBeChecked());
    expect(mocks.updateTeacherIntegrityPolicy).not.toHaveBeenCalled();
  });
  it.each(["PUBLISHED", "CLOSED", "ARCHIVED", "FOR_REVIEW", "APPROVED", undefined] as const)("is read-only in %s", async (status) => {
    mocks.loadTeacherIntegrityPolicy.mockResolvedValueOnce(ok({ tracking_enabled: true }));
    render(session(<TeacherIntegritySetting assessmentId={8} status={status} />));
    await waitFor(() => expect(screen.getByRole("checkbox")).toBeChecked());
    expect(screen.getByRole("checkbox")).toBeDisabled();
    await userEvent.click(screen.getByRole("checkbox"));
    expect(mocks.updateTeacherIntegrityPolicy).not.toHaveBeenCalled();
  });
  it("keeps new drafts OFF until creation and denies nonowners and other roles", () => {
    const { rerender } = render(session(<TeacherIntegritySetting status="DRAFT" />));
    expect(screen.getByRole("checkbox")).toBeDisabled();
    expect(screen.getByRole("checkbox")).not.toBeChecked();
    expect(mocks.loadTeacherIntegrityPolicy).not.toHaveBeenCalled();
    for (const value of [auth("ADMIN"), auth("STUDENT"), auth("PARENT"), auth("TEACHER", 3)]) {
      rerender(session(<TeacherIntegritySetting assessmentId={8} ownerId={2} status="DRAFT" />, value));
      expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    }
  });
  it("disables pending saves, avoids duplicates and requires authoritative reload after failure", async () => {
    const pending = deferred<unknown>();
    mocks.updateTeacherIntegrityPolicy.mockReturnValueOnce(pending.promise);
    render(session(<TeacherIntegritySetting assessmentId={8} status="DRAFT" />));
    const checkbox = screen.getByRole("checkbox");
    await waitFor(() => expect(checkbox).toBeEnabled());
    await userEvent.click(checkbox);
    expect(checkbox).toBeDisabled();
    await userEvent.click(checkbox);
    expect(mocks.updateTeacherIntegrityPolicy).toHaveBeenCalledOnce();
    await act(async () => pending.resolve({ ok: false, status: 409, error: null }));
    expect(screen.getByText(/no longer editable/)).toBeInTheDocument();
    expect(checkbox).toBeDisabled();
    mocks.loadTeacherIntegrityPolicy.mockResolvedValueOnce(ok({ tracking_enabled: true }));
    await userEvent.click(screen.getByRole("button", { name: "Reload tracking setting" }));
    await waitFor(() => expect(checkbox).toBeChecked());
  });
  it("handles GET failure and aborts a save on unmount", async () => {
    mocks.loadTeacherIntegrityPolicy.mockResolvedValueOnce({ ok: false, status: 401, error: null });
    const { unmount } = render(session(<TeacherIntegritySetting assessmentId={8} status="DRAFT" />));
    expect(await screen.findByText(/session has expired/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Reload tracking setting" }));
    await waitFor(() => expect(screen.getByRole("checkbox")).toBeEnabled());
    mocks.updateTeacherIntegrityPolicy.mockReturnValueOnce(new Promise(() => {}));
    await userEvent.click(screen.getByRole("checkbox"));
    const signal = mocks.updateTeacherIntegrityPolicy.mock.calls[0][2] as AbortSignal;
    unmount();
    expect(signal.aborted).toBe(true);
  });
});

describe("Student disclosure and best-effort visibility collection", () => {
  const student = (active = true, canRecord = () => true, id = 9) =>
    session(<StudentIntegrityDisclosure assignmentId={id} active={active} canRecord={canRecord} />, auth("STUDENT", 3));
  it("discloses before collection and records only a visible-to-hidden transition with exact Attempt and UUID", async () => {
    const pending = deferred<unknown>();
    mocks.loadStudentIntegrityPolicy.mockReturnValueOnce(pending.promise);
    render(student());
    changeVisibility("hidden");
    expect(mocks.recordStudentIntegritySignal).not.toHaveBeenCalled();
    await act(async () => pending.resolve(ok(policy)));
    expect(screen.getByRole("complementary", { name: "Page-visibility recording notice" })).toHaveTextContent(/normal browser or mobile behavior/);
    expect(screen.getByText(/Signals do not affect scores or automatically submit work/)).toBeInTheDocument();
    changeVisibility("hidden");
    fireEvent(window, new Event("blur"));
    expect(mocks.recordStudentIntegritySignal).not.toHaveBeenCalled();
    changeVisibility("visible"); changeVisibility("hidden"); changeVisibility("hidden");
    await waitFor(() => expect(mocks.recordStudentIntegritySignal).toHaveBeenCalledOnce());
    expect(mocks.recordStudentIntegritySignal).toHaveBeenCalledWith(9,
      { attempt_id: 41, event_id: eventId, event_type: "PAGE_HIDDEN" }, expect.any(AbortSignal));
  });
  it("generates a distinct UUID for each subsequent transition, not duplicate hidden notifications", async () => {
    const second = "00000000-0000-4000-8000-000000000002";
    vi.mocked(crypto.randomUUID).mockReturnValueOnce(eventId).mockReturnValueOnce(second);
    render(student()); await disclosureReady();
    changeVisibility("hidden"); changeVisibility("hidden");
    changeVisibility("visible"); changeVisibility("hidden");
    expect(mocks.recordStudentIntegritySignal).toHaveBeenCalledTimes(2);
    expect(mocks.recordStudentIntegritySignal.mock.calls.map((row) => row[1].event_id)).toEqual([eventId, second]);
  });
  it("does not record initial hidden mount, input focus, disabled tracking or inactive answering", async () => {
    visibility = "hidden";
    const { rerender } = render(student());
    await disclosureReady();
    changeVisibility("hidden"); fireEvent(document, new Event("focusin"));
    expect(mocks.recordStudentIntegritySignal).not.toHaveBeenCalled();
    rerender(student(false)); changeVisibility("visible"); changeVisibility("hidden");
    expect(mocks.recordStudentIntegritySignal).not.toHaveBeenCalled();
  });
  it.each([
    { ...policy, tracking_enabled: false, event_type: null, max_events: null, recording_allowed: false, unavailable_reason: "integrity.tracking_disabled" },
    { ...policy, attempt_id: null, recording_allowed: false, unavailable_reason: "integrity.attempt_unavailable" },
    { ...policy, recording_allowed: false, unavailable_reason: "assignment.not_started" },
    { ...policy, recording_allowed: false, unavailable_reason: "assignment.expired" },
    { ...policy, recording_allowed: false, unavailable_reason: "integrity.attempt_terminal" },
    { ...policy, recording_allowed: false, limit_reached: true, recorded_count: 200, unavailable_reason: "integrity.limit_reached" },
  ])("never installs an actionable collector for ineligible policy %j", async (data) => {
    mocks.loadStudentIntegrityPolicy.mockResolvedValueOnce(ok(data));
    render(student());
    await waitFor(() => expect(screen.queryByText(/Checking page-visibility/)).not.toBeInTheDocument());
    changeVisibility("hidden");
    expect(mocks.recordStudentIntegritySignal).not.toHaveBeenCalled();
  });
  it("respects synchronous submission/timer gates and cleans up listeners and requests", async () => {
    let allowed = true;
    const { unmount } = render(student(true, () => allowed));
    await disclosureReady();
    allowed = false; changeVisibility("hidden");
    expect(mocks.recordStudentIntegritySignal).not.toHaveBeenCalled();
    allowed = true; changeVisibility("visible");
    mocks.recordStudentIntegritySignal.mockReturnValueOnce(new Promise(() => {}));
    changeVisibility("hidden");
    const signal = mocks.recordStudentIntegritySignal.mock.calls[0][2] as AbortSignal;
    unmount();
    expect(signal.aborted).toBe(true);
    changeVisibility("visible"); changeVisibility("hidden");
    expect(mocks.recordStudentIntegritySignal).toHaveBeenCalledOnce();
  });
  it.each([409, 429, 503])("pauses after HTTP %s without retrying or retargeting to a new Attempt", async (status) => {
    mocks.recordStudentIntegritySignal.mockResolvedValueOnce({ ok: false, status, error: null });
    render(student()); await disclosureReady();
    changeVisibility("hidden");
    await screen.findByText(/Recording is paused/);
    changeVisibility("visible"); changeVisibility("hidden");
    expect(mocks.recordStudentIntegritySignal).toHaveBeenCalledOnce();
    expect(mocks.loadStudentIntegrityPolicy).toHaveBeenCalledOnce();
  });
  it("isolates thrown network errors and stops at a confirmed server cap", async () => {
    mocks.recordStudentIntegritySignal.mockRejectedValueOnce(new TypeError("private"));
    const { unmount } = render(student()); await disclosureReady();
    changeVisibility("hidden"); await screen.findByText(/Recording is paused/);
    expect(screen.queryByText("private")).not.toBeInTheDocument(); unmount();
    mocks.recordStudentIntegritySignal.mockResolvedValueOnce({ ok: true, status: 201, data: { limit_reached: true } });
    render(student()); await disclosureReady();
    changeVisibility("visible"); changeVisibility("hidden"); await screen.findByText(/Recording is paused/);
    changeVisibility("visible"); changeVisibility("hidden");
    expect(mocks.recordStudentIntegritySignal).toHaveBeenCalledTimes(2);
  });
  it("reloads exact policy after a retake remount; old and new Attempts are never substituted", async () => {
    const first = render(student()); await disclosureReady();
    changeVisibility("hidden"); first.unmount();
    mocks.loadStudentIntegrityPolicy.mockResolvedValueOnce(ok({ ...policy, attempt_id: 42 }));
    visibility = "visible";
    render(student()); await disclosureReady(); changeVisibility("hidden");
    expect(mocks.recordStudentIntegritySignal.mock.calls.map((row) => row[1].attempt_id)).toEqual([41, 42]);
  });
  it("ignores stale policy responses after account changes and stops during logout", async () => {
    const first = deferred<unknown>(); mocks.loadStudentIntegrityPolicy.mockReturnValueOnce(first.promise);
    const { rerender } = render(student());
    const oldSignal = mocks.loadStudentIntegrityPolicy.mock.calls[0][1] as AbortSignal;
    rerender(session(<StudentIntegrityDisclosure assignmentId={9} active canRecord={() => true} />, auth("STUDENT", 4)));
    await disclosureReady();
    expect(oldSignal.aborted).toBe(true);
    await act(async () => first.resolve(ok({ ...policy, attempt_id: 100 })));
    rerender(session(<StudentIntegrityDisclosure assignmentId={9} active canRecord={() => true} />,
      { ...auth("STUDENT", 4), isLoggingOut: true }));
    changeVisibility("hidden"); expect(mocks.recordStudentIntegritySignal).not.toHaveBeenCalled();
    expect(screen.queryByText("Page-visibility recording enabled")).not.toBeInTheDocument();
  });
  it("fails open for assessment work but closed for telemetry when policy loading fails", async () => {
    mocks.loadStudentIntegrityPolicy.mockResolvedValueOnce({ ok: false, status: 503, error: null });
    render(student()); await screen.findByText(/recording is unavailable/);
    changeVisibility("hidden"); expect(mocks.recordStudentIntegritySignal).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Check recording setting again" }));
    await disclosureReady();
    expect(mocks.loadStudentIntegrityPolicy).toHaveBeenCalledTimes(2);
  });
});

describe("Teacher exact-submission integrity summary", () => {
  it("loads only the exact Submission and exposes keyboard-expandable server timestamps", async () => {
    render(session(<TeacherIntegrityPanel assessmentId={8} submissionId={88} />));
    expect(await screen.findByText("Recorded page-hidden signals:", { exact: false })).toBeInTheDocument();
    expect(mocks.loadTeacherIntegritySummary).toHaveBeenCalledExactlyOnceWith(8, 88, expect.any(AbortSignal));
    expect(screen.getByText(/Missing signals do not prove uninterrupted attention/)).toBeInTheDocument();
    const control = screen.getByText("Recorded at — view timestamps");
    expect(control.closest("details")).not.toHaveAttribute("open");
    control.focus(); await userEvent.keyboard("{Enter}");
    // jsdom does not implement Enter activation for native summary; click
    // exercises its built-in toggle while tabIndex remains native keyboard UI.
    await userEvent.click(control);
    expect(control.closest("details")).toHaveAttribute("open");
    expect(screen.getByRole("list", { name: "Recorded at timestamps" })).toHaveAttribute("tabindex", "0");
    expect(document.querySelector("time")).toHaveAttribute("datetime", timestamp);
  });
  it.each([
    { tracking_enabled: false, recorded_count: 0, max_events: null, limit_reached: false, events: [] },
    { tracking_enabled: true, recorded_count: 0, max_events: 200, limit_reached: false, events: [] },
    { tracking_enabled: true, recorded_count: 200, max_events: 200, limit_reached: true,
      events: Array.from({ length: 200 }, () => ({ recorded_at: timestamp })) },
  ])("handles disabled, empty and capped states honestly", async (data) => {
    mocks.loadTeacherIntegritySummary.mockResolvedValueOnce(ok(data));
    render(session(<TeacherIntegrityPanel assessmentId={8} submissionId={88} />));
    expect(await screen.findByText(`Tracking ${data.tracking_enabled ? "enabled" : "disabled"}`)).toBeInTheDocument();
    if (!data.tracking_enabled) expect(screen.queryByText(/view timestamps/)).not.toBeInTheDocument();
    else if (!data.recorded_count) expect(screen.getByText("No page-hidden signals recorded.")).toBeInTheDocument();
    else { expect(screen.getByText(/not a count of every page departure/)).toBeInTheDocument(); expect(document.querySelectorAll("time")).toHaveLength(200); }
  });
  it("supports safe error/retry and does not display a previous Submission after navigation", async () => {
    mocks.loadTeacherIntegritySummary.mockResolvedValueOnce({ ok: false, status: 403, error: null });
    const { rerender } = render(session(<TeacherIntegrityPanel assessmentId={8} submissionId={88} />));
    await screen.findByText(/do not have permission/);
    await userEvent.click(screen.getByRole("button", { name: "Retry integrity summary" }));
    await screen.findByText("Tracking enabled");
    mocks.loadTeacherIntegritySummary.mockReturnValueOnce(new Promise(() => {}));
    rerender(session(<TeacherIntegrityPanel assessmentId={8} submissionId={89} />));
    expect(screen.queryByText("Tracking enabled")).not.toBeInTheDocument();
    expect(screen.getByText(/Loading integrity summary/)).toBeInTheDocument();
  });
  it.each(["STUDENT", "PARENT", "ADMIN"] as const)("does not render or fetch Teacher data for %s", (role) => {
    render(session(<TeacherIntegrityPanel assessmentId={8} submissionId={88} />, auth(role)));
    expect(screen.queryByRole("region", { name: "Assessment Integrity" })).not.toBeInTheDocument();
    expect(mocks.loadTeacherIntegritySummary).not.toHaveBeenCalled();
  });
});
