"use client";

import { KeyRound, Link2, Plus, Search, Upload } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { AdminUserCreateDialog } from "@/components/admin/admin-user-create-dialog";
import { AdminUserSetupAccessDialog } from "@/components/admin/admin-user-setup-access-dialog";
import { AdminUserStatusConfirmDialog } from "@/components/admin/admin-user-status-confirm-dialog";
import {
  CurriculumListEmptyState,
  CurriculumListErrorState,
  CurriculumListSkeleton,
} from "@/components/academics/curriculum-list-states";
import { CurriculumStatusBadge } from "@/components/academics/curriculum-status-badge";
import {
  AMBER_CAUTION_ACTION_COLORS,
  EMERALD_POSITIVE_ACTION_COLORS,
  MutationSuccessBanner,
} from "@/components/academics/mutation-form-helpers";
import { OperationalPage } from "@/components/workspace/operational-page";
import { Button, buttonVariants } from "@/components/ui/button";
import { FilterDisclosure } from "@/components/ui/filter-disclosure";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { loadAdminUsers } from "@/lib/accounts/client";
import type { AdminUserRecord, ManagedRole } from "@/lib/accounts/types";
import { cn } from "@/lib/utils";

const ROLE_LABELS: Record<ManagedRole, string> = {
  TEACHER: "Teacher",
  STUDENT: "Student",
  PARENT: "Parent",
};

const ROLE_FILTER_OPTIONS: readonly (ManagedRole | "")[] = [
  "",
  "TEACHER",
  "STUDENT",
  "PARENT",
];

function describeError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "User administration is available only to administrators.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not load users. Please try again.";
}

type Phase =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "loaded"; users: AdminUserRecord[] };

function displayName(user: AdminUserRecord): string {
  const full = [user.first_name.trim(), user.last_name.trim()].filter(Boolean).join(" ");
  return full || user.username;
}

type SortField = "username" | "name" | "role" | "status";
type SortValue = `${SortField}:${"asc" | "desc"}`;
const SORT_OPTIONS: { value: SortValue; label: string }[] = [
  { value: "username:asc", label: "Username: A–Z" },
  { value: "username:desc", label: "Username: Z–A" },
  { value: "name:asc", label: "Display name: A–Z" },
  { value: "name:desc", label: "Display name: Z–A" },
  { value: "role:asc", label: "Role: A–Z" },
  { value: "role:desc", label: "Role: Z–A" },
  { value: "status:asc", label: "Status: Active first" },
  { value: "status:desc", label: "Status: Inactive first" },
];
const COLUMNS: { label: string; width: string; fields: SortField[] }[] = [
  { label: "User", width: "w-[24%]", fields: ["username", "name"] },
  { label: "Email", width: "w-[24%]", fields: [] },
  { label: "Role", width: "w-[12%]", fields: ["role"] },
  { label: "Status", width: "w-[16%]", fields: ["status"] },
  { label: "Actions", width: "w-[24%]", fields: [] },
];
const CELL_CLASS = "block min-w-0 break-words align-top [overflow-wrap:anywhere] @min-[58rem]:table-cell @min-[58rem]:px-4 @min-[58rem]:py-3";

function normalizeSearch(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

export function AdminUsersPage() {
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortValue>("username:asc");
  const [sortField, sortDirection] = sort.split(":") as [SortField, "asc" | "desc"];
  const [roleFilter, setRoleFilter] = useState<"" | ManagedRole>("");
  const [statusFilter, setStatusFilter] = useState<"" | "active" | "inactive">(
    "",
  );
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [reloadKey, setReloadKey] = useState(0);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [setupAccessRecord, setSetupAccessRecord] =
    useState<AdminUserRecord | null>(null);
  const [statusRecord, setStatusRecord] = useState<AdminUserRecord | null>(
    null,
  );

  const effectiveKey = `${roleFilter}::${statusFilter}::${reloadKey}`;

  // Render-time reset (React's documented pattern for adjusting state from a
  // changed derived key) rather than an unconditional setState in the effect
  // body, which would trigger a cascading render on every key change.
  const [committedKey, setCommittedKey] = useState(effectiveKey);
  if (committedKey !== effectiveKey) {
    setCommittedKey(effectiveKey);
    setPhase({ kind: "loading" });
  }

  useEffect(() => {
    const controller = new AbortController();

    void loadAdminUsers(
      {
        role: roleFilter || undefined,
        status: statusFilter || undefined,
      },
      controller.signal,
    )
      .then((result) => {
        if (controller.signal.aborted) return;
        setPhase(
          result.ok
            ? { kind: "loaded", users: result.data }
            : { kind: "error", message: describeError(result.status) },
        );
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setPhase({ kind: "error", message: describeError(0) });
      });

    return () => controller.abort();
    // Only effectiveKey should drive a refetch — role/status are already
    // folded into it, and this effect intentionally ignores `search`, which
    // filters the already-loaded list client-side below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveKey]);

  const visible = useMemo(() => {
    if (phase.kind !== "loaded") return [];
    const term = normalizeSearch(search);
    return phase.users.filter(
      (user) =>
        [user.username, displayName(user), user.email].some((value) => normalizeSearch(value).includes(term)),
    ).sort((a, b) => {
      const value = (user: AdminUserRecord) => sortField === "name" ? displayName(user)
        : sortField === "role" ? ROLE_LABELS[user.role]
        : sortField === "status" ? (user.is_active ? "Active" : "Inactive") : user.username;
      const comparison = value(a).localeCompare(value(b), "en", { sensitivity: "base", numeric: true });
      return comparison * (sortDirection === "asc" ? 1 : -1) || a.id - b.id;
    });
  }, [search, phase, sortField, sortDirection]);
  const hasServerFilters = roleFilter !== "" || statusFilter !== "";
  const controlsChanged = search !== "" || hasServerFilters || sort !== "username:asc";

  function resetControls() {
    setSearch(""); setSort("username:asc"); setRoleFilter(""); setStatusFilter("");
  }

  let content: React.ReactNode;
  if (phase.kind === "loading") {
    content = <CurriculumListSkeleton label="Loading users." />;
  } else if (phase.kind === "error") {
    content = (
      <CurriculumListErrorState
        message={phase.message}
        onRetry={() => setReloadKey((value) => value + 1)}
      />
    );
  } else if (phase.users.length === 0) {
    content = (
      <CurriculumListEmptyState
        title={hasServerFilters ? "No users match the selected role or status." : "No users found."}
        description={hasServerFilters ? "Try another role or status, or reset the controls." : "No teacher, student, or parent accounts have been created yet."}
      />
    );
  } else if (visible.length === 0) {
    content = (
      <CurriculumListEmptyState
        title="No users match your search."
        description="Try a different username, name, or email."
      />
    );
  } else {
    content = (
      <div className="@container min-w-0">
      <table role="table" className="block w-full text-left text-sm leading-5 @min-[58rem]:table @min-[58rem]:table-fixed">
        <caption className="sr-only">Managed users</caption>
        <thead role="rowgroup" className="sr-only @min-[58rem]:not-sr-only @min-[58rem]:table-header-group">
          <tr role="row" className="op-table-head border-b border-border">
            {COLUMNS.map(({ label, width, fields }) => (
              <th key={label} scope="col" role="columnheader" className={`${width} px-4 py-3`}
                aria-sort={fields.includes(sortField) ? (sortDirection === "asc" ? "ascending" : "descending") : fields.length ? "none" : undefined}>
                {label}
                {fields.includes(sortField) ? <span aria-hidden="true" className="ml-1 text-muted-foreground">{label === "User" ? (sortField === "name" ? "(Display name) " : "(Username) ") : ""}{sortDirection === "asc" ? "↑" : "↓"}</span> : null}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup" className="block @min-[58rem]:table-row-group">
        {visible.map((user) => (
          <tr key={user.id} role="row" className="op-row grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(6.5rem,auto)] items-start gap-x-3 gap-y-2 border-b px-3 py-3 last:border-b-0 sm:px-4 @min-[58rem]:table-row @min-[58rem]:p-0">
                <td role="cell" className={cn(CELL_CLASS, "row-start-1 col-start-1")}>
                  <p className="break-words font-semibold text-foreground [overflow-wrap:anywhere]">
                    {displayName(user)}
                  </p>
                  <p className="mt-1 break-words text-sm text-muted-foreground [overflow-wrap:anywhere]">
                    @{user.username}
                  </p>
                </td>
                <td role="cell" className={cn(CELL_CLASS, "row-start-2 col-start-1")}>
                  <p className="break-words text-sm text-muted-foreground [overflow-wrap:anywhere]">
                    {user.email || "No email address"}
                  </p>
                </td>
                <td role="cell" className={cn(CELL_CLASS, "row-start-1 col-start-2")}>{ROLE_LABELS[user.role]}
                </td>
                <td role="cell" className={cn(CELL_CLASS, "row-start-2 col-start-2")}>
                  <CurriculumStatusBadge isActive={user.is_active} />
                  {user.setup_available === true ? <p className="mt-2 text-xs text-muted-foreground">Password setup needed</p> : null}
                </td>
                <td role="cell" className={cn(CELL_CLASS, "col-span-full row-start-3")}>
                <div
                  role="group"
                  aria-label={`Actions for ${user.username}`}
                  className="op-actions"
                >
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label={`Setup access for ${user.username}`}
                    onClick={() => setSetupAccessRecord(user)}
                    className="min-h-10 pointer-coarse:min-h-11"
                  >
                    <KeyRound aria-hidden="true" className="size-3.5" />
                    Setup access
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label={`${user.is_active ? "Deactivate" : "Activate"} ${user.username}`}
                    onClick={() => setStatusRecord(user)}
                    disabled={!user.is_active && user.setup_available === true}
                    className={
                      user.is_active
                        ? cn("min-h-10 pointer-coarse:min-h-11", AMBER_CAUTION_ACTION_COLORS)
                        : cn("min-h-10 pointer-coarse:min-h-11", EMERALD_POSITIVE_ACTION_COLORS)
                    }
                  >
                    {user.is_active ? "Deactivate" : "Activate"}
                  </Button>
                </div>
                </td>
          </tr>
        ))}
        </tbody>
      </table>
      </div>
    );
  }

  return (
    <OperationalPage
      title="User administration"
      description="Manage teacher, student, and parent accounts."
      actions={
        <>
          <Button
            type="button"
            onClick={() => setCreateOpen(true)}
          >
            <Plus aria-hidden="true" className="size-4" />
            Add user
          </Button>
          <Link
            href="/workspace/users/parent-links"
            className={buttonVariants({ variant: "outline" })}
          >
            <Link2 aria-hidden="true" className="size-4" />
            Parent &amp; learner links
          </Link>
          <Link
            href="/workspace/users/import"
            className={buttonVariants({ variant: "outline" })}
          >
            <Upload aria-hidden="true" className="size-4" />
            Import users
          </Link>
        </>
      }
    >
      {successMessage ? <MutationSuccessBanner message={successMessage} /> : null}

      <div className="op-surface filter-scope @container">
        <div className="grid gap-3 p-3 sm:p-4 @min-[52rem]:grid-cols-[minmax(13rem,1fr)_2fr] @min-[52rem]:items-end">
          <div className="min-w-0">
            <Label htmlFor="admin-users-search">Search users</Label>
            <div className="relative mt-1.5">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                id="admin-users-search"
                type="search"
                value={search}
                placeholder="Search by username, name, or email…"
                onChange={(event) => setSearch(event.target.value)}
                className="h-10 pl-8 pointer-coarse:h-11"
              />
            </div>
          </div>
          <FilterDisclosure activeCount={Number(Boolean(roleFilter)) + Number(Boolean(statusFilter)) + Number(sort !== "username:asc")}>
          <div className="grid grid-cols-2 items-end gap-3 @min-[46rem]:grid-cols-[repeat(2,minmax(6rem,1fr))_minmax(9rem,1.3fr)_auto]">
          <div className="min-w-0">
            <Label htmlFor="admin-users-role-filter">Role</Label>
            <Select
              id="admin-users-role-filter"
              value={roleFilter}
              onChange={(event) =>
                setRoleFilter(event.target.value as "" | ManagedRole)
              }
              className="mt-1.5 h-10 pointer-coarse:h-11"
            >
              {ROLE_FILTER_OPTIONS.map((role) => (
                <option key={role || "all"} value={role}>
                  {role ? ROLE_LABELS[role] : "All roles"}
                </option>
              ))}
            </Select>
          </div>
          <div className="min-w-0">
            <Label htmlFor="admin-users-status-filter">Status</Label>
            <Select
              id="admin-users-status-filter"
              value={statusFilter}
              onChange={(event) =>
                setStatusFilter(
                  event.target.value as "" | "active" | "inactive",
                )
              }
              className="mt-1.5 h-10 pointer-coarse:h-11"
            >
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </Select>
          </div>
          <div className="min-w-0">
            <Label htmlFor="admin-users-sort">Sort users</Label>
            <Select id="admin-users-sort" value={sort} onChange={(event) => setSort(event.target.value as SortValue)} className="mt-1.5 h-10 pointer-coarse:h-11">
              {SORT_OPTIONS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
            </Select>
          </div>
          {controlsChanged ? <Button type="button" variant="outline" onClick={resetControls} className="min-h-10 pointer-coarse:min-h-11">Reset controls</Button> : null}
          </div>
          </FilterDisclosure>
        </div>
        <p
          role="status"
          aria-live="polite"
          className="border-y border-border bg-muted/30 px-3 py-2 text-sm text-muted-foreground tabular-nums sm:px-4"
        >
          {phase.kind === "loaded"
            ? `${visible.length} of ${phase.users.length} users shown in the loaded role/status subset · ${SORT_OPTIONS.find((option) => option.value === sort)?.label}`
            : phase.kind === "error" ? "Users unavailable." : "Loading…"}
        </p>
        {content}
      </div>

      <AdminUserCreateDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={(user) => {
          setReloadKey((value) => value + 1);
          setSuccessMessage(
            `${ROLE_LABELS[user.role]} account "${user.username}" created.`,
          );
        }}
      />

      {setupAccessRecord ? (
        <AdminUserSetupAccessDialog
          key={setupAccessRecord.id}
          open={Boolean(setupAccessRecord)}
          onOpenChange={(open) => {
            if (!open) setSetupAccessRecord(null);
          }}
          user={setupAccessRecord}
          onUserUpdated={(updatedUser) => {
            setSetupAccessRecord(updatedUser);
            setPhase((current) =>
              current.kind === "loaded"
                ? {
                    kind: "loaded",
                    users: current.users.map((item) =>
                      item.id === updatedUser.id ? updatedUser : item,
                    ),
                  }
                : current,
            );
          }}
        />
      ) : null}

      {statusRecord ? (
        <AdminUserStatusConfirmDialog
          key={statusRecord.id}
          open={Boolean(statusRecord)}
          onOpenChange={(open) => {
            if (!open) setStatusRecord(null);
          }}
          user={statusRecord}
          onUpdated={(user) => {
            setStatusRecord(null);
            setReloadKey((value) => value + 1);
            setSuccessMessage(
              `"${user.username}" ${user.is_active ? "activated" : "deactivated"}.`,
            );
          }}
        />
      ) : null}
    </OperationalPage>
  );
}
