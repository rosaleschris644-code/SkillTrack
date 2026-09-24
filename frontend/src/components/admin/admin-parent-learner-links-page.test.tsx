import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mockLoad = vi.fn();
vi.mock("@/lib/admin-parent-links/client", () => ({
  loadAdminParentLearnerLinks: (...args: unknown[]) => mockLoad(...args),
}));
vi.mock("@/components/admin/admin-parent-learner-link-create-dialog", () => ({
  AdminParentLearnerLinkCreateDialog: ({ onOpenChange, onCreated }: { onOpenChange: (open: boolean) => void; onCreated: (link: unknown) => void }) => (
    <div role="dialog" aria-label="Link parent and learner">
      <button onClick={() => { onCreated({}); onOpenChange(false); }}>Save new link</button>
    </div>
  ),
}));
vi.mock("@/components/admin/admin-parent-learner-link-confirm-dialog", () => ({
  AdminParentLearnerLinkConfirmDialog: ({ link, onOpenChange, onUpdated }: {
    link: typeof LINK; onOpenChange: (open: boolean) => void; onUpdated: (link: typeof LINK) => void;
  }) => (
    <div role="dialog" aria-label="Confirm link change">
      <button onClick={() => { onUpdated({ ...link, is_verified: !link.is_verified }); onOpenChange(false); }}>Save verification</button>
    </div>
  ),
}));

import { AdminParentLearnerLinksPage } from "@/components/admin/admin-parent-learner-links-page";

const LINK = {
  id: 7,
  parent: { id: 10, username: "pat.parent", first_name: "Pat", last_name: "Parent", email: "pat@example.com", is_active: true },
  student: { id: 20, username: "lee.learner", first_name: "Lee", last_name: "Learner", email: "lee@example.com", is_active: true },
  is_verified: false,
  created_at: "2026-09-21T08:30:00Z", updated_at: "2026-09-21T08:30:00Z",
};

beforeEach(() => { mockLoad.mockReset(); });

describe("AdminParentLearnerLinksPage", () => {
  it("renders compact semantic relationship records with distinct identities and statuses", async () => {
    mockLoad.mockResolvedValue({
      ok: true,
      status: 200,
      data: [LINK, { ...LINK, id: 8, is_verified: true }],
    });
    render(<AdminParentLearnerLinksPage />);
    expect(screen.getByText("Loading parent and learner links.")).toBeInTheDocument();
    const [parent] = await screen.findAllByText("Pat Parent");
    const row = parent.closest("li")!;
    expect(row.querySelector("article")).toBeInTheDocument();
    expect(within(row).getByText("Lee Learner")).toBeInTheDocument();
    expect(within(row).getByText("Parent")).toBeInTheDocument();
    expect(within(row).getByText("Learner")).toBeInTheDocument();
    expect(within(screen.getByRole("list")).getByText("Unverified")).toBeInTheDocument();
    expect(within(screen.getByRole("list")).getByText("Verified")).toBeInTheDocument();
    expect(
      within(row).getByRole("group", {
        name: "Actions for pat.parent and lee.learner",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("2 links shown")).toBeInTheDocument();
    expect(mockLoad).toHaveBeenCalledWith({ verified: undefined }, expect.any(AbortSignal));
  });

  it("requests each verification subset and aborts the previous request", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: [LINK] });
    const user = userEvent.setup();
    render(<AdminParentLearnerLinksPage />);
    await screen.findByText("Pat Parent");
    const firstSignal = mockLoad.mock.calls[0][1] as AbortSignal;
    await user.selectOptions(screen.getByLabelText("Verification status"), "verified");
    await waitFor(() => expect(mockLoad).toHaveBeenCalledWith({ verified: true }, expect.any(AbortSignal)));
    expect(firstSignal.aborted).toBe(true);
    await user.selectOptions(screen.getByLabelText("Verification status"), "unverified");
    await waitFor(() => expect(mockLoad).toHaveBeenCalledWith({ verified: false }, expect.any(AbortSignal)));
  });

  it("searches both identities locally without refetching", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: [LINK] });
    const user = userEvent.setup();
    render(<AdminParentLearnerLinksPage />);
    await screen.findByText("Pat Parent");
    await user.type(screen.getByLabelText("Search links"), "lee@example.com");
    expect(screen.getByText("Pat Parent")).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Search links"));
    await user.type(screen.getByLabelText("Search links"), "pat.parent");
    expect(screen.getByText("Lee Learner")).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Search links"));
    await user.type(screen.getByLabelText("Search links"), "nobody");
    expect(screen.getByText("No links match your search.")).toBeInTheDocument();
    expect(mockLoad).toHaveBeenCalledTimes(1);
  });

  it("distinguishes no links from an empty verification subset and offers create", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: [] });
    const user = userEvent.setup();
    render(<AdminParentLearnerLinksPage />);
    expect(await screen.findByText("No parent and learner links yet.")).toBeInTheDocument();
    await user.click(screen.getByLabelText("Verification status"));
    await user.selectOptions(screen.getByLabelText("Verification status"), "verified");
    expect(await screen.findByText("No verified links found.")).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Link parent and learner" })[0]);
    expect(screen.getByRole("dialog", { name: "Link parent and learner" })).toBeInTheDocument();
  });

  it.each([
    [401, "Your session has expired. Sign in again."],
    [403, "Parent and learner links are available only to administrators."],
    [503, "SkillTrack is temporarily unavailable. Please try again."],
    [502, "We could not load parent and learner links. Please try again."],
  ])("shows a safe status-specific error for %i and retries", async (status, message) => {
    mockLoad.mockResolvedValueOnce({ ok: false, kind: "failure", status, message: "unsafe" });
    mockLoad.mockResolvedValueOnce({ ok: true, status: 200, data: [LINK] });
    const user = userEvent.setup();
    render(<AdminParentLearnerLinksPage />);
    expect(await screen.findByText(message)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Pat Parent")).toBeInTheDocument();
  });

  it("reloads and announces create and verification success", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: [LINK] });
    const user = userEvent.setup();
    render(<AdminParentLearnerLinksPage />);
    await screen.findByText("Pat Parent");
    await user.click(screen.getByRole("button", { name: "Link parent and learner" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save new link" }));
    expect(await screen.findByText("Parent and learner linked. Verify the relationship to grant access.")).toBeInTheDocument();
    await waitFor(() => expect(mockLoad).toHaveBeenCalledTimes(2));
    await user.click(screen.getByRole("button", { name: /Verify link for pat.parent/ }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save verification" }));
    expect(await screen.findByText("Parent and learner link verified.")).toBeInTheDocument();
    await waitFor(() => expect(mockLoad).toHaveBeenCalledTimes(3));
  });

  it("marks inactive identities and prevents verifying, but permits unverify", async () => {
    const historical = { ...LINK, parent: { ...LINK.parent, is_active: false } };
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: [historical, { ...historical, id: 8, is_verified: true }] });
    render(<AdminParentLearnerLinksPage />);
    expect((await screen.findAllByText("Account inactive"))).toHaveLength(2);
    expect(screen.getByRole("button", { name: /Verify link for pat.parent/ })).toBeDisabled();
    expect(screen.getByText("Both accounts must be active before this link can be verified.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Mark unverified for pat.parent/ })).toBeEnabled();
  });
});
