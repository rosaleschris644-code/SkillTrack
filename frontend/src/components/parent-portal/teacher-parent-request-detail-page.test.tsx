import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mockLoadDetail = vi.fn();
const mockApprove = vi.fn();
const mockReject = vi.fn();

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
  mockLoadDetail.mockReset();
  mockApprove.mockReset();
  mockReject.mockReset();
});

describe("TeacherParentRequestDetailPage", () => {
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
