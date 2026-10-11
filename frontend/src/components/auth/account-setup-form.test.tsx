import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mockCompleteAccountSetup = vi.fn();
const mockCompletePasswordReset = vi.fn();

vi.mock("@/lib/accounts/client", () => ({
  completeAccountSetup: (...args: unknown[]) =>
    mockCompleteAccountSetup(...args),
  completePasswordReset: (...args: unknown[]) => mockCompletePasswordReset(...args),
}));

import { AccountSetupForm } from "@/components/auth/account-setup-form";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((nextResolve) => {
    resolve = nextResolve;
  });
  return { promise, resolve };
}

async function fillPasswords(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("New password"), "Secure-Pass-42");
  await user.type(
    screen.getByLabelText("Confirm password"),
    "Secure-Pass-42",
  );
}

beforeEach(() => {
  mockCompleteAccountSetup.mockReset();
  mockCompletePasswordReset.mockReset();
  window.history.replaceState({}, "", "/setup");
});

describe("AccountSetupForm", () => {
  it("uses the reset endpoint in reset mode and removes the fragment", async () => {
    window.history.replaceState({}, "", "/reset-password#token=reset-code");
    mockCompletePasswordReset.mockResolvedValue({ ok: true, status: 204 });
    render(<AccountSetupForm mode="reset" />);
    expect(await screen.findByText("Reset link ready.")).toBeInTheDocument();
    expect(window.location.hash).toBe("");
    const user = userEvent.setup();
    await fillPasswords(user);
    await user.click(screen.getByRole("button", { name: "Set password" }));
    await waitFor(() => expect(mockCompletePasswordReset).toHaveBeenCalledWith(
      { token: "reset-code", password: "Secure-Pass-42" }, expect.any(AbortSignal),
    ));
    expect(mockCompleteAccountSetup).not.toHaveBeenCalled();
  });
  it("captures only a nonempty fragment token and removes it from the URL", async () => {
    window.history.replaceState(
      {},
      "",
      "/setup?source=invite#token=encoded%2Fsetup%2Bcode&ignored=value",
    );
    render(<AccountSetupForm />);

    expect(await screen.findByText("Setup link ready.")).toBeInTheDocument();
    expect(window.location.pathname + window.location.search).toBe(
      "/setup?source=invite",
    );
    expect(window.location.hash).toBe("");
    expect(screen.queryByLabelText("Setup code")).not.toBeInTheDocument();
    expect(screen.queryByText("encoded/setup+code")).not.toBeInTheDocument();

    mockCompleteAccountSetup.mockResolvedValue({ ok: true, status: 204 });
    const user = userEvent.setup();
    await fillPasswords(user);
    await user.click(screen.getByRole("button", { name: "Set password" }));

    await waitFor(() =>
      expect(mockCompleteAccountSetup).toHaveBeenCalledWith(
        { token: "encoded/setup+code", password: "Secure-Pass-42" },
        expect.any(AbortSignal),
      ),
    );
  });

  it("ignores query-string tokens and accepts the exact manually entered code", async () => {
    window.history.replaceState({}, "", "/setup?token=query-token");
    mockCompleteAccountSetup.mockResolvedValue({ ok: true, status: 204 });
    render(<AccountSetupForm />);

    const user = userEvent.setup();
    const tokenInput = await screen.findByLabelText("Setup code");
    await user.type(tokenInput, "  manual token  ");
    await fillPasswords(user);
    await user.click(screen.getByRole("button", { name: "Set password" }));

    await waitFor(() =>
      expect(mockCompleteAccountSetup).toHaveBeenCalledWith(
        { token: "  manual token  ", password: "Secure-Pass-42" },
        expect.any(AbortSignal),
      ),
    );
  });

  it("validates the code, password, confirmation, and mismatch locally", async () => {
    render(<AccountSetupForm />);
    const user = userEvent.setup();
    await screen.findByLabelText("Setup code");

    await user.click(screen.getByRole("button", { name: "Set password" }));
    expect(screen.getByText("Enter your setup code.")).toBeInTheDocument();
    expect(screen.getByText("Enter a new password.")).toBeInTheDocument();
    expect(screen.getByText("Confirm your new password.")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Setup code"), "manual-code");
    await user.type(screen.getByLabelText("New password"), "Secure-Pass-42");
    await user.type(screen.getByLabelText("Confirm password"), "different");
    await user.click(screen.getByRole("button", { name: "Set password" }));

    expect(screen.getByText("Passwords do not match.")).toBeInTheDocument();
    expect(mockCompleteAccountSetup).not.toHaveBeenCalled();
  });

  it("prevents duplicate submission and disables sensitive controls while pending", async () => {
    window.history.replaceState({}, "", "/setup#token=one-use-code");
    const request = deferred<{ ok: true; status: 204 }>();
    mockCompleteAccountSetup.mockReturnValue(request.promise);
    render(<AccountSetupForm />);
    const user = userEvent.setup();

    await screen.findByText("Setup link ready.");
    await fillPasswords(user);
    const submit = screen.getByRole("button", { name: "Set password" });
    await user.dblClick(submit);

    expect(mockCompleteAccountSetup).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole("button", { name: "Setting password…" }),
    ).toBeDisabled();
    expect(screen.getByLabelText("New password")).toBeDisabled();
    expect(screen.getByLabelText("Confirm password")).toBeDisabled();

    request.resolve({ ok: true, status: 204 });
    expect(
      await screen.findByText("Password set successfully."),
    ).toBeInTheDocument();
  });

  it("places safe backend field errors at their relevant controls", async () => {
    mockCompleteAccountSetup.mockResolvedValue({
      ok: false,
      status: 400,
      fieldErrors: {
        token: "Backend token detail must not be shown.",
        password: "This password is too common.",
      },
      nonFieldError: null,
    });
    render(<AccountSetupForm />);
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText("Setup code"), "bad-token");
    await fillPasswords(user);
    await user.click(screen.getByRole("button", { name: "Set password" }));

    expect(
      await screen.findByText(
        "This setup link is invalid or expired.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("This password is too common.")).toBeInTheDocument();
    expect(
      screen.queryByText("Backend token detail must not be shown."),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText("New password")).toHaveAttribute(
      "aria-describedby",
      "setup-password-error",
    );
  });

  it("shows a safe form-level failure and preserves values for retry", async () => {
    mockCompleteAccountSetup.mockResolvedValue({
      ok: false,
      status: 503,
      fieldErrors: {},
      nonFieldError: "SkillTrack is temporarily unavailable.",
    });
    render(<AccountSetupForm />);
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText("Setup code"), "retry-code");
    await fillPasswords(user);
    await user.click(screen.getByRole("button", { name: "Set password" }));

    expect(
      await screen.findByText("SkillTrack is temporarily unavailable."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Setup code")).toHaveValue("retry-code");
    expect(screen.getByLabelText("New password")).toHaveValue(
      "Secure-Pass-42",
    );
  });

  it("shows a safe fallback when the setup request cannot complete", async () => {
    mockCompleteAccountSetup.mockRejectedValue(new Error("private transport detail"));
    render(<AccountSetupForm />);
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText("Setup code"), "retry-code");
    await fillPasswords(user);
    await user.click(screen.getByRole("button", { name: "Set password" }));

    expect(
      await screen.findByText(
        "We could not complete account setup. Please try again.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText("private transport detail")).not.toBeInTheDocument();
  });

  it("clears sensitive state after success and offers sign-in without redirecting", async () => {
    window.history.replaceState({}, "", "/setup#token=private-setup-code");
    const localStorageSpy = vi.spyOn(window.localStorage, "setItem");
    const sessionStorageSpy = vi.spyOn(window.sessionStorage, "setItem");
    mockCompleteAccountSetup.mockResolvedValue({ ok: true, status: 204 });
    render(<AccountSetupForm />);
    const user = userEvent.setup();

    await screen.findByText("Setup link ready.");
    await fillPasswords(user);
    await user.click(screen.getByRole("button", { name: "Set password" }));

    expect(
      await screen.findByText("Password set successfully."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("If your school has activated the account, you can sign in. Otherwise, ask an administrator to activate it."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /go to sign in/i })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(window.location.pathname).toBe("/setup");
    expect(screen.queryByLabelText("New password")).not.toBeInTheDocument();
    expect(screen.queryByText("private-setup-code")).not.toBeInTheDocument();
    expect(localStorageSpy).not.toHaveBeenCalled();
    expect(sessionStorageSpy).not.toHaveBeenCalled();
    localStorageSpy.mockRestore();
    sessionStorageSpy.mockRestore();
  });
});
