import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mockRequestPasswordReset = vi.fn();
vi.mock("@/lib/accounts/client", () => ({
  requestPasswordReset: (...args: unknown[]) => mockRequestPasswordReset(...args),
}));

import { PasswordResetRequestForm } from "@/components/auth/password-reset-request-form";

beforeEach(() => mockRequestPasswordReset.mockReset());

describe("PasswordResetRequestForm", () => {
  it("submits exact account identifiers and shows generic non-enumerating feedback", async () => {
    mockRequestPasswordReset.mockResolvedValue({ ok: true, status: 204 });
    const user = userEvent.setup();
    render(<PasswordResetRequestForm />);
    await user.type(screen.getByLabelText("Username"), "student.one");
    await user.type(screen.getByLabelText("Email"), "student@example.com");
    await user.click(screen.getByRole("button", { name: "Request reset link" }));
    await waitFor(() => expect(mockRequestPasswordReset).toHaveBeenCalledWith(
      "student.one", "student@example.com", expect.any(AbortSignal),
    ));
    expect(await screen.findByRole("status")).toHaveTextContent("If the details match an active account");
    expect(screen.queryByText(/account found/i)).not.toBeInTheDocument();
  });

  it("shows a safe rate-limit message without exposing backend details", async () => {
    mockRequestPasswordReset.mockResolvedValue({ ok: false, status: 429 });
    const user = userEvent.setup();
    render(<PasswordResetRequestForm />);
    await user.type(screen.getByLabelText("Username"), "student.one");
    await user.type(screen.getByLabelText("Email"), "student@example.com");
    await user.click(screen.getByRole("button", { name: "Request reset link" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Too many requests");
  });
});
