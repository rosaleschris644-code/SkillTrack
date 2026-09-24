"use client";

import { Plus, Search } from "lucide-react";
import { useEffect, useState } from "react";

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
  return [identity.first_name, identity.last_name].filter(Boolean).join(" ") || identity.username;
}

function matches(identity: AdminParentLearnerIdentity, term: string): boolean {
  return [identity.username, identity.first_name, identity.last_name, identity.email,
    `${identity.first_name} ${identity.last_name}`]
    .some((value) => value.toLowerCase().includes(term));
}

function Identity({ label, identity }: { label: string; identity: AdminParentLearnerIdentity }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 break-words font-semibold text-foreground">{displayName(identity)}</p>
      <p className="break-all text-sm text-muted-foreground">@{identity.username}</p>
      <p className="break-all text-sm text-muted-foreground">{identity.email || "No email address"}</p>
      {!identity.is_active ? <span className="mt-1 inline-block text-xs font-semibold text-amber-700 dark:text-amber-300">Account inactive</span> : null}
    </div>
  );
}

export function AdminParentLearnerLinksPage() {
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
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

  const term = search.trim().toLowerCase();
  const visible = current.kind !== "loaded" ? [] : term
    ? current.links.filter((link) => matches(link.parent, term) || matches(link.student, term))
    : current.links;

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
      <ul className="divide-y divide-sky-100 dark:divide-sky-900/40">
        {visible.map((link) => {
          const canVerify = link.parent.is_active && link.student.is_active;
          return (
            <li key={link.id}>
              <article className="py-4 sm:py-5">
                <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-center lg:gap-5">
                  <Identity label="Parent" identity={link.parent} />
                  <Identity label="Learner" identity={link.student} />
                  <div
                    role="group"
                    aria-label={`Actions for ${link.parent.username} and ${link.student.username}`}
                    className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-1 lg:justify-end"
                  >
                    <span className={cn("rounded-full border px-2.5 py-1 text-xs font-semibold", link.is_verified
                      ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200"
                      : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200")}
                    >{link.is_verified ? "Verified" : "Unverified"}</span>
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
                </div>
              </article>
            </li>
          );
        })}
      </ul>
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
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
          {current.kind === "loaded" ? `${visible.length} ${visible.length === 1 ? "link" : "links"} shown` : "Loading…"}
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
