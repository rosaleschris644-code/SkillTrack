import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
      <p>Link {link.id}: {link.parent.username} and {link.student.username}</p>
      <button onClick={() => { onUpdated({ ...link, is_verified: !link.is_verified }); onOpenChange(false); }}>Save verification</button>
    </div>
  ),
}));

import { AdminParentLearnerLinksPage } from "@/components/admin/admin-parent-learner-links-page";
import type { AdminParentLearnerLink } from "@/lib/admin-parent-links/types";

const LINK = {
  id: 7,
  parent: { id: 10, username: "pat.parent", first_name: "Pat", last_name: "Parent", email: "pat@example.com", is_active: true },
  student: { id: 20, username: "lee.learner", first_name: "Lee", last_name: "Learner", email: "lee@example.com", is_active: true },
  is_verified: false,
  created_at: "2026-09-21T08:30:00Z", updated_at: "2026-09-21T08:30:00Z",
};

const LINKS: AdminParentLearnerLink[] = [LINK, {
  ...LINK, id: 12, is_verified: true, created_at: "2026-09-23T08:30:00Z",
  parent: { ...LINK.parent, username: "amy.parent", first_name: "Amy", last_name: "Alpha" },
  student: { ...LINK.student, username: "zoe.learner", first_name: "Zoe", last_name: "Zulu" },
}, {
  ...LINK, id: 2, created_at: "2026-09-22T08:30:00Z",
  parent: { ...LINK.parent, username: "zoe.parent", first_name: "Zoe", last_name: "Zulu" },
  student: { ...LINK.student, username: "amy.learner", first_name: "Amy", last_name: "Alpha" },
}];

function parentOrder(): string[] {
  return within(screen.getByRole("table", { name: "Parent and learner links" })).getAllByRole("row").slice(1)
    .map((row) => within(within(row).getAllByRole("cell")[0]).getByText(/^@/).textContent ?? "");
}

beforeEach(() => { mockLoad.mockReset(); });

describe("AdminParentLearnerLinksPage", () => {
  it.each([
    ["parent:asc", ["amy.parent", "pat.parent", "zoe.parent"]],
    ["parent:desc", ["zoe.parent", "pat.parent", "amy.parent"]],
    ["student:asc", ["zoe.parent", "pat.parent", "amy.parent"]],
    ["student:desc", ["amy.parent", "pat.parent", "zoe.parent"]],
    ["verification:asc", ["zoe.parent", "pat.parent", "amy.parent"]],
    ["verification:desc", ["amy.parent", "zoe.parent", "pat.parent"]],
    ["created:asc", ["pat.parent", "zoe.parent", "amy.parent"]],
    ["created:desc", ["amy.parent", "zoe.parent", "pat.parent"]],
  ])("sorts the complete loaded subset by %s without refetching", async (sort, expected) => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: LINKS });
    const user = userEvent.setup();
    render(<AdminParentLearnerLinksPage />);
    await screen.findByRole("table");
    expect(screen.getByLabelText("Sort links")).toHaveValue("created:desc");
    expect(parentOrder()).toEqual(["@amy.parent", "@zoe.parent", "@pat.parent"]);
    await user.selectOptions(screen.getByLabelText("Sort links"), sort);
    expect(parentOrder()).toEqual(expected.map((name) => `@${name}`));
    expect(mockLoad).toHaveBeenCalledTimes(1);
  });

  it("keeps all frozen records, never mutates API data and breaks every sort tie by numeric ID", async () => {
    const ids = [100, 2, 11, 10, 9, 8, 7, 6, 5, 4, 3, 1];
    const data = Object.freeze(ids.map((id) => Object.freeze({
      ...LINK, id, parent: Object.freeze({ ...LINK.parent, username: `parent-${id}` }),
      student: Object.freeze({ ...LINK.student }),
    })));
    mockLoad.mockResolvedValue({ ok: true, status: 200, data });
    const user = userEvent.setup();
    render(<AdminParentLearnerLinksPage />);
    await screen.findByRole("table");
    const expected = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 100].map((id) => `@parent-${id}`);
    for (const sort of ["parent:asc", "parent:desc", "student:asc", "student:desc", "verification:asc", "verification:desc", "created:asc", "created:desc"]) {
      await user.selectOptions(screen.getByLabelText("Sort links"), sort);
      expect(parentOrder()).toEqual(expected);
    }
    expect(data.map((link) => link.id)).toEqual(ids);
    expect(screen.getByRole("status")).toHaveTextContent("12 of 12 links shown in the loaded verification subset");
    expect(mockLoad).toHaveBeenCalledTimes(1);
  });

  it("compares created dates as instants across offsets rather than text", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: [
      { ...LINKS[0], created_at: "2026-09-21T10:00:00+08:00" },
      { ...LINKS[1], created_at: "2026-09-21T03:00:00Z" },
      { ...LINKS[2], created_at: "2026-09-21T02:00:00Z" },
    ] });
    const user = userEvent.setup();
    render(<AdminParentLearnerLinksPage />);
    await screen.findByRole("table");
    expect(parentOrder()).toEqual(["@amy.parent", "@zoe.parent", "@pat.parent"]);
    await user.selectOptions(screen.getByLabelText("Sort links"), "created:asc");
    expect(parentOrder()).toEqual(["@zoe.parent", "@pat.parent", "@amy.parent"]);
  });

  it.each([
    ["reported same-millisecond case", "2026-10-19T00:00:00.123100Z", "2026-10-19T00:00:00.123900Z"],
    ["sixth fractional digit", "2026-10-19T00:00:00.123100Z", "2026-10-19T00:00:00.123101Z"],
    ["different timezone offsets", "2026-10-19T08:00:00.123100+08:00", "2026-10-18T19:00:00.123900-05:00"],
    ["pre-epoch instants", "1969-12-31T23:59:59.123100Z", "1969-12-31T23:59:59.123101Z"],
    ["large epoch values", "9999-10-19T00:00:00.123100Z", "9999-10-19T00:00:00.123101Z"],
  ])("preserves microsecond ordering for %s without mutating API records", async (_label, earlier, later) => {
    const data = Object.freeze([
      Object.freeze({ ...LINK, id: 1, created_at: earlier, parent: { ...LINK.parent, username: "earlier.parent" } }),
      Object.freeze({ ...LINK, id: 2, created_at: later, parent: { ...LINK.parent, username: "later.parent" } }),
    ]);
    mockLoad.mockResolvedValue({ ok: true, status: 200, data });
    const user = userEvent.setup();
    render(<AdminParentLearnerLinksPage />);
    await screen.findByRole("table");
    expect(parentOrder()).toEqual(["@later.parent", "@earlier.parent"]);
    await user.selectOptions(screen.getByLabelText("Sort links"), "created:asc");
    expect(parentOrder()).toEqual(["@earlier.parent", "@later.parent"]);
    await user.selectOptions(screen.getByLabelText("Sort links"), "created:desc");
    expect(parentOrder()).toEqual(["@later.parent", "@earlier.parent"]);
    expect(data.map((link) => [link.id, link.created_at])).toEqual([[1, earlier], [2, later]]);
    expect(mockLoad).toHaveBeenCalledTimes(1);
  });

  it("uses ascending numeric ID ties for equal microsecond instants across timezone offsets", async () => {
    const data = Object.freeze([
      Object.freeze({ ...LINK, id: 100, created_at: "2026-10-19T00:00:00.123100Z", parent: { ...LINK.parent, username: "parent-100" } }),
      Object.freeze({ ...LINK, id: 2, created_at: "2026-10-19T08:00:00.1231+08:00", parent: { ...LINK.parent, username: "parent-2" } }),
      Object.freeze({ ...LINK, id: 10, created_at: "2026-10-18T19:00:00.123100-05:00", parent: { ...LINK.parent, username: "parent-10" } }),
    ]);
    mockLoad.mockResolvedValue({ ok: true, status: 200, data });
    const user = userEvent.setup();
    render(<AdminParentLearnerLinksPage />);
    await screen.findByRole("table");
    expect(parentOrder()).toEqual(["@parent-2", "@parent-10", "@parent-100"]);
    await user.selectOptions(screen.getByLabelText("Sort links"), "created:asc");
    expect(parentOrder()).toEqual(["@parent-2", "@parent-10", "@parent-100"]);
    expect(data.map((link) => link.id)).toEqual([100, 2, 10]);
    expect(mockLoad).toHaveBeenCalledTimes(1);
  });

  it.each([" PAT   PARENT ", "LEE   LEARNER", "GUARDIAN10", "child20", "PAT@EXAMPLE", "LEE@EXAMPLE", "Pat", "Parent", "Lee", "Learner"])(
    "normalizes local identity search for %s", async (search) => {
      mockLoad.mockResolvedValue({ ok: true, status: 200, data: [
        { ...LINK,
          parent: { ...LINK.parent, username: "guardian10", first_name: " Pat ", last_name: " Parent " },
          student: { ...LINK.student, username: "child20" },
        },
        { ...LINKS[1],
          parent: { ...LINKS[1].parent, username: "amy.guardian", email: "amy@example.com" },
          student: { ...LINKS[1].student, username: "zoe.child", email: "zoe@example.com" },
        },
      ] });
      render(<AdminParentLearnerLinksPage />);
      await screen.findByRole("table");
      fireEvent.change(screen.getByLabelText("Search links"), { target: { value: search } });
      expect(screen.getByText("Pat Parent")).toBeInTheDocument();
      expect(parentOrder()).toEqual(["@guardian10"]);
      expect(mockLoad).toHaveBeenCalledTimes(1);
    },
  );

  it("combines server verification filtering with local search/sort and resets defaults", async () => {
    mockLoad.mockResolvedValueOnce({ ok: true, status: 200, data: LINKS })
      .mockResolvedValueOnce({ ok: true, status: 200, data: [LINKS[1]] })
      .mockResolvedValueOnce({ ok: true, status: 200, data: LINKS });
    const user = userEvent.setup();
    render(<AdminParentLearnerLinksPage />);
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Verification status"), "verified");
    await screen.findByRole("table");
    expect(mockLoad).toHaveBeenLastCalledWith({ verified: true }, expect.any(AbortSignal));
    await user.selectOptions(screen.getByLabelText("Sort links"), "student:desc");
    await user.type(screen.getByLabelText("Search links"), "Zoe Zulu");
    expect(parentOrder()).toEqual(["@amy.parent"]);
    expect(screen.getByRole("status")).toHaveTextContent("1 of 1 links shown in the loaded verification subset");
    expect(mockLoad).toHaveBeenCalledTimes(2);
    await user.click(screen.getByRole("button", { name: "Reset controls" }));
    await screen.findByText("Pat Parent");
    expect(screen.getByLabelText("Verification status")).toHaveValue("all");
    expect(screen.getByLabelText("Sort links")).toHaveValue("created:desc");
    expect(screen.getByLabelText("Search links")).toHaveValue("");
    expect(parentOrder()).toEqual(["@amy.parent", "@zoe.parent", "@pat.parent"]);
    expect(mockLoad).toHaveBeenCalledTimes(3);
    fireEvent.change(screen.getByLabelText("Search links"), { target: { value: "missing" } });
    expect(screen.getByText("No links match your search.")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("0 of 3 links shown");
    await user.click(screen.getByRole("button", { name: "Reset controls" }));
    expect(parentOrder()).toHaveLength(3);
    expect(mockLoad).toHaveBeenCalledTimes(3);
  });

  it("provides four scoped columns and accurate sort semantics with no hidden interactive headers", async () => {
    const longName = "LongName".repeat(20);
    const email = `${"longemail".repeat(20)}@example.com`;
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: [{
      ...LINK, parent: { ...LINK.parent, first_name: longName, email },
    }] });
    const user = userEvent.setup();
    render(<AdminParentLearnerLinksPage />);
    const table = await screen.findByRole("table", { name: "Parent and learner links" });
    const headers = within(table).getAllByRole("columnheader");
    expect(headers.map((header) => header.childNodes[0].textContent)).toEqual(["Parent", "Learner", "Verification", "Actions"]);
    for (const header of headers) expect(header).toHaveAttribute("scope", "col");
    expect(headers[0]).toHaveAttribute("aria-sort", "none");
    await user.selectOptions(screen.getByLabelText("Sort links"), "parent:asc");
    expect(headers[0]).toHaveAttribute("aria-sort", "ascending");
    await user.selectOptions(screen.getByLabelText("Sort links"), "student:desc");
    expect(headers[0]).toHaveAttribute("aria-sort", "none");
    expect(headers[1]).toHaveAttribute("aria-sort", "descending");
    expect(within(table.querySelector("thead")!).queryByRole("button")).not.toBeInTheDocument();
    expect(table.parentElement).toHaveClass("@container");
    expect(table).toHaveClass("block", "@min-[64rem]:table");
    const row = screen.getByText(`@${LINK.parent.username}`).closest("tr")!;
    expect(row).toHaveClass("grid", "@min-[64rem]:table-row");
    const cells = within(row).getAllByRole("cell");
    expect(cells).toHaveLength(4);
    cells.forEach((cell) => expect(cell).toHaveClass("@min-[64rem]:table-cell"));
    expect(screen.getByText(`${longName} Parent`)).toHaveClass("[overflow-wrap:anywhere]");
    expect(screen.getByText(email)).toHaveClass("break-all");
    expect(row.querySelector("time")).toHaveAttribute("datetime", LINK.created_at);
    const action = within(row).getByRole("button", { name: /Verify link for/ });
    action.focus();
    expect(action).toHaveFocus();
  });

  it("ignores stale filter responses and aborts the current request on unmount", async () => {
    let resolve!: (value: unknown) => void;
    mockLoad.mockReturnValueOnce(new Promise((done) => { resolve = done; }))
      .mockResolvedValueOnce({ ok: true, status: 200, data: [LINKS[1]] });
    const user = userEvent.setup();
    const view = render(<AdminParentLearnerLinksPage />);
    const firstSignal = mockLoad.mock.calls[0][1] as AbortSignal;
    await user.selectOptions(screen.getByLabelText("Verification status"), "verified");
    await screen.findByRole("table");
    expect(firstSignal.aborted).toBe(true);
    await act(async () => { resolve({ ok: true, status: 200, data: [LINK] }); });
    expect(parentOrder()).toEqual(["@amy.parent"]);
    const latestSignal = mockLoad.mock.calls[1][1] as AbortSignal;
    view.unmount();
    expect(latestSignal.aborted).toBe(true);
  });

  it("passes the selected link identity to confirmation after sorting and searching", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: LINKS });
    const user = userEvent.setup();
    render(<AdminParentLearnerLinksPage />);
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Sort links"), "parent:asc");
    await user.type(screen.getByLabelText("Search links"), "Amy Alpha");
    await user.click(screen.getByRole("button", { name: "Mark unverified for amy.parent and zoe.learner" }));
    expect(within(screen.getByRole("dialog")).getByText("Link 12: amy.parent and zoe.learner")).toBeInTheDocument();
    expect(mockLoad).toHaveBeenCalledTimes(1);
  });

  it("renders compact semantic relationship records with distinct identities and statuses", async () => {
    mockLoad.mockResolvedValue({
      ok: true,
      status: 200,
      data: [LINK, { ...LINK, id: 8, is_verified: true }],
    });
    render(<AdminParentLearnerLinksPage />);
    expect(screen.getByText("Loading parent and learner links.")).toBeInTheDocument();
    const [parent] = await screen.findAllByText("Pat Parent");
    const row = parent.closest("tr")!;
    expect(within(row).getAllByRole("cell")).toHaveLength(4);
    expect(within(row).getByText("Lee Learner")).toBeInTheDocument();
    expect(within(row).getByText("Parent")).toBeInTheDocument();
    expect(within(row).getByText("Learner")).toBeInTheDocument();
    expect(within(screen.getByRole("table")).getByText("Unverified")).toBeInTheDocument();
    expect(within(screen.getByRole("table")).getByText("Verified")).toBeInTheDocument();
    expect(
      within(row).getByRole("group", {
        name: "Actions for pat.parent and lee.learner",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("2 of 2 links shown in the loaded verification subset");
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

  it.each(["verified", "unverified"])("distinguishes no links from an empty %s subset and offers create", async (filter) => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: [] });
    const user = userEvent.setup();
    render(<AdminParentLearnerLinksPage />);
    expect(await screen.findByText("No parent and learner links yet.")).toBeInTheDocument();
    await user.click(screen.getByLabelText("Verification status"));
    await user.selectOptions(screen.getByLabelText("Verification status"), filter);
    expect(await screen.findByText(`No ${filter} links found.`)).toBeInTheDocument();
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

  it.each(["parent", "student"] as const)("blocks verification for an inactive %s but preserves historical unverify", async (identity) => {
    const historical = { ...LINK, [identity]: { ...LINK[identity], is_active: false } };
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: [historical, { ...historical, id: 8, is_verified: true }] });
    const user = userEvent.setup();
    render(<AdminParentLearnerLinksPage />);
    expect((await screen.findAllByText("Account inactive"))).toHaveLength(2);
    expect(screen.getByRole("button", { name: /Verify link for pat.parent/ })).toBeDisabled();
    expect(screen.getByText("Both accounts must be active before this link can be verified.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Mark unverified for pat.parent/ })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: /Verify link for pat.parent/ }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Mark unverified for pat.parent/ }));
    expect(within(screen.getByRole("dialog")).getByText("Link 8: pat.parent and lee.learner")).toBeInTheDocument();
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save verification" }));
    expect(await screen.findByText("Parent and learner link marked unverified. Parent access has been revoked.")).toBeInTheDocument();
    await waitFor(() => expect(mockLoad).toHaveBeenCalledTimes(2));
  });
});
