"use client";

import { Plus, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { AdminParentLearnerLinkConfirmDialog } from "@/components/admin/admin-parent-learner-link-confirm-dialog";
import { AdminParentLearnerLinkCreateDialog } from "@/components/admin/admin-parent-learner-link-create-dialog";
import {
  CurriculumListEmptyState, CurriculumListErrorState, CurriculumListSkeleton,
} from "@/components/academics/curriculum-list-states";
import { CURRICULUM_PANEL_SURFACE } from "@/components/academics/curriculum-surfaces";
import {
  AMBER_CAUTION_ACTION_COLORS, CurriculumPrimaryButton,
  EMERALD_POSITIVE_ACTION_COLORS, MutationSuccessBanner,
} from "@/components/academics/mutation-form-helpers";
import { AssessmentPageShell } from "@/components/assessments/assessment-page-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { loadAdminParentLearnerLinks } from "@/lib/admin-parent-links/client";
import type { AdminParentLearnerIdentity, AdminParentLearnerLink } from "@/lib/admin-parent-links/types";
import { cn } from "@/lib/utils";

type Filter = "all" | "verified" | "unverified";
type SortField = "parent" | "student" | "verification" | "created";
type SortValue = `${SortField}:${"asc" | "desc"}`;
const SORT_OPTIONS: { value: SortValue; label: string }[] = [
  { value: "created:desc", label: "Created: Newest first" },
  { value: "created:asc", label: "Created: Oldest first" },
  { value: "parent:asc", label: "Parent name: A–Z" },
  { value: "parent:desc", label: "Parent name: Z–A" },
  { value: "student:asc", label: "Learner name: A–Z" },
  { value: "student:desc", label: "Learner name: Z–A" },
  { value: "verification:asc", label: "Verification: Unverified first" },
  { value: "verification:desc", label: "Verification: Verified first" },
];
const COLUMNS: { label: string; width: string; field?: SortField }[] = [
  { label: "Parent", width: "w-[28%]", field: "parent" },
  { label: "Learner", width: "w-[28%]", field: "student" },
  { label: "Verification", width: "w-[20%]", field: "verification" },
  { label: "Actions", width: "w-[24%]" },
];
const CELL_CLASS = "block min-w-0 break-words align-top [overflow-wrap:anywhere] @min-[64rem]:table-cell @min-[64rem]:px-4 @min-[64rem]:py-4";
const MOBILE_LABEL_CLASS = "mb-1 block text-xs font-semibold text-muted-foreground @min-[64rem]:hidden";
const CREATED_DATE_FORMAT = new Intl.DateTimeFormat("en", {
  year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
});
type Phase =
  | { key: string; kind: "loading" }
  | { key: string; kind: "error"; message: string }
  | { key: string; kind: "loaded"; links: AdminParentLearnerLink[] };

function errorMessage(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "Parent and learner links are available only to administrators.";
  if (status === 503) return "SkillTrack is temporarily unavailable. Please try again.";
  return "We could not load parent and learner links. Please try again.";
}

function displayName(identity: AdminParentLearnerIdentity): string {
  return [identity.first_name.trim(), identity.last_name.trim()].filter(Boolean).join(" ") || identity.username;
}

function normalizeSearch(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function epochMicroseconds(value: string): bigint | null {
  // The API parser validates calendar dates and offsets. Keep all six supported
  // fractional digits, and guard conversion so malformed input cannot throw.
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!match) return null;
  const wholeSecondMilliseconds = Date.parse(`${match[1]}${match[3]}`);
  if (!Number.isSafeInteger(wholeSecondMilliseconds)) return null;
  return BigInt(wholeSecondMilliseconds) * BigInt(1000)
    + BigInt((match[2] ?? "").padEnd(6, "0"));
}

function matches(identity: AdminParentLearnerIdentity, term: string): boolean {
  return [identity.username, displayName(identity), identity.email]
    .some((value) => normalizeSearch(value).includes(term));
}

function Identity({ label, identity }: { label: string; identity: AdminParentLearnerIdentity }) {
  return (
    <div className="min-w-0">
      <span aria-hidden="true" className={MOBILE_LABEL_CLASS}>{label}</span>
      <p className="break-words font-semibold text-foreground [overflow-wrap:anywhere]">{displayName(identity)}</p>
      <p className="break-all text-sm text-muted-foreground">@{identity.username}</p>
      <p className="break-all text-sm text-muted-foreground">{identity.email || "No email address"}</p>
      {!identity.is_active ? <span className="mt-1 inline-block text-xs font-semibold text-amber-700 dark:text-amber-300">Account inactive</span> : null}
    </div>
  );
}

export function AdminParentLearnerLinksPage() {
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortValue>("created:desc");
  const [sortField, sortDirection] = sort.split(":") as [SortField, "asc" | "desc"];
  const [reloadKey, setReloadKey] = useState(0);
  const [phase, setPhase] = useState<Phase>({ key: "all:0", kind: "loading" });
  const [createOpen, setCreateOpen] = useState(false);
  const [confirmLink, setConfirmLink] = useState<AdminParentLearnerLink | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const requestKey = `${filter}:${reloadKey}`;
  const current = phase.key === requestKey ? phase : { key: requestKey, kind: "loading" as const };

  useEffect(() => {
    const controller = new AbortController();
    const verified = filter === "all" ? undefined : filter === "verified";
    void loadAdminParentLearnerLinks({ verified }, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setPhase(result.ok
        ? { key: requestKey, kind: "loaded", links: result.data }
        : { key: requestKey, kind: "error", message: errorMessage(result.status) });
    }).catch(() => {
      if (!controller.signal.aborted) setPhase({ key: requestKey, kind: "error", message: errorMessage(0) });
    });
    return () => controller.abort();
  }, [filter, requestKey]);

  const visible = useMemo(() => {
    if (phase.key !== requestKey || phase.kind !== "loaded") return [];
    const term = normalizeSearch(search);
    return phase.links.filter((link) => matches(link.parent, term) || matches(link.student, term))
      .sort((a, b) => {
        let comparison: number;
        if (sortField === "created") {
          const first = epochMicroseconds(a.created_at);
          const second = epochMicroseconds(b.created_at);
          comparison = first === null || second === null ? 0
            : first < second ? -1 : first > second ? 1 : 0;
        } else if (sortField === "verification") {
          comparison = Number(a.is_verified) - Number(b.is_verified);
        } else {
          comparison = normalizeSearch(displayName(a[sortField])).localeCompare(
            normalizeSearch(displayName(b[sortField])), "en", { sensitivity: "base", numeric: true },
          );
        }
        return comparison * (sortDirection === "asc" ? 1 : -1) || a.id - b.id;
      });
  }, [phase, requestKey, search, sortField, sortDirection]);
  const sortLabel = SORT_OPTIONS.find((option) => option.value === sort)?.label;
  const controlsChanged = search !== "" || filter !== "all" || sort !== "created:desc";

  function resetControls() {
    setSearch("");
    setFilter("all");
    setSort("created:desc");
  }

  let content: React.ReactNode;
  if (current.kind === "loading") {
    content = <CurriculumListSkeleton label="Loading parent and learner links." />;
  } else if (current.kind === "error") {
    content = <CurriculumListErrorState message={current.message} onRetry={() => setReloadKey((key) => key + 1)} />;
  } else if (current.links.length === 0) {
    content = (
      <div className="space-y-4">
        <CurriculumListEmptyState
          title={filter === "all" ? "No parent and learner links yet." : `No ${filter} links found.`}
          description={filter === "all"
            ? "No Parent/Learner relationships have been created. Link a Parent and Learner to get started."
            : "Try another verification status or create a new link."}
        />
        <Button type="button" variant="outline" onClick={() => setCreateOpen(true)}>Link parent and learner</Button>
      </div>
    );
  } else if (visible.length === 0) {
    content = <CurriculumListEmptyState title="No links match your search." description="Try a different name, username, or email." />;
  } else {
    content = (
      <div className="@container min-w-0 rounded-xl border border-border bg-card">
      <table role="table" className="block w-full text-left text-sm @min-[64rem]:table @min-[64rem]:table-fixed">
        <caption className="sr-only">Parent and learner links</caption>
        <thead role="rowgroup" className="sr-only @min-[64rem]:not-sr-only @min-[64rem]:table-header-group">
          <tr role="row" className="border-b border-border bg-muted/50">
            {COLUMNS.map(({ label, width, field }) => (
              <th key={label} scope="col" role="columnheader" className={`${width} px-4 py-3 text-xs font-semibold text-foreground`}
                aria-sort={field === sortField ? (sortDirection === "asc" ? "ascending" : "descending") : field ? "none" : undefined}>
                {label}{field === sortField ? <span aria-hidden="true" className="ml-1 text-muted-foreground">{sortDirection === "asc" ? "↑" : "↓"}</span> : null}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup" className="block @min-[64rem]:table-row-group">
        {visible.map((link) => {
          const canVerify = link.parent.is_active && link.student.is_active;
          return (
            <tr key={link.id} role="row" className="grid min-w-0 gap-3 border-b border-border p-4 last:border-b-0 @min-[64rem]:table-row @min-[64rem]:p-0">
                <td role="cell" className={CELL_CLASS}>
                  <Identity label="Parent" identity={link.parent} />
                </td>
                <td role="cell" className={CELL_CLASS}>
                  <Identity label="Learner" identity={link.student} />
                </td>
                <td role="cell" className={CELL_CLASS}>
                  <span aria-hidden="true" className={MOBILE_LABEL_CLASS}>Verification</span>
                  <span className={cn("inline-block rounded-full border px-2.5 py-1 text-xs font-semibold", link.is_verified
                    ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200"
                    : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200")}
                  >{link.is_verified ? "Verified" : "Unverified"}</span>
                  <p className="mt-2 text-xs text-muted-foreground">Created <time dateTime={link.created_at}>{CREATED_DATE_FORMAT.format(new Date(link.created_at))}</time></p>
                </td>
                <td role="cell" className={CELL_CLASS}>
                  <span aria-hidden="true" className={MOBILE_LABEL_CLASS}>Actions</span>
                  <div
                    role="group"
                    aria-label={`Actions for ${link.parent.username} and ${link.student.username}`}
                    className="flex min-w-0 flex-wrap items-center gap-2"
                  >
                    <Button type="button" variant="outline" size="sm"
                      className={cn(
                        "min-h-10",
                        link.is_verified
                          ? AMBER_CAUTION_ACTION_COLORS
                          : EMERALD_POSITIVE_ACTION_COLORS,
                      )}
                      disabled={!link.is_verified && !canVerify}
                      aria-label={`${link.is_verified ? "Mark unverified" : "Verify link"} for ${link.parent.username} and ${link.student.username}`}
                      onClick={() => setConfirmLink(link)}>
                      {link.is_verified ? "Mark unverified" : "Verify link"}
                    </Button>
                    {!link.is_verified && !canVerify ? <p className="w-full text-xs text-muted-foreground">Both accounts must be active before this link can be verified.</p> : null}
                  </div>
                </td>
            </tr>
          );
        })}
        </tbody>
      </table>
      </div>
    );
  }

  return (
    <AssessmentPageShell
      eyebrow="User administration"
      title="Parent & learner links"
      description="Manage school-verified relationships between Parent and Student accounts."
      backHref="/workspace/users"
      backLabel="Back to user administration"
      action={<CurriculumPrimaryButton type="button" onClick={() => setCreateOpen(true)}><Plus aria-hidden="true" className="size-4" />Link parent and learner</CurriculumPrimaryButton>}
    >
      {success ? <MutationSuccessBanner message={success} /> : null}
      <div className={cn("flex flex-col gap-3 p-4 sm:flex-row sm:flex-wrap sm:items-end sm:p-5", CURRICULUM_PANEL_SURFACE)}>
        <div className="min-w-0 flex-1 sm:min-w-56">
          <Label htmlFor="parent-links-search">Search links</Label>
          <div className="relative mt-1.5">
            <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input id="parent-links-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)}
              placeholder="Search names, usernames, or email…" className="pl-8" />
          </div>
        </div>
        <div className="min-w-0 sm:min-w-44">
          <Label htmlFor="parent-links-filter">Verification status</Label>
          <Select id="parent-links-filter" value={filter} className="mt-1.5 h-9" onChange={(event) => setFilter(event.target.value as Filter)}>
            <option value="all">All links</option>
            <option value="verified">Verified</option>
            <option value="unverified">Unverified</option>
          </Select>
        </div>
        <div className="min-w-0 sm:min-w-52">
          <Label htmlFor="parent-links-sort">Sort links</Label>
          <Select id="parent-links-sort" value={sort} className="mt-1.5 h-9" onChange={(event) => setSort(event.target.value as SortValue)}>
            {SORT_OPTIONS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </Select>
        </div>
        {controlsChanged ? <Button type="button" variant="outline" className="min-h-10" onClick={resetControls}>Reset controls</Button> : null}
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
          {current.kind === "loaded"
            ? `${visible.length} of ${current.links.length} links shown in the loaded verification subset · ${sortLabel}`
            : current.kind === "error" ? "Links unavailable." : "Loading…"}
        </p>
      </div>
      <div className="mt-4">{content}</div>
      {createOpen ? <AdminParentLearnerLinkCreateDialog onOpenChange={setCreateOpen} onCreated={() => {
        setSuccess("Parent and learner linked. Verify the relationship to grant access.");
        setReloadKey((key) => key + 1);
      }} /> : null}
      {confirmLink ? <AdminParentLearnerLinkConfirmDialog link={confirmLink} onOpenChange={(open) => { if (!open) setConfirmLink(null); }}
        onUpdated={(updated) => {
          setSuccess(updated.is_verified ? "Parent and learner link verified." : "Parent and learner link marked unverified. Parent access has been revoked.");
          setReloadKey((key) => key + 1);
        }} /> : null}
    </AssessmentPageShell>
  );
}
