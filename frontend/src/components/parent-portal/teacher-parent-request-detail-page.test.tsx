import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mockLoadDetail = vi.fn();
const mockApprove = vi.fn();
const mockReject = vi.fn();
const mockAuth = vi.hoisted(() => ({ user: { id: 7, role: "TEACHER" } }));

vi.mock("@/components/auth/use-auth", () => ({ useAuth: () => mockAuth }));

vi.mock("@/lib/parent-portal/client", () => ({
  loadTeacherParentReportRequestDetail: (...args: unknown[]) =>
    mockLoadDetail(...args),
  approveParentReportRequest: (...args: unknown[]) => mockApprove(...args),
  rejectParentReportRequest: (...args: unknown[]) => mockReject(...args),
}));

import { TeacherParentRequestDetailPage } from "@/components/parent-portal/teacher-parent-request-detail-page";

const PARENT = {
  id: 4,
  username: "parent.user",
  first_name: "Pat",
  last_name: "Parent",
};

const STUDENT = {
  id: 2,
  username: "student.user",
  first_name: "Sam",
  last_name: "Student",
};

function makeRequest(status: "PENDING" | "APPROVED" | "REJECTED") {
  return {
    id: 41,
    status,
    parent: PARENT,
    student: STUDENT,
    submission_id: 17,
    assessment_id: 5,
    assessment_title: "Fractions Quiz",
    submitted_at: "2026-01-01T00:00:00Z",
    created_at: "2026-01-02T00:00:00Z",
    reviewed_at: status === "PENDING" ? null : "2026-01-03T00:00:00Z",
  };
}

beforeEach(() => {
  mockAuth.user = { id: 7, role: "TEACHER" };
  mockLoadDetail.mockReset();
  mockApprove.mockReset();
  mockReject.mockReset();
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}

describe("TeacherParentRequestDetailPage", () => {
  it.each([
    ["approve", "APPROVED", "Approved"], ["approve", "REJECTED", "Rejected"], ["approve", "PENDING", "Pending"],
    ["reject", "REJECTED", "Rejected"], ["reject", "APPROVED", "Approved"], ["reject", "PENDING", "Pending"],
  ] as const)("reconciles lost %s responses to authoritative %s without automatic POSTs", async (action, status, label) => {
    mockLoadDetail.mockResolvedValueOnce({ ok: true, status: 200, data: makeRequest("PENDING") });
    const refreshed = deferred<unknown>();
    mockLoadDetail.mockReturnValueOnce(refreshed.promise);
    const mutation = action === "approve" ? mockApprove : mockReject;
    mutation.mockRejectedValue(new TypeError("Private network diagnostics"));
    const user = userEvent.setup();
    render(<TeacherParentRequestDetailPage requestId="41" />);
    await user.click(await screen.findByRole("button", { name: action === "approve" ? "Approve" : "Reject" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Checking request status.");
    expect(screen.queryByRole("button", { name: /^(Approve|Reject)$/ })).not.toBeInTheDocument();
    await act(async () => refreshed.resolve({ ok: true, status: 200, data: makeRequest(status) }));
    expect(await screen.findByText(label)).toBeInTheDocument();
    if (status === "PENDING") {
      expect(screen.getByRole("button", { name: "Approve" })).toBeEnabled();
      expect(screen.getByRole("button", { name: "Reject" })).toBeEnabled();
    } else {
      expect(screen.queryByRole("button", { name: /^(Approve|Reject)$/ })).not.toBeInTheDocument();
    }
    expect(mockApprove.mock.calls.length + mockReject.mock.calls.length).toBe(1);
    expect(mutation.mock.calls[0][0]).toBe(41);
    expect(mockLoadDetail.mock.calls[1][0]).toBe(41);
    expect(screen.queryByText(/Private network diagnostics/)).not.toBeInTheDocument();
  });

  it.each(["rejection", 401, 403, 404, 502, 503])("requires a manual GET after a lost decision and failed %s reconciliation", async (failure) => {
    mockLoadDetail.mockResolvedValueOnce({ ok: true, status: 200, data: makeRequest("PENDING") });
    if (failure === "rejection") mockLoadDetail.mockRejectedValueOnce(new TypeError("Offline"));
    else mockLoadDetail.mockResolvedValueOnce({ ok: false, status: failure });
    mockLoadDetail.mockResolvedValueOnce({ ok: true, status: 200, data: makeRequest("REJECTED") });
    mockReject.mockRejectedValue(new TypeError("Lost response"));
    const user = userEvent.setup();
    render(<TeacherParentRequestDetailPage requestId="41" />);
    await user.click(await screen.findByRole("button", { name: "Reject" }));
    const refresh = await screen.findByRole("button", { name: "Refresh status" });
    expect(screen.getByRole("alert")).toHaveTextContent(/could not confirm whether your decision was processed/);
    expect(screen.queryByRole("button", { name: /^(Approve|Reject)$/ })).not.toBeInTheDocument();
    refresh.focus();
    await user.keyboard("{Enter}");
    expect(await screen.findByText("Rejected")).toBeInTheDocument();
    expect(mockReject).toHaveBeenCalledTimes(1);
    expect(mockApprove).not.toHaveBeenCalled();
    expect(mockLoadDetail).toHaveBeenCalledTimes(3);
  });

  it("synchronously locks duplicate and opposite decisions until the POST settles", async () => {
    mockLoadDetail.mockResolvedValue({ ok: true, status: 200, data: makeRequest("PENDING") });
    const post = deferred<unknown>();
    mockApprove.mockReturnValue(post.promise);
    render(<TeacherParentRequestDetailPage requestId="41" />);
    const approve = await screen.findByRole("button", { name: "Approve" });
    const reject = screen.getByRole("button", { name: "Reject" });
    act(() => { approve.click(); reject.click(); approve.click(); });
    expect(mockApprove).toHaveBeenCalledTimes(1);
    expect(mockReject).not.toHaveBeenCalled();
    expect(approve).toBeDisabled();
    expect(reject).toBeDisabled();
    await act(async () => post.resolve({ ok: true, status: 200, data: makeRequest("APPROVED") }));
    expect(await screen.findByText("Approved")).toBeInTheDocument();
  });

  it("aborts an unmounted mutation and ignores a later rejection", async () => {
    mockLoadDetail.mockResolvedValue({ ok: true, status: 200, data: makeRequest("PENDING") });
    const post = deferred<unknown>();
    mockReject.mockReturnValue(post.promise);
    const user = userEvent.setup();
    const view = render(<TeacherParentRequestDetailPage requestId="41" />);
    await user.click(await screen.findByRole("button", { name: "Reject" }));
    const signal = mockReject.mock.calls[0][1] as AbortSignal;
    view.unmount();
    expect(signal.aborted).toBe(true);
    await act(async () => post.reject(new TypeError("Late rejection")));
    expect(mockLoadDetail).toHaveBeenCalledTimes(1);
  });

  it.each(["route", "identity"])("ignores an obsolete reconciliation after %s changes", async (change) => {
    mockLoadDetail.mockResolvedValueOnce({ ok: true, status: 200, data: makeRequest("PENDING") });
    const stale = deferred<unknown>();
    mockLoadDetail.mockReturnValueOnce(stale.promise);
    mockApprove.mockRejectedValue(new TypeError("Lost response"));
    const user = userEvent.setup();
    const view = render(<TeacherParentRequestDetailPage requestId="41" />);
    await user.click(await screen.findByRole("button", { name: "Approve" }));
    await screen.findByText("Checking request status.");
    const signal = mockLoadDetail.mock.calls[1][1] as AbortSignal;
    if (change === "identity") mockAuth.user = { id: 8, role: "TEACHER" };
    const id = change === "route" ? 42 : 41;
    mockLoadDetail.mockResolvedValueOnce({ ok: true, status: 200, data: { ...makeRequest("PENDING"), id, assessment_title: "Current request" } });
    view.rerender(<TeacherParentRequestDetailPage requestId={String(id)} />);
    expect(signal.aborted).toBe(true);
    expect(await screen.findByText("Current request")).toBeInTheDocument();
    await act(async () => stale.resolve({ ok: true, status: 200, data: makeRequest("APPROVED") }));
    expect(screen.queryByText("Approved")).not.toBeInTheDocument();
    expect(screen.queryByText("Fractions Quiz")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Approve" })).toBeEnabled();
  });

  it.each([401, 403, 404, 409, 502, 503])("preserves known POST HTTP %s handling", async (status) => {
    mockLoadDetail.mockResolvedValue({ ok: true, status: 200, data: makeRequest("PENDING") });
    mockApprove.mockResolvedValue({ ok: false, status, error: { code: "safe", detail: "Safe response error." } });
    const user = userEvent.setup();
    render(<TeacherParentRequestDetailPage requestId="41" />);
    await user.click(await screen.findByRole("button", { name: "Approve" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Safe response error.");
    expect(screen.getByRole("button", { name: "Approve" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Reject" })).toBeEnabled();
    expect(mockLoadDetail).toHaveBeenCalledTimes(1);
  });

  it("shows Approve and Reject actions for a PENDING request", async () => {
    mockLoadDetail.mockResolvedValue({
      ok: true,
      status: 200,
      data: makeRequest("PENDING"),
    });

    render(<TeacherParentRequestDetailPage requestId="41" />);

    expect(await screen.findByRole("button", { name: /approve/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /reject/i })).toBeInTheDocument();
  });

  it("hides review actions for an already-APPROVED request", async () => {
    mockLoadDetail.mockResolvedValue({
      ok: true,
      status: 200,
      data: makeRequest("APPROVED"),
    });

    render(<TeacherParentRequestDetailPage requestId="41" />);

    expect(await screen.findByText("Approved")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /approve/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /reject/i }),
    ).not.toBeInTheDocument();
  });

  it("hides review actions for an already-REJECTED request", async () => {
    mockLoadDetail.mockResolvedValue({
      ok: true,
      status: 200,
      data: makeRequest("REJECTED"),
    });

    render(<TeacherParentRequestDetailPage requestId="41" />);

    expect(await screen.findByText("Rejected")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /approve/i }),
    ).not.toBeInTheDocument();
  });

  it("approves a pending request and removes the review actions afterward", async () => {
    mockLoadDetail.mockResolvedValue({
      ok: true,
      status: 200,
      data: makeRequest("PENDING"),
    });
    mockApprove.mockResolvedValue({
      ok: true,
      status: 200,
      data: makeRequest("APPROVED"),
    });
    const user = userEvent.setup();

    render(<TeacherParentRequestDetailPage requestId="41" />);

    await user.click(
      await screen.findByRole("button", { name: /approve/i }),
    );

    await waitFor(() => expect(mockApprove).toHaveBeenCalledTimes(1));
    expect(mockApprove.mock.calls[0][0]).toBe(41);
    expect(await screen.findByText("Approved")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /approve/i }),
    ).not.toBeInTheDocument();
  });

  it("rejects a pending request and removes the review actions afterward", async () => {
    mockLoadDetail.mockResolvedValue({
      ok: true,
      status: 200,
      data: makeRequest("PENDING"),
    });
    mockReject.mockResolvedValue({
      ok: true,
      status: 200,
      data: makeRequest("REJECTED"),
    });
    const user = userEvent.setup();

    render(<TeacherParentRequestDetailPage requestId="41" />);

    await user.click(await screen.findByRole("button", { name: /reject/i }));

    await waitFor(() => expect(mockReject).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("Rejected")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /reject/i }),
    ).not.toBeInTheDocument();
  });

  it("shows an inline error and keeps actions available when a duplicate transition is rejected", async () => {
    mockLoadDetail.mockResolvedValue({
      ok: true,
      status: 200,
      data: makeRequest("PENDING"),
    });
    mockApprove.mockResolvedValue({
      ok: false,
      status: 409,
      error: {
        code: "parent_report_request.invalid_transition",
        detail: "This request has already been reviewed.",
      },
    });
    const user = userEvent.setup();

    render(<TeacherParentRequestDetailPage requestId="41" />);

    await user.click(
      await screen.findByRole("button", { name: /approve/i }),
    );

    expect(
      await screen.findByText("This request has already been reviewed."),
    ).toBeInTheDocument();
  });
});
