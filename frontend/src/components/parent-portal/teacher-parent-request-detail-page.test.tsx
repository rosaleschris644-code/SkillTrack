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


const ok = (data: unknown) => ({ ok: true, status: 200, data });
const fail = (status: number, code = "fixture") => ({ ok: false, status, error: { code, detail: "Private diagnostics" } });
const button = (name: string) => screen.getByRole("button", { name });
const check = (user: ReturnType<typeof userEvent.setup>) => user.click(button("Check request status"));
const writeCount = () => mockApprove.mock.calls.length + mockReject.mock.calls.length;

async function open(user: ReturnType<typeof userEvent.setup>, action: "approve" | "reject") {
  await user.click(await screen.findByRole("button", { name: action === "approve" ? "Approve request" : "Reject request" }));
  return screen.getByRole("dialog", { name: action === "approve" ? "Confirm approval" : "Confirm rejection" });
}

async function decide(user: ReturnType<typeof userEvent.setup>, action: "approve" | "reject") {
  await open(user, action);
  await user.click(button(action === "approve" ? "Confirm approval" : "Confirm rejection"));
}

describe("Teacher Parent Request workspace", () => {
  it.each(["approve", "reject"] as const)("opens and cancels %s with zero writes", async (action) => {
    mockLoadDetail.mockResolvedValue(ok(makeRequest("PENDING")));
    const user = userEvent.setup();
    render(<TeacherParentRequestDetailPage requestId="41" />);
    const dialog = await open(user, action);
    expect(dialog).toHaveTextContent("Fractions Quiz");
    expect(dialog).toHaveTextContent("Pat Parent");
    expect(dialog).toHaveTextContent("#17");
    expect(writeCount()).toBe(0);
    await user.click(button("Cancel"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(writeCount()).toBe(0);
    expect(mockLoadDetail).toHaveBeenCalledTimes(1);
  });

  it.each([["approve", "APPROVED", "Approved"], ["reject", "REJECTED", "Rejected"]] as const)(
    "preflights and confirms a deliberate %s exactly once", async (action, status, label) => {
      mockLoadDetail.mockResolvedValueOnce(ok(makeRequest("PENDING"))).mockResolvedValueOnce(ok({
        ...makeRequest("PENDING"), submitted_at: "2026-01-01T08:00:00.000000+08:00",
      }));
      const write = action === "approve" ? mockApprove : mockReject;
      write.mockResolvedValue(ok(makeRequest(status)));
      render(<TeacherParentRequestDetailPage requestId="41" />);
      await decide(userEvent.setup(), action);
      expect(await screen.findByText(label, { exact: true })).toBeVisible();
      expect(screen.getByText("Reviewed")).toBeVisible();
      expect(screen.queryByRole("button", { name: /^(Approve|Reject) request$/ })).not.toBeInTheDocument();
      expect(mockLoadDetail.mock.calls.map(([id]) => id)).toEqual([41, 41]);
      expect(write.mock.calls[0][0]).toBe(41);
      expect(writeCount()).toBe(1);
    },
  );

  it.each(["APPROVED", "REJECTED"] as const)("loads saved %s as read-only", async (status) => {
    mockLoadDetail.mockResolvedValue(ok(makeRequest(status)));
    render(<TeacherParentRequestDetailPage requestId="41" />);
    expect(await screen.findByText("Reviewed")).toBeVisible();
    expect(button("Check request status")).toBeEnabled();
    expect(screen.queryByRole("button", { name: /^(Approve|Reject) request$/ })).not.toBeInTheDocument();
  });

  it.each([
    { id: 42 },
    { reviewed_at: "2026-01-03T00:00:00Z" },
    { status: "APPROVED", reviewed_at: null },
    { submitted_at: "2026-02-30T00:00:00Z" },
  ])("withholds invalid initial detail %j", async (change) => {
    mockLoadDetail.mockResolvedValue(ok({ ...makeRequest("PENDING"), ...change }));
    render(<TeacherParentRequestDetailPage requestId="41" />);
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(screen.queryByText("Fractions Quiz")).not.toBeInTheDocument();
    expect(writeCount()).toBe(0);
  });

  it.each(["0", "041", "9007199254740992", "invalid"])("does not fetch invalid route ID %s", async (id) => {
    render(<TeacherParentRequestDetailPage requestId={id} />);
    expect(screen.getByRole("alert")).toBeVisible();
    expect(mockLoadDetail).not.toHaveBeenCalled();
    expect(writeCount()).toBe(0);
  });

  it.each([
    { response: ok(makeRequest("REJECTED")), visible: "Rejected" },
    { response: ok({ ...makeRequest("PENDING"), assessment_title: "Renamed assignment" }), visible: "Renamed assignment" },
    { response: ok({ ...makeRequest("PENDING"), parent: { ...PARENT, id: 72 } }), visible: "The current request status could not be verified." },
    { response: ok({ ...makeRequest("PENDING"), submission_id: 72 }), visible: "The current request status could not be verified." },
    { response: fail(503), visible: "The current request status could not be verified." },
    { response: fail(403), visible: "Request unavailable" },
  ])("blocks the write after an incompatible, denied, terminal, or failed preflight %#", async ({ response, visible }) => {
    mockLoadDetail.mockResolvedValueOnce(ok(makeRequest("PENDING"))).mockResolvedValueOnce(response);
    render(<TeacherParentRequestDetailPage requestId="41" />);
    await decide(userEvent.setup(), "approve");
    expect(await screen.findByText(visible, { exact: false })).toBeVisible();
    expect(writeCount()).toBe(0);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it.each([401, 403, 404])("clears protected context on decision HTTP %s", async (status) => {
    mockLoadDetail.mockResolvedValue(ok(makeRequest("PENDING")));
    mockApprove.mockResolvedValue(fail(status));
    render(<TeacherParentRequestDetailPage requestId="41" />);
    await decide(userEvent.setup(), "approve");
    expect(await screen.findByText("Request unavailable")).toBeVisible();
    expect(screen.queryByText("Fractions Quiz")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(writeCount()).toBe(1);
  });

  it.each([
    ok({ ...makeRequest("APPROVED"), id: 42 }),
    ok({ ...makeRequest("APPROVED"), student: { ...STUDENT, id: 102 } }),
    ok({ ...makeRequest("APPROVED"), submission_id: 31 }),
    ok(makeRequest("PENDING")),
    ok(makeRequest("REJECTED")),
    ok({}),
    ok(null),
    fail(502),
    fail(503),
    fail(409),
  ])("holds ambiguous or incompatible approval receipt %# for explicit read-only recovery", async (receipt) => {
    mockLoadDetail.mockResolvedValue(ok(makeRequest("PENDING")));
    mockApprove.mockResolvedValue(receipt);
    const user = userEvent.setup();
    render(<TeacherParentRequestDetailPage requestId="41" />);
    await decide(user, "approve");
    expect(await screen.findByText("Decision status not confirmed.")).toBeVisible();
    expect(screen.queryByText("Request approved.")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^(Approve|Reject) request$/ })).not.toBeInTheDocument();
    expect(mockLoadDetail).toHaveBeenCalledTimes(2);
    await check(user);
    expect(await screen.findByText(/No terminal decision was observed/)).toBeVisible();
    expect(writeCount()).toBe(1);
    expect(mockLoadDetail).toHaveBeenCalledTimes(3);
  });

  it.each([
    ["approve", "APPROVED"], ["approve", "REJECTED"], ["approve", "PENDING"],
    ["reject", "REJECTED"], ["reject", "APPROVED"], ["reject", "PENDING"],
  ] as const)("recovers uncertain %s to %s after a temporary recovery failure", async (action, status) => {
    mockLoadDetail.mockResolvedValueOnce(ok(makeRequest("PENDING"))).mockResolvedValueOnce(ok(makeRequest("PENDING")))
      .mockRejectedValueOnce(new Error("Private diagnostics"))
      .mockResolvedValueOnce(ok(makeRequest(status)));
    (action === "approve" ? mockApprove : mockReject).mockRejectedValue(new Error("Private diagnostics"));
    const user = userEvent.setup();
    render(<TeacherParentRequestDetailPage requestId="41" />);
    await decide(user, action);
    await check(user);
    expect(await screen.findByText(/context was previously loaded/)).toBeVisible();
    expect(screen.getByText("Decision status not confirmed.")).toBeVisible();
    expect(screen.queryByText("Private diagnostics")).not.toBeInTheDocument();
    await check(user);
    expect(await screen.findByText(status === "PENDING" ? /No terminal decision/ : /current saved decision/)).toBeVisible();
    expect(screen.queryByText("Request approved.")).not.toBeInTheDocument();
    expect(screen.queryByText("Request rejected.")).not.toBeInTheDocument();
    expect(mockLoadDetail.mock.calls.map(([id]) => id)).toEqual([41, 41, 41, 41]);
    expect(writeCount()).toBe(1);
  });

  it("keeps already-reviewed conflict unresolved on a contradictory PENDING reread", async () => {
    mockLoadDetail.mockResolvedValue(ok(makeRequest("PENDING")));
    mockApprove.mockResolvedValue(fail(409, "parent_report_request.invalid_transition"));
    const user = userEvent.setup();
    render(<TeacherParentRequestDetailPage requestId="41" />);
    await decide(user, "approve");
    await check(user);
    expect(await screen.findByRole("alert")).toHaveTextContent(/still says Pending/);
    expect(screen.queryByRole("button", { name: "Approve request" })).not.toBeInTheDocument();
    mockLoadDetail.mockResolvedValueOnce(ok(makeRequest("REJECTED")));
    await check(user);
    expect(await screen.findByText("Rejected", { exact: true })).toBeVisible();
    expect(writeCount()).toBe(1);
  });

  it("keeps approval blocked after result-changed and permits a separately confirmed rejection", async () => {
    mockLoadDetail.mockResolvedValue(ok(makeRequest("PENDING")));
    mockApprove.mockResolvedValue(fail(409, "parent_report_request.result_changed"));
    mockReject.mockResolvedValue(ok(makeRequest("REJECTED")));
    const user = userEvent.setup();
    render(<TeacherParentRequestDetailPage requestId="41" />);
    await decide(user, "approve");
    expect(await screen.findByText("Result eligibility changed")).toBeVisible();
    await check(user);
    expect(await screen.findByRole("button", { name: "Approve request" })).toBeDisabled();
    expect(writeCount()).toBe(1);
    await decide(user, "reject");
    expect(await screen.findByText("Rejected", { exact: true })).toBeVisible();
    expect(mockApprove).toHaveBeenCalledTimes(1);
    expect(mockReject).toHaveBeenCalledTimes(1);
  });

  it.each(["PENDING", "REJECTED"] as const)("preserves an accepted approval against later %s", async (later) => {
    mockLoadDetail.mockResolvedValueOnce(ok(makeRequest("APPROVED"))).mockResolvedValueOnce(ok(makeRequest(later)));
    render(<TeacherParentRequestDetailPage requestId="41" />);
    await screen.findByText("Approved", { exact: true });
    await check(userEvent.setup());
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not be verified/);
    expect(screen.getByText("Approved", { exact: true })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Approve request" })).not.toBeInTheDocument();
  });

  it("synchronously locks confirmation while preflight and POST are held", async () => {
    const preflight = deferred<unknown>();
    const post = deferred<unknown>();
    mockLoadDetail.mockResolvedValueOnce(ok(makeRequest("PENDING"))).mockReturnValueOnce(preflight.promise);
    mockApprove.mockReturnValueOnce(post.promise);
    const user = userEvent.setup();
    render(<TeacherParentRequestDetailPage requestId="41" />);
    const reject = await screen.findByRole("button", { name: "Reject request" });
    await open(user, "approve");
    const confirm = button("Confirm approval");
    act(() => { confirm.click(); confirm.click(); reject.click(); });
    expect(writeCount()).toBe(0);
    expect(mockLoadDetail).toHaveBeenCalledTimes(2);
    await act(async () => preflight.resolve(ok(makeRequest("PENDING"))));
    expect(confirm).toBeDisabled();
    expect(writeCount()).toBe(1);
    await act(async () => post.resolve(ok(makeRequest("APPROVED"))));
    expect(await screen.findByText("Approved", { exact: true })).toBeVisible();
  });

  it.each(["actor", "route"] as const)("discards a held preflight across %s A to B to A", async (kind) => {
    const stale = deferred<unknown>();
    mockLoadDetail.mockResolvedValueOnce(ok(makeRequest("PENDING"))).mockReturnValueOnce(stale.promise)
      .mockResolvedValueOnce(ok({ ...makeRequest("PENDING"), id: kind === "route" ? 42 : 41, assessment_title: "Middle workspace" }))
      .mockResolvedValueOnce(ok({ ...makeRequest("PENDING"), assessment_title: "Current workspace" }));
    const view = render(<TeacherParentRequestDetailPage requestId="41" />);
    await decide(userEvent.setup(), "approve");
    const signal = mockLoadDetail.mock.calls[1][1] as AbortSignal;
    if (kind === "actor") mockAuth.user = { id: 8, role: "TEACHER" };
    view.rerender(<TeacherParentRequestDetailPage requestId={kind === "route" ? "42" : "41"} />);
    expect(await screen.findByText("Middle workspace")).toBeVisible();
    mockAuth.user = { id: 7, role: "TEACHER" };
    view.rerender(<TeacherParentRequestDetailPage requestId="41" />);
    expect(await screen.findByText("Current workspace")).toBeVisible();
    await act(async () => stale.resolve(ok(makeRequest("PENDING"))));
    expect(signal.aborted).toBe(true);
    expect(writeCount()).toBe(0);
    expect(screen.getByText("Current workspace")).toBeVisible();
  });

  it("cannot restore a late dispatched receipt after an actor changes and is denied", async () => {
    const stale = deferred<unknown>();
    mockLoadDetail.mockResolvedValueOnce(ok(makeRequest("PENDING"))).mockResolvedValueOnce(ok(makeRequest("PENDING")))
      .mockResolvedValueOnce(fail(403));
    mockApprove.mockReturnValueOnce(stale.promise);
    const view = render(<TeacherParentRequestDetailPage requestId="41" />);
    await decide(userEvent.setup(), "approve");
    expect(writeCount()).toBe(1);
    mockAuth.user = { id: 8, role: "TEACHER" };
    view.rerender(<TeacherParentRequestDetailPage requestId="41" />);
    expect(await screen.findByText("Request unavailable")).toBeVisible();
    await act(async () => stale.resolve(ok(makeRequest("APPROVED"))));
    expect((mockApprove.mock.calls[0][1] as AbortSignal).aborted).toBe(true);
    expect(screen.queryByText("Approved")).not.toBeInTheDocument();
    expect(screen.queryByText("Fractions Quiz")).not.toBeInTheDocument();
  });

  it("ignores late recovery denial after navigation and aborts the old read", async () => {
    const stale = deferred<unknown>();
    mockLoadDetail.mockResolvedValueOnce(ok(makeRequest("PENDING"))).mockResolvedValueOnce(ok(makeRequest("PENDING")))
      .mockReturnValueOnce(stale.promise).mockResolvedValueOnce(ok({ ...makeRequest("PENDING"), id: 42, assessment_title: "Current request" }));
    mockApprove.mockRejectedValueOnce(new Error("Lost response"));
    const user = userEvent.setup();
    const view = render(<TeacherParentRequestDetailPage requestId="41" />);
    await decide(user, "approve");
    await check(user);
    view.rerender(<TeacherParentRequestDetailPage requestId="42" />);
    expect(await screen.findByText("Current request")).toBeVisible();
    await act(async () => stale.resolve(fail(403)));
    expect((mockLoadDetail.mock.calls[2][1] as AbortSignal).aborted).toBe(true);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(writeCount()).toBe(1);
  });

  it.each([401, 403, 404])("keeps an already-reviewed conflict after denied recovery HTTP %s and a pending reread", async (denial) => {
    mockLoadDetail.mockResolvedValue(ok(makeRequest("PENDING")))
      .mockResolvedValueOnce(ok(makeRequest("PENDING")))
      .mockResolvedValueOnce(ok(makeRequest("PENDING")))
      .mockResolvedValueOnce(fail(denial));
    mockApprove.mockResolvedValue(fail(409, "parent_report_request.invalid_transition"));
    mockReject.mockResolvedValue(fail(409, "parent_report_request.invalid_transition"));
    const user = userEvent.setup();
    render(<TeacherParentRequestDetailPage requestId="41" />);
    await decide(user, "approve");
    expect(mockApprove).toHaveBeenCalledTimes(1);
    await check(user);
    expect(await screen.findByText("Request unavailable")).toBeVisible();
    expect(screen.queryByText(/Pat Parent|Sam Student|Fractions Quiz/)).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^(Approve|Reject) request$/ })).not.toBeInTheDocument();

    await user.click(button("Try again"));
    expect(await screen.findByText("Fractions Quiz")).toBeVisible();
    // Exercise the action if this regression ever exposes it again.
    const reject = screen.queryByRole("button", { name: "Reject request" });
    if (reject && !reject.hasAttribute("disabled")) await decide(user, "reject");
    expect(writeCount()).toBe(1);
    expect(screen.queryByRole("button", { name: /^(Approve|Reject) request$/ })).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/still says Pending/);
    expect(button("Check request status")).toBeEnabled();
    expect(mockLoadDetail.mock.calls.map(([id]) => id)).toEqual([41, 41, 41, 41]);
  });

  it.each(["APPROVED", "REJECTED"] as const)("reconciles an already-reviewed conflict to compatible %s after denial", async (status) => {
    mockLoadDetail.mockResolvedValueOnce(ok(makeRequest("PENDING")))
      .mockResolvedValueOnce(ok(makeRequest("PENDING")))
      .mockResolvedValueOnce(fail(403))
      .mockResolvedValueOnce(ok(makeRequest(status)));
    mockApprove.mockResolvedValue(fail(409, "parent_report_request.invalid_transition"));
    const user = userEvent.setup();
    render(<TeacherParentRequestDetailPage requestId="41" />);
    await decide(user, "approve");
    await check(user);
    await screen.findByText("Request unavailable");
    await user.click(button("Try again"));
    expect(await screen.findByText(status === "APPROVED" ? "Approved" : "Rejected", { exact: true })).toBeVisible();
    expect(screen.getByText("The current saved decision is shown below.")).toBeVisible();
    expect(screen.queryByText("Request approved.")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^(Approve|Reject) request$/ })).not.toBeInTheDocument();
    expect(writeCount()).toBe(1);
  });

  it("keeps the conflict through repeated denial, unavailable reads and contradictory pending observations", async () => {
    const pending = makeRequest("PENDING");
    mockLoadDetail.mockResolvedValueOnce(ok(pending)).mockResolvedValueOnce(ok(pending))
      .mockResolvedValueOnce(fail(403)).mockResolvedValueOnce(fail(404)).mockResolvedValueOnce(fail(503))
      .mockResolvedValueOnce(ok({})).mockResolvedValueOnce(ok({ ...pending, id: 42 }))
      .mockResolvedValueOnce(ok({ ...pending, submission_id: 179 }))
      .mockResolvedValueOnce(ok(pending)).mockResolvedValueOnce(ok(pending))
      .mockResolvedValueOnce(ok(makeRequest("REJECTED")));
    mockApprove.mockResolvedValue(fail(409, "parent_report_request.invalid_transition"));
    const user = userEvent.setup();
    render(<TeacherParentRequestDetailPage requestId="41" />);
    await decide(user, "approve");
    await check(user);
    for (let index = 0; index < 6; index++) {
      await screen.findByText("Request unavailable");
      expect(screen.queryByText(/Pat Parent|Sam Student|Fractions Quiz/)).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /^(Approve|Reject) request$/ })).not.toBeInTheDocument();
      await user.click(button("Try again"));
    }

    for (let index = 0; index < 2; index++) {
      expect(await screen.findByRole("alert")).toHaveTextContent(/still says Pending/);
      expect(screen.queryByRole("button", { name: /^(Approve|Reject) request$/ })).not.toBeInTheDocument();
      await check(user);
    }
    expect(await screen.findByText("Rejected", { exact: true })).toBeVisible();
    expect(mockLoadDetail.mock.calls.map(([id]) => id)).toEqual(Array(11).fill(41));
    expect(writeCount()).toBe(1);
  });

  it("preserves the result-changed approval block after access is denied and restored", async () => {
    const pending = makeRequest("PENDING");
    mockLoadDetail.mockResolvedValue(ok(pending)).mockResolvedValueOnce(ok(pending))
      .mockResolvedValueOnce(ok(pending)).mockResolvedValueOnce(fail(403));
    mockApprove.mockResolvedValue(fail(409, "parent_report_request.result_changed"));
    mockReject.mockResolvedValue(ok(makeRequest("REJECTED")));
    const user = userEvent.setup();
    render(<TeacherParentRequestDetailPage requestId="41" />);
    await decide(user, "approve");
    await check(user);
    await screen.findByText("Request unavailable");
    await user.click(button("Try again"));
    expect(await screen.findByRole("button", { name: "Approve request" })).toBeDisabled();
    expect(writeCount()).toBe(1);
    await decide(user, "reject");
    expect(await screen.findByText("Rejected", { exact: true })).toBeVisible();
    expect(writeCount()).toBe(2);
  });

  it("keeps a saved terminal decision compatible across an intervening denial", async () => {
    mockLoadDetail.mockResolvedValueOnce(ok(makeRequest("APPROVED"))).mockResolvedValueOnce(fail(404))
      .mockResolvedValueOnce(ok(makeRequest("PENDING"))).mockResolvedValueOnce(ok(makeRequest("APPROVED")));
    const user = userEvent.setup();
    render(<TeacherParentRequestDetailPage requestId="41" />);
    await screen.findByText("Reviewed");
    await check(user);
    await screen.findByText("Request unavailable");
    await user.click(button("Try again"));
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not be verified/);
    expect(screen.queryByRole("button", { name: /^(Approve|Reject) request$/ })).not.toBeInTheDocument();
    await user.click(button("Try again"));
    expect(await screen.findByText("Approved", { exact: true })).toBeVisible();
    expect(writeCount()).toBe(0);
  });

  it("allows fresh deliberate confirmation after ordinary uncertainty, denial and a compatible pending read", async () => {
    const pending = makeRequest("PENDING");
    mockLoadDetail.mockResolvedValue(ok(pending)).mockResolvedValueOnce(ok(pending))
      .mockResolvedValueOnce(ok(pending)).mockResolvedValueOnce(fail(401));
    mockApprove.mockRejectedValue(new Error("Lost receipt"));
    mockReject.mockResolvedValue(ok(makeRequest("REJECTED")));
    const user = userEvent.setup();
    render(<TeacherParentRequestDetailPage requestId="41" />);
    await decide(user, "approve");
    await check(user);
    await screen.findByText("Request unavailable");
    await user.click(button("Try again"));
    await open(user, "reject");
    expect(writeCount()).toBe(1);
    await user.click(button("Confirm rejection"));
    expect(await screen.findByText("Rejected", { exact: true })).toBeVisible();
    expect(writeCount()).toBe(2);
  });

  it.each(["actor", "route"] as const)("isolates the hold and obsolete recovery across %s A to B to A", async (kind) => {
    const pending = makeRequest("PENDING");
    const stale = deferred<unknown>();
    mockLoadDetail.mockResolvedValueOnce(ok(pending)).mockResolvedValueOnce(ok(pending))
      .mockReturnValueOnce(stale.promise)
      .mockResolvedValueOnce(ok({ ...pending, id: kind === "route" ? 42 : 41, assessment_title: "Middle context" }))
      .mockResolvedValue(ok({ ...pending, assessment_title: "New A context" }));
    mockApprove.mockResolvedValue(fail(409, "parent_report_request.invalid_transition"));
    const user = userEvent.setup();
    const view = render(<TeacherParentRequestDetailPage requestId="41" />);
    await decide(user, "approve");
    await check(user);
    const staleSignal = mockLoadDetail.mock.calls[2][1] as AbortSignal;

    if (kind === "actor") mockAuth.user = { id: 8, role: "TEACHER" };
    view.rerender(<TeacherParentRequestDetailPage requestId={kind === "route" ? "42" : "41"} />);
    expect(await screen.findByText("Middle context")).toBeVisible();
    expect(button("Approve request")).toBeEnabled();
    mockAuth.user = { id: 7, role: "TEACHER" };
    view.rerender(<TeacherParentRequestDetailPage requestId="41" />);
    expect(await screen.findByText("New A context")).toBeVisible();
    expect(button("Approve request")).toBeEnabled();

    await decide(user, "approve");
    expect(await screen.findByText(/This request has already been reviewed/)).toBeVisible();
    await act(async () => stale.resolve(fail(403)));
    expect(staleSignal.aborted).toBe(true);
    expect(screen.getByText("New A context")).toBeVisible();
    await check(user);
    expect(await screen.findByRole("alert")).toHaveTextContent(/still says Pending/);
    expect(screen.queryByRole("button", { name: /^(Approve|Reject) request$/ })).not.toBeInTheDocument();
    expect(writeCount()).toBe(2);
  });
});
