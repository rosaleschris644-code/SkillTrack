import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { AssignmentOverridesForm } from "./assignment-overrides-form";
import { parseTeacherAssignmentListItem } from "@/lib/assessments/types";

describe("student assignment exceptions", () => {
  it("saves explicit timezone, timer and two-attempt cap without granting a retake", async () => {
    const save = vi.fn().mockResolvedValue(true);
    render(<AssignmentOverridesForm disabled={false} onSave={save} />);
    fireEvent.click(screen.getByText("Student exceptions"));
    fireEvent.change(screen.getByLabelText("Deadline override (with timezone)"), { target: { value: "2026-12-01T09:00:00+08:00" } });
    fireEvent.change(screen.getByLabelText("Time limit override (minutes)"), { target: { value: "45" } });
    fireEvent.change(screen.getByLabelText("Total attempt limit"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Save exceptions" }));
    await waitFor(() => expect(save).toHaveBeenCalledExactlyOnceWith({ due_at_override: "2026-12-01T01:00:00.000Z", duration_minutes_override: 45, attempt_limit_override: 2 }));
    expect(screen.getByText(/retake always requires an explicit Teacher grant/)).toBeInTheDocument();
  });
  it("clears every override explicitly to inherit defaults", async () => {
    const save = vi.fn().mockResolvedValue(true);
    render(<AssignmentOverridesForm disabled={false} value={{ due_at_override: "2026-12-01T00:00:00Z", duration_minutes_override: 20, attempt_limit_override: 1 }} onSave={save} />);
    fireEvent.click(screen.getByText("Student exceptions"));
    fireEvent.click(screen.getByRole("button", { name: "Clear all exceptions" }));
    await waitFor(() => expect(save).toHaveBeenCalledExactlyOnceWith({ due_at_override: null, duration_minutes_override: null, attempt_limit_override: null }));
    await waitFor(() => expect(screen.getByLabelText("Deadline override (with timezone)")).toHaveValue(""));
  });
  it("rejects ambiguous deadlines without dispatching a mutation", () => {
    const save = vi.fn(); render(<AssignmentOverridesForm disabled={false} onSave={save} />);
    fireEvent.click(screen.getByText("Student exceptions"));
    fireEvent.change(screen.getByLabelText("Deadline override (with timezone)"), { target: { value: "2026-12-01T09:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Save exceptions" }));
    expect(screen.getByRole("alert")).toHaveTextContent("timezone"); expect(save).not.toHaveBeenCalled();
  });
  it("omits an unchanged past deadline when only the time limit changes", async () => {
    const save = vi.fn().mockResolvedValue(true);
    render(<AssignmentOverridesForm embedded disabled={false} value={{
      due_at_override: "2025-12-01T01:00:00Z", duration_minutes_override: 30, attempt_limit_override: null,
    }} onSave={save} />);
    fireEvent.change(screen.getByLabelText("Time limit override (minutes)"), { target: { value: "45" } });
    fireEvent.click(screen.getByRole("button", { name: "Save exceptions" }));
    await waitFor(() => expect(save).toHaveBeenCalledExactlyOnceWith({ duration_minutes_override: 45 }));
  });
  it("keeps errors explicit when server rejects a started or expired attempt", async () => {
    const save = vi.fn().mockResolvedValue(false); render(<AssignmentOverridesForm disabled={false} onSave={save} />);
    fireEvent.click(screen.getByText("Student exceptions"));
    fireEvent.change(screen.getByLabelText("Time limit override (minutes)"), { target: { value: "45" } });
    fireEvent.click(screen.getByRole("button", { name: "Save exceptions" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("started or expired");
  });
  it("validates Teacher metadata without broadening the 1 | 2 contract", () => {
    const data = { id: 1, student_id: 2, student_username: "synthetic", student_first_name: "QA", student_last_name: "Student",
      available_from: null, due_at: null, assigned_at: "2026-11-20T00:00:00Z", is_submitted: false, has_submission_history: false,
      current_attempt_number: 1, current_attempt_status: "READY", can_grant_retake: false,
      overrides: { due_at_override: null, duration_minutes_override: null, attempt_limit_override: 1 } };
    expect(parseTeacherAssignmentListItem(data)?.overrides).toEqual(data.overrides);
    expect(parseTeacherAssignmentListItem({ ...data, overrides: { ...data.overrides, attempt_limit_override: 3 } })).toBeNull();
  });
});
