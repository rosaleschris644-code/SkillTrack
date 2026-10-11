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
import { CURRICULUM_PANEL_SURFACE } from "@/components/academics/curriculum-surfaces";
import {
  AMBER_CAUTION_ACTION_COLORS,
  CurriculumPrimaryButton,
  EMERALD_POSITIVE_ACTION_COLORS,
  MutationSuccessBanner,
} from "@/components/academics/mutation-form-helpers";
import { AssessmentPageShell } from "@/components/assessments/assessment-page-shell";
import { Button } from "@/components/ui/button";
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
  const full = [user.first_name, user.last_name].filter(Boolean).join(" ");
  return full || user.username;
}

export function AdminUsersPage() {
  const [search, setSearch] = useState("");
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
    const term = search.trim().toLowerCase();
    if (!term) return phase.users;
    return phase.users.filter(
      (user) =>
        user.username.toLowerCase().includes(term) ||
        user.first_name.toLowerCase().includes(term) ||
        user.last_name.toLowerCase().includes(term) ||
        user.email.toLowerCase().includes(term),
    );
  }, [search, phase]);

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
        title="No users found."
        description="No teacher, student, or parent accounts have been created yet."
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
      <ul className="divide-y divide-sky-100 dark:divide-sky-900/40">
        {visible.map((user) => (
          <li key={user.id}>
            <article className="py-4 sm:py-5">
              <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-5">
                <div className="min-w-0">
                  <p className="break-words font-semibold text-foreground">
                    {displayName(user)}
                  </p>
                  <p className="mt-1 break-words text-sm text-muted-foreground">
                    @{user.username} · {ROLE_LABELS[user.role]}
                  </p>
                  <p className="mt-1 break-all text-sm text-muted-foreground">
                    {user.email || "No email address"}
                  </p>
                </div>
                <div
                  role="group"
                  aria-label={`Actions for ${user.username}`}
                  className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end"
                >
                  <CurriculumStatusBadge isActive={user.is_active} />
                  {user.setup_available === true ? <span className="text-xs text-muted-foreground">Password setup needed</span> : null}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label={`Setup access for ${user.username}`}
                    onClick={() => setSetupAccessRecord(user)}
                    className="min-h-10"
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
                        ? cn("min-h-10", AMBER_CAUTION_ACTION_COLORS)
                        : cn("min-h-10", EMERALD_POSITIVE_ACTION_COLORS)
                    }
                  >
                    {user.is_active ? "Deactivate" : "Activate"}
                  </Button>
                </div>
              </div>
            </article>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <AssessmentPageShell
      eyebrow="User administration"
      title="User administration"
      description="Manage teacher, student, and parent accounts."
      backHref="/workspace"
      backLabel="Back to dashboard"
      action={
        <div className="flex flex-wrap gap-3">
          <CurriculumPrimaryButton
            type="button"
            onClick={() => setCreateOpen(true)}
          >
            <Plus aria-hidden="true" className="size-4" />
            Add user
          </CurriculumPrimaryButton>
          <Link
            href="/workspace/users/parent-links"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-sky-200 bg-white px-5 text-sm font-semibold text-sky-900 outline-none transition hover:bg-sky-50 focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:border-sky-800/60 dark:bg-card dark:text-sky-200 dark:hover:bg-sky-950/40"
          >
            <Link2 aria-hidden="true" className="size-4" />
            Parent &amp; learner links
          </Link>
          <Link
            href="/workspace/users/import"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-sky-200 bg-white px-5 text-sm font-semibold text-sky-900 outline-none transition hover:bg-sky-50 focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:border-sky-800/60 dark:bg-card dark:text-sky-200 dark:hover:bg-sky-950/40"
          >
            <Upload aria-hidden="true" className="size-4" />
            Import users
          </Link>
        </div>
      }
    >
      {successMessage ? <MutationSuccessBanner message={successMessage} /> : null}

      <div
        className={cn(
          "flex flex-col gap-3 p-4 sm:flex-row sm:flex-wrap sm:items-end sm:p-5",
          CURRICULUM_PANEL_SURFACE,
        )}
      >
        <div className="min-w-0 flex-1 sm:min-w-56">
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
              className="pl-8"
            />
          </div>
        </div>
        <div className="min-w-0 sm:min-w-40">
          <Label htmlFor="admin-users-role-filter">Role</Label>
          <Select
            id="admin-users-role-filter"
            value={roleFilter}
            onChange={(event) =>
              setRoleFilter(event.target.value as "" | ManagedRole)
            }
            className="mt-1.5 h-9"
          >
            {ROLE_FILTER_OPTIONS.map((role) => (
              <option key={role || "all"} value={role}>
                {role ? ROLE_LABELS[role] : "All roles"}
              </option>
            ))}
          </Select>
        </div>
        <div className="min-w-0 sm:min-w-40">
          <Label htmlFor="admin-users-status-filter">Status</Label>
          <Select
            id="admin-users-status-filter"
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(
                event.target.value as "" | "active" | "inactive",
              )
            }
            className="mt-1.5 h-9"
          >
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </Select>
        </div>
        <p
          role="status"
          aria-live="polite"
          className="text-sm text-muted-foreground"
        >
          {phase.kind === "loaded"
            ? `${visible.length} ${visible.length === 1 ? "user" : "users"} shown`
            : "Loading…"}
        </p>
      </div>

      <div className="mt-4">{content}</div>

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
    </AssessmentPageShell>
  );
}
