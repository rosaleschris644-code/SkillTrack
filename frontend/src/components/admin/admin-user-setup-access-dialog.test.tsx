import { useState } from "react";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockIssueAdminAccountSetupToken = vi.fn();

vi.mock("@/lib/accounts/client", () => ({
  issueAdminAccountSetupToken: (...args: unknown[]) =>
    mockIssueAdminAccountSetupToken(...args),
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
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
  });
});

describe("AdminUserSetupAccessDialog", () => {
  it("starts with account context and the reissue warning without generating", () => {
    renderDialog();

    expect(screen.getByText("Terry Teach")).toBeInTheDocument();
    expect(screen.getByText("@terry.teach · Teacher")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Any previous unused setup link for this account will stop working.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Generate setup link" }),
    ).toBeInTheDocument();
    expect(mockIssueAdminAccountSetupToken).not.toHaveBeenCalled();
  });

  it("allows setup-link generation for an inactive user with a neutral note", () => {
    renderDialog({ ...ACTIVE_USER, is_active: false });

    expect(
      screen.getByText(
        "This account is inactive and cannot sign in until it is activated.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Generate setup link" }),
    ).toBeEnabled();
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
