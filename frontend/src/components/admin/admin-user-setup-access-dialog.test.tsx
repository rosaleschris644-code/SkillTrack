import { useState } from "react";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockIssueAdminAccountSetupToken = vi.fn();
const mockUpdateAdminUserEmail = vi.fn();
const mockSendAdminAccountSetupInvitation = vi.fn();
const mockSendAdminPasswordReset = vi.fn();

vi.mock("@/lib/accounts/client", () => ({
  issueAdminAccountSetupToken: (...args: unknown[]) =>
    mockIssueAdminAccountSetupToken(...args),
  updateAdminUserEmail: (...args: unknown[]) =>
    mockUpdateAdminUserEmail(...args),
  sendAdminAccountSetupInvitation: (...args: unknown[]) =>
    mockSendAdminAccountSetupInvitation(...args),
  sendAdminPasswordReset: (...args: unknown[]) => mockSendAdminPasswordReset(...args),
}));

import { AdminUserSetupAccessDialog } from "@/components/admin/admin-user-setup-access-dialog";
import type { AdminUserRecord } from "@/lib/accounts/types";

const ACTIVE_USER: AdminUserRecord = {
  id: 5,
  username: "terry.teach",
  role: "TEACHER",
  is_active: true,
  first_name: "Terry",
  last_name: "Teach",
  email: "teacher@example.com",
  setup_available: true,
};

const EXPIRES_AT = "2026-09-16T08:30:00Z";

function successResult(token = "setup-token") {
  return {
    ok: true as const,
    status: 201,
    data: { token, expires_at: EXPIRES_AT },
  };
}

function DialogHarness({ user = ACTIVE_USER }: { user?: AdminUserRecord }) {
  const [open, setOpen] = useState(true);
  return (
    <>
      {!open ? (
        <button type="button" onClick={() => setOpen(true)}>
          Reopen setup access
        </button>
      ) : null}
      <AdminUserSetupAccessDialog
        open={open}
        onOpenChange={setOpen}
        user={user}
      />
    </>
  );
}

function renderDialog(user = ACTIVE_USER) {
  return render(<DialogHarness user={user} />);
}

beforeEach(() => {
  mockIssueAdminAccountSetupToken.mockReset();
  mockUpdateAdminUserEmail.mockReset();
  mockSendAdminAccountSetupInvitation.mockReset();
  mockSendAdminPasswordReset.mockReset();
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
  });
});

describe("AdminUserSetupAccessDialog", () => {
  it("sends an explicit password reset only for an active account with saved email", async () => {
    mockSendAdminPasswordReset.mockResolvedValue({ ok: true, status: 201, data: { expires_at: EXPIRES_AT } });
    const user = userEvent.setup();
    renderDialog({ ...ACTIVE_USER, setup_available: false });
    await user.click(screen.getByRole("button", { name: "Send password reset" }));
    expect(mockSendAdminPasswordReset).toHaveBeenCalledWith(5, expect.any(AbortSignal));
    expect(await screen.findByText("Password reset sent")).toBeInTheDocument();
    expect(mockSendAdminPasswordReset).toHaveBeenCalledTimes(1);
    expect(mockSendAdminAccountSetupInvitation).not.toHaveBeenCalled();
  });

  it("does not offer a reset for an inactive or email-less account", () => {
    renderDialog({ ...ACTIVE_USER, setup_available: false, is_active: false, email: "" });
    expect(screen.getByRole("button", { name: "Send password reset" })).toBeDisabled();
  });

  it("does not offer setup links to an established password holder", () => {
    renderDialog({ ...ACTIVE_USER, setup_available: false });
    expect(screen.queryByRole("button", { name: "Send setup email" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Generate setup link" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send password reset" })).toBeEnabled();
  });
  it("starts with account context and the reissue warning without generating", () => {
    renderDialog();

    expect(screen.getByText("Terry Teach")).toBeInTheDocument();
    expect(screen.getByText("@terry.teach · Teacher")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Sending a new setup email or generating a new setup link makes any previous unused setup link for this account stop working.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Generate setup link" }),
    ).toBeInTheDocument();
    expect(mockIssueAdminAccountSetupToken).not.toHaveBeenCalled();
    expect(mockSendAdminAccountSetupInvitation).not.toHaveBeenCalled();
  });

  it("initializes the editable email from the saved value and requires explicit save", async () => {
    const user = userEvent.setup();
    renderDialog();

    const email = screen.getByLabelText("Email");
    expect(email).toHaveValue("teacher@example.com");
    expect(screen.getByRole("button", { name: "Save email" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Send setup email" })).toBeEnabled();

    await user.clear(email);
    await user.type(email, " Changed@Example.com ");
    expect(mockUpdateAdminUserEmail).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Send setup email" })).toBeDisabled();
    expect(
      screen.getByText("Save the email change before sending an invitation."),
    ).toBeInTheDocument();
  });

  it("keeps email invitations disabled for a blank saved address", () => {
    renderDialog({ ...ACTIVE_USER, email: "" });

    expect(screen.getByLabelText("Email")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Send setup email" })).toBeDisabled();
    expect(
      screen.getByText("Save an email address to enable email invitations."),
    ).toBeInTheDocument();
  });

  it("saves the exact email draft and immediately enables invitation delivery", async () => {
    const updated = { ...ACTIVE_USER, email: "Changed@Example.COM" };
    mockUpdateAdminUserEmail.mockResolvedValue({ ok: true, status: 200, data: updated });
    const user = userEvent.setup();
    renderDialog();

    const email = screen.getByLabelText("Email");
    await user.clear(email);
    await user.type(email, "Changed@Example.COM");
    await user.click(screen.getByRole("button", { name: "Save email" }));

    expect(mockUpdateAdminUserEmail).toHaveBeenCalledWith(
      5,
      "Changed@Example.COM",
      expect.any(AbortSignal),
    );
    expect(await screen.findByText("Email address saved.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send setup email" })).toBeEnabled();
  });

  it("allows an existing email to be explicitly cleared", async () => {
    mockUpdateAdminUserEmail.mockResolvedValue({
      ok: true,
      status: 200,
      data: { ...ACTIVE_USER, email: "" },
    });
    const user = userEvent.setup();
    renderDialog();

    await user.clear(screen.getByLabelText("Email"));
    await user.click(screen.getByRole("button", { name: "Save email" }));

    expect(mockUpdateAdminUserEmail).toHaveBeenCalledWith(
      5,
      "",
      expect.any(AbortSignal),
    );
    expect(await screen.findByText("Email address cleared.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send setup email" })).toBeDisabled();
  });

  it("prevents duplicate email saves and blocks closing while save is pending", async () => {
    let resolveSave: (value: unknown) => void = () => {};
    mockUpdateAdminUserEmail.mockReturnValue(
      new Promise((resolve) => {
        resolveSave = resolve;
      }),
    );
    const user = userEvent.setup();
    renderDialog();

    const email = screen.getByLabelText("Email");
    await user.clear(email);
    await user.type(email, "new@example.com");
    const save = screen.getByRole("button", { name: "Save email" });
    await user.click(save);
    await user.click(save);

    expect(mockUpdateAdminUserEmail).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Saving…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Close" })).toBeDisabled();

    await act(async () =>
      resolveSave({
        ok: true,
        status: 200,
        data: { ...ACTIVE_USER, email: "new@example.com" },
      }),
    );
  });

  it("shows a backend email error and clears it when the draft changes", async () => {
    mockUpdateAdminUserEmail.mockResolvedValue({
      ok: false,
      status: 400,
      fieldErrors: { email: "Enter a valid email address." },
      nonFieldError: null,
    });
    const user = userEvent.setup();
    renderDialog();

    const email = screen.getByLabelText("Email");
    await user.clear(email);
    await user.type(email, "invalid");
    await user.click(screen.getByRole("button", { name: "Save email" }));
    expect(await screen.findByText("Enter a valid email address.")).toHaveAttribute(
      "id",
      "admin-user-setup-email-error",
    );

    await user.type(email, ".com");
    expect(screen.queryByText("Enter a valid email address.")).not.toBeInTheDocument();
  });

  it("sends only after explicit action and shows recipient and expiry without a link", async () => {
    mockSendAdminAccountSetupInvitation.mockResolvedValue({
      ok: true,
      status: 201,
      data: { expires_at: EXPIRES_AT },
    });
    const user = userEvent.setup();
    renderDialog();

    expect(mockSendAdminAccountSetupInvitation).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Send setup email" }));

    expect(mockSendAdminAccountSetupInvitation).toHaveBeenCalledWith(
      5,
      expect.any(AbortSignal),
    );
    expect(
      await screen.findByText("Setup email sent to teacher@example.com."),
    ).toBeInTheDocument();
    expect(document.querySelector("time")).toHaveAttribute("datetime", EXPIRES_AT);
    expect(screen.queryByLabelText("Setup link")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /copy/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send setup email" })).not.toBeInTheDocument();
  });

  it("prevents duplicate sends and blocks closing while an invitation is pending", async () => {
    let resolveSend: (value: unknown) => void = () => {};
    mockSendAdminAccountSetupInvitation.mockReturnValue(new Promise((resolve) => { resolveSend = resolve; }));
    const user = userEvent.setup();
    renderDialog();

    const send = screen.getByRole("button", { name: "Send setup email" });
    await user.click(send);
    await user.click(send);
    expect(mockSendAdminAccountSetupInvitation).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Sending…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Close" })).toBeDisabled();

    await act(async () => resolveSend({ ok: true, status: 201, data: { expires_at: EXPIRES_AT } }));
  });

  it("ignores a late email-save response after unmount and aborts its signal", async () => {
    let resolveSave: (value: unknown) => void = () => {};
    mockUpdateAdminUserEmail.mockReturnValue(new Promise((resolve) => { resolveSave = resolve; }));
    const user = userEvent.setup();
    const view = renderDialog();

    await user.clear(screen.getByLabelText("Email"));
    await user.type(screen.getByLabelText("Email"), "new@example.com");
    await user.click(screen.getByRole("button", { name: "Save email" }));
    const signal = mockUpdateAdminUserEmail.mock.calls[0][2] as AbortSignal;
    view.unmount();
    expect(signal.aborted).toBe(true);
    await act(async () => resolveSave({ ok: true, status: 200, data: { ...ACTIVE_USER, email: "new@example.com" } }));
  });

  it("allows setup-link generation for an inactive user with a neutral note", () => {
    renderDialog({ ...ACTIVE_USER, is_active: false });

    expect(
      screen.getByText(
        "This account is inactive. After password setup, an administrator must activate it before sign-in.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Generate setup link" }),
    ).toBeEnabled();
  });

  it("allows an inactive user to receive an email invitation", async () => {
    mockSendAdminAccountSetupInvitation.mockResolvedValue({
      ok: true,
      status: 201,
      data: { expires_at: EXPIRES_AT },
    });
    const user = userEvent.setup();
    renderDialog({ ...ACTIVE_USER, is_active: false });

    await user.click(screen.getByRole("button", { name: "Send setup email" }));

    expect(
      await screen.findByText("Setup email sent to teacher@example.com."),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "This account is inactive. After password setup, an administrator must activate it before sign-in.",
      ),
    ).toBeInTheDocument();
  });

  it("issues for the exact user and blocks duplicate submission and closing while pending", async () => {
    let resolveIssue: (value: unknown) => void = () => {};
    mockIssueAdminAccountSetupToken.mockReturnValue(
      new Promise((resolve) => {
        resolveIssue = resolve;
      }),
    );
    const user = userEvent.setup();
    renderDialog();

    const generate = screen.getByRole("button", { name: "Generate setup link" });
    await user.click(generate);
    await user.click(generate);

    expect(mockIssueAdminAccountSetupToken).toHaveBeenCalledTimes(1);
    expect(mockIssueAdminAccountSetupToken).toHaveBeenCalledWith(
      5,
      expect.any(AbortSignal),
    );
    expect(screen.getByRole("button", { name: "Generating…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Close" })).toBeDisabled();

    await act(async () => {
      resolveIssue(successResult());
    });
    expect(await screen.findByLabelText("Setup link")).toBeInTheDocument();
  });

  it("builds an encoded fragment URL, displays expiry, and does not persist it", async () => {
    const token = "token+/=?# value";
    mockIssueAdminAccountSetupToken.mockResolvedValue(successResult(token));
    const localStorageSpy = vi.spyOn(window.localStorage, "setItem");
    const sessionStorageSpy = vi.spyOn(window.sessionStorage, "setItem");
    const user = userEvent.setup();
    renderDialog();

    await user.click(screen.getByRole("button", { name: "Generate setup link" }));

    const input = await screen.findByLabelText("Setup link");
    const expected = `${window.location.origin}/setup#token=${encodeURIComponent(token)}`;
    expect(input).toHaveValue(expected);
    expect(input).toHaveAttribute("readonly");
    expect(expected).not.toContain("?token=");
    const expiry = document.querySelector("time");
    expect(expiry).toHaveAttribute("datetime", EXPIRES_AT);
    expect(expiry).not.toHaveTextContent("");
    expect(localStorageSpy).not.toHaveBeenCalled();
    expect(sessionStorageSpy).not.toHaveBeenCalled();
  });

  it("copies only after explicit user action and announces success", async () => {
    mockIssueAdminAccountSetupToken.mockResolvedValue(successResult());
    const user = userEvent.setup();
    const writeText = vi
      .spyOn(navigator.clipboard, "writeText")
      .mockResolvedValue(undefined);
    renderDialog();

    await user.click(screen.getByRole("button", { name: "Generate setup link" }));
    const link = (await screen.findByLabelText("Setup link")) as HTMLInputElement;
    expect(writeText).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Copy setup link" }));

    expect(writeText).toHaveBeenCalledWith(link.value);
    expect(await screen.findByText("Setup link copied.")).toBeInTheDocument();
  });

  it("keeps the readonly link available when clipboard access fails", async () => {
    mockIssueAdminAccountSetupToken.mockResolvedValue(successResult());
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValueOnce(
      new Error("clipboard denied"),
    );
    renderDialog();

    await user.click(screen.getByRole("button", { name: "Generate setup link" }));
    const link = await screen.findByLabelText("Setup link");
    await user.click(screen.getByRole("button", { name: "Copy setup link" }));

    expect(
      await screen.findByText(
        "We could not copy the setup link. Select and copy it manually.",
      ),
    ).toBeInTheDocument();
    expect(link).toBeInTheDocument();
    expect(link).toHaveAttribute("readonly");
  });

  it("clears the generated link and feedback before reopening", async () => {
    mockIssueAdminAccountSetupToken.mockResolvedValue(successResult("old-token"));
    const user = userEvent.setup();
    renderDialog();

    await user.click(screen.getByRole("button", { name: "Generate setup link" }));
    await screen.findByLabelText("Setup link");
    await user.click(screen.getByRole("button", { name: "Copy setup link" }));
    await screen.findByText("Setup link copied.");
    await user.click(screen.getByRole("button", { name: "Done" }));
    await user.click(screen.getByRole("button", { name: "Reopen setup access" }));

    expect(screen.queryByLabelText("Setup link")).not.toBeInTheDocument();
    expect(screen.queryByText("Setup link copied.")).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue(/old-token/)).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Generate setup link" }),
    ).toBeInTheDocument();
  });

  it.each([
    [401, "Your session has expired. Sign in again."],
    [403, "User administration is available only to administrators."],
    [404, "This user is no longer available."],
    [503, "SkillTrack is temporarily unavailable. Please try again."],
  ])("shows the safe status-specific message for %i", async (status, message) => {
    mockIssueAdminAccountSetupToken.mockResolvedValue({
      ok: false,
      status,
      fieldErrors: {},
      nonFieldError: "backend-specific detail",
    });
    const user = userEvent.setup();
    renderDialog();

    await user.click(screen.getByRole("button", { name: "Generate setup link" }));

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByText("backend-specific detail")).not.toBeInTheDocument();
  });

  it.each([
    [401, "Your session has expired. Sign in again."],
    [403, "User administration is available only to administrators."],
    [404, "This user is no longer available."],
    [503, "SkillTrack is temporarily unavailable. Please try again."],
  ])("shows the safe invitation message for %i", async (status, message) => {
    mockSendAdminAccountSetupInvitation.mockResolvedValue({
      ok: false,
      status,
      fieldErrors: {},
      nonFieldError: "provider-specific detail",
    });
    const user = userEvent.setup();
    renderDialog();

    await user.click(screen.getByRole("button", { name: "Send setup email" }));

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByText("provider-specific detail")).not.toBeInTheDocument();
  });

  it("shows a structured invitation email error at the email field", async () => {
    mockSendAdminAccountSetupInvitation.mockResolvedValue({
      ok: false,
      status: 400,
      fieldErrors: { email: "Add a valid email address before sending." },
      nonFieldError: null,
    });
    const user = userEvent.setup();
    renderDialog();

    await user.click(screen.getByRole("button", { name: "Send setup email" }));

    expect(
      await screen.findByText("Add a valid email address before sending."),
    ).toHaveAttribute("id", "admin-user-setup-email-error");
  });

  it("shows a safe non-field mutation error", async () => {
    mockIssueAdminAccountSetupToken.mockResolvedValue({
      ok: false,
      status: 400,
      fieldErrors: {},
      nonFieldError: "This account cannot receive a setup link.",
    });
    const user = userEvent.setup();
    renderDialog();

    await user.click(screen.getByRole("button", { name: "Generate setup link" }));

    expect(
      await screen.findByText("This account cannot receive a setup link."),
    ).toBeInTheDocument();
  });
});
