"use client";

import { CircleAlert, LoaderCircle, RotateCw } from "lucide-react";
import Link from "next/link";
import { useCallback, useLayoutEffect, useRef, useState } from "react";

import { useAuth } from "@/components/auth/use-auth";
import styles from "./teacher-parent-requests.module.css";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { loadTeacherParentReportRequests } from "@/lib/parent-portal/client";
import {
  parseTeacherParentReportRequestList, teacherRequestInstant,
  type ParentReportRequestStatus,
  type TeacherParentReportRequest,
  type UserIdentity,
} from "@/lib/parent-portal/types";

function identityDisplayName(identity: UserIdentity): string {
  const fullName = [identity.first_name.trim(), identity.last_name.trim()]
    .filter(Boolean)
    .join(" ");
  return fullName || `@${identity.username}`;
}

function describeError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "Parent requests are available only to teachers reviewing their own assessments.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not load parent requests. Please try again.";
}

const STATUS_LABEL: Record<ParentReportRequestStatus, string> = {
  PENDING: "Pending",
  APPROVED: "Approved",
  REJECTED: "Rejected",
};

const STATUS_STYLES: Record<ParentReportRequestStatus, string> = {
  PENDING: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200",
  APPROVED: "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200",
  REJECTED: "border-red-200 bg-red-50 text-red-900 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200",
};

type Phase =
  | { kind: "loading" }
  | { kind: "error"; message: string; denied: boolean }
  | { kind: "loaded"; requests: TeacherParentReportRequest[] };

type SortField = "assessment" | "parent" | "student" | "status" | "created_at";
type SortValue = `${SortField}:${"asc" | "desc"}`;
const SORT_OPTIONS: { value: SortValue; label: string }[] = [
  { value: "created_at:desc", label: "Request date: Newest first" },
  { value: "created_at:asc", label: "Request date: Oldest first" },
  { value: "assessment:asc", label: "Assessment: A–Z" },
  { value: "assessment:desc", label: "Assessment: Z–A" },
  { value: "parent:asc", label: "Parent: A–Z" },
  { value: "parent:desc", label: "Parent: Z–A" },
  { value: "student:asc", label: "Learner: A–Z" },
  { value: "student:desc", label: "Learner: Z–A" },
  { value: "status:asc", label: "Status: A–Z" },
  { value: "status:desc", label: "Status: Z–A" },
];
const COLUMNS: { field: SortField; label: string; width: string }[] = [
  { field: "student", label: "Learner", width: "w-[17%]" },
  { field: "parent", label: "Parent", width: "w-[17%]" },
  { field: "assessment", label: "Assessment", width: "w-[24%]" },
  { field: "status", label: "Status", width: "w-[12%]" },
  { field: "created_at", label: "Request Date", width: "w-[15%]" },
];
const CELL_CLASS = "block min-w-0 break-words align-top [overflow-wrap:anywhere] @min-[56rem]:table-cell @min-[56rem]:px-4 @min-[56rem]:py-3";
const MOBILE_LABEL_CLASS = "mb-1 block text-xs font-semibold text-muted-foreground @min-[56rem]:hidden";

function formatRequestDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? "Date unavailable" : new Intl.DateTimeFormat("en", {
    dateStyle: "medium", timeStyle: "short",
  }).format(date);
}

function compareRequests(a: TeacherParentReportRequest, b: TeacherParentReportRequest, field: SortField): number {
  if (field === "created_at") {
    const left = teacherRequestInstant(a.created_at);
    const right = teacherRequestInstant(b.created_at);
    return left === null || right === null || left === right ? 0 : left < right ? -1 : 1;
  }
  const value = (item: TeacherParentReportRequest) => field === "assessment"
    ? item.assessment_title
    : field === "status" ? STATUS_LABEL[item.status] : identityDisplayName(item[field]);
  return value(a).localeCompare(value(b), "en", { sensitivity: "base", numeric: true });
}

export function TeacherParentRequestsListPage() {
  const { user } = useAuth();
  return <RequestInbox key={`${user?.id}:${user?.role}`} />;
}

function RequestInbox() {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const activeRead = useRef<AbortController | null>(null);
  const unavailableHeading = useRef<HTMLHeadingElement>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | ParentReportRequestStatus>("ALL");
  const [sort, setSort] = useState<SortValue>("created_at:desc");
  const [sortField, sortDirection] = sort.split(":") as [SortField, "asc" | "desc"];
  const query = search.trim().toLocaleLowerCase();
  const requests = phase.kind === "loaded" ? phase.requests : [];
  const visibleRequests = requests.filter((item) => {
    const searchable = [item.assessment_title, identityDisplayName(item.parent), item.parent.username,
      identityDisplayName(item.student), item.student.username].join(" ").toLocaleLowerCase();
    return (statusFilter === "ALL" || item.status === statusFilter) && searchable.includes(query);
  }).sort((a, b) => {
    const comparison = compareRequests(a, b, sortField);
    return comparison * (sortDirection === "asc" ? 1 : -1) || a.id - b.id;
  });
  const controlsChanged = search !== "" || statusFilter !== "ALL" || sort !== "created_at:desc";

  function resetControls() {
    setSearch(""); setStatusFilter("ALL"); setSort("created_at:desc");
  }


  const refresh = useCallback(() => {
    activeRead.current?.abort();
    const request = new AbortController();
    activeRead.current = request;
    void loadTeacherParentReportRequests(request.signal).then((result) => {
      if (activeRead.current !== request || request.signal.aborted) return;
      const data = result.ok && result.status === 200 ? parseTeacherParentReportRequestList(result.data) : null;
      const denied = result.status === 401 || result.status === 403;
      setPhase(data ? { kind: "loaded", requests: data }
        : { kind: "error", message: describeError(result.ok ? 502 : result.status), denied });
    }).catch(() => {
      if (activeRead.current === request && !request.signal.aborted) {
        setPhase({ kind: "error", message: describeError(0), denied: false });
      }
    });
  }, []);

  function reload() {
    setPhase({ kind: "loading" });
    refresh();
  }

  useLayoutEffect(() => {
    refresh();
    return () => activeRead.current?.abort();
  }, [refresh]);

  useLayoutEffect(() => {
    if (phase.kind === "error" && phase.denied && document.activeElement === document.body) {
      unavailableHeading.current?.focus();
    }
  }, [phase]);

  const counts = phase.kind === "loaded" ? { ALL: requests.length, PENDING: 0, APPROVED: 0, REJECTED: 0 } : null;
  if (counts) for (const request of requests) counts[request.status]++;

  let content: React.ReactNode;
  if (phase.kind === "loading") {
    content = (
      <div
        role="status"
        aria-live="polite"
        className="flex min-h-48 items-center justify-center rounded-2xl border border-sky-100 bg-card text-sm text-muted-foreground dark:border-sky-900/40"
      >
        <LoaderCircle
          aria-hidden="true"
          className="mr-2 size-5 animate-spin text-sky-700 dark:text-sky-300"
        />
        Loading parent requests.
      </div>
    );
  } else if (phase.kind === "error") {
    content = (
      <section
        data-parent-requests-error
        role="alert"
        className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
      >
        <div className="flex items-start gap-3">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div>
            <h2 ref={unavailableHeading} tabIndex={-1} className="font-semibold">Parent requests unavailable</h2>
            <p className="mt-1 text-sm leading-6">{phase.message}</p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={reload}
          className="mt-5 h-11 rounded-xl border-amber-300 bg-white px-4 text-amber-950 hover:bg-amber-100 dark:border-amber-900/50 dark:bg-card dark:text-amber-200 dark:hover:bg-amber-950/40"
        >
          <RotateCw aria-hidden="true" className="size-4" />
          Try again
        </Button>
      </section>
    );
  } else if (phase.requests.length === 0) {
    content = (
      <div
        data-no-parent-requests
        className="rounded-2xl border border-sky-100 bg-card p-8 text-center text-sm text-muted-foreground dark:border-sky-900/40"
      >
        No parents have requested a report for your assessments yet.
      </div>
    );
  } else if (visibleRequests.length === 0) {
    content = (
      <div className="rounded-xl border border-dashed border-border bg-card p-8 text-center">
        <h2 className="font-semibold">No requests match your search or filter.</h2>
        <p className="mt-2 text-sm text-muted-foreground">Try another search or status, or reset the controls.</p>
      </div>
    );
  } else {
    content = (
      <div className="@container min-w-0 rounded-xl border border-border bg-card">
        <table role="table" className="block w-full text-left text-sm @min-[56rem]:table @min-[56rem]:table-fixed">
          <caption className="sr-only">Parent report requests</caption>
          <thead role="rowgroup" className="sr-only @min-[56rem]:not-sr-only @min-[56rem]:table-header-group">
            <tr role="row" className="border-b border-border bg-muted/50">
              {COLUMNS.map(({ field, label, width }) => (
                <th key={field} role="columnheader" scope="col" className={`${width} px-4 py-3 align-top`}
                  aria-sort={sortField === field ? (sortDirection === "asc" ? "ascending" : "descending") : "none"}>
                  <span className="@min-[56rem]:hidden">{label}</span>
                  <button type="button" className="hidden min-h-10 max-w-full items-center gap-1 rounded-md text-left text-xs font-semibold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-sky-600 @min-[56rem]:inline-flex dark:focus-visible:ring-sky-400"
                    onClick={() => setSort(`${field}:${sortField === field && sortDirection === "asc" ? "desc" : "asc"}`)}>
                    {label}<span aria-hidden="true">{sortField === field ? (sortDirection === "asc" ? "↑" : "↓") : "↕"}</span>
                  </button>
                </th>
              ))}
              <th role="columnheader" scope="col" className="w-[15%] px-4 py-3 align-middle text-xs font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody role="rowgroup" className="block @min-[56rem]:table-row-group">
            {visibleRequests.map((item) => (
              <tr key={item.id} role="row" className="grid min-w-0 gap-3 border-b border-border p-4 last:border-b-0 @min-[56rem]:table-row @min-[56rem]:p-0">
                <td role="cell" className={CELL_CLASS}>
                  <span aria-hidden="true" className={MOBILE_LABEL_CLASS}>Learner</span>{identityDisplayName(item.student)}
                </td>
                <td role="cell" className={CELL_CLASS}>
                  <span aria-hidden="true" className={MOBILE_LABEL_CLASS}>Parent</span>{identityDisplayName(item.parent)}
                </td>
                <td role="cell" className={`${CELL_CLASS} font-semibold`}>
                  <span aria-hidden="true" className={MOBILE_LABEL_CLASS}>Assessment</span>{item.assessment_title}
                </td>
                <td role="cell" className={CELL_CLASS}>
                  <span aria-hidden="true" className={MOBILE_LABEL_CLASS}>Status</span>
                  <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${STATUS_STYLES[item.status]}`}>{STATUS_LABEL[item.status]}</span>
                </td>
                <td role="cell" className={`${CELL_CLASS} text-muted-foreground`}>
                  <span aria-hidden="true" className={MOBILE_LABEL_CLASS}>Request Date</span>
                  <time dateTime={item.created_at}>{formatRequestDate(item.created_at)}</time>
                </td>
                <td role="cell" className={CELL_CLASS}>
                  <span aria-hidden="true" className={MOBILE_LABEL_CLASS}>Actions</span>
                  <Link href={`/workspace/parent-requests/${item.id}`}
                    aria-label={`${item.status === "PENDING" ? "Review request" : "View request"}: ${item.assessment_title}, Parent ${identityDisplayName(item.parent)}, Learner ${identityDisplayName(item.student)}`}
                    className="inline-flex min-h-11 max-w-full items-center justify-center rounded-lg border border-sky-200 bg-card px-3 py-2 text-sm font-semibold text-sky-900 outline-none hover:bg-sky-50 focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:border-sky-800 dark:text-sky-200 dark:hover:bg-sky-950/40">
                    {item.status === "PENDING" ? "Review request" : "View request"}
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <section className={[styles.workspace, "grid min-w-0 gap-5"].join(" ")}>
      <header className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-4">
        <div className="min-w-0">
          <Link href="/workspace" className="text-sm font-medium text-primary underline-offset-4 hover:underline">Back to dashboard</Link>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">Parent report requests</h1>
          <p className="mt-1 text-sm text-muted-foreground">Review requests for read-only access to submitted learner results.</p>
        </div>
        <Button type="button" variant="outline" onClick={reload}>
          <RotateCw aria-hidden="true" /> Refresh
        </Button>
      </header>
      <div data-request-toolbar className="grid min-w-0 gap-3">
        <div data-request-statuses role="group" aria-label="Request status" className="flex flex-wrap gap-2">
          {(["ALL", "PENDING", "APPROVED", "REJECTED"] as const).map((status) => {
            const label = status === "ALL" ? "All requests" : STATUS_LABEL[status];
            return (
              <Button key={status} type="button" size="sm" variant={statusFilter === status ? "default" : "outline"}
                aria-label={counts ? label + " " + counts[status] : label}
                aria-pressed={statusFilter === status} onClick={() => setStatusFilter(status)}>
                {label}
                {counts && <span aria-hidden="true" className="rounded-full border border-current/25 px-1.5 tabular-nums">{counts[status]}</span>}
              </Button>
            );
          })}
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
          <div className="min-w-0 flex-1">
            <Label htmlFor="parent-requests-search">Search requests</Label>
            <Input id="parent-requests-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Assessment, Parent or Learner" className="mt-1" />
          </div>
          <div className="min-w-0 sm:min-w-56">
            <Label htmlFor="parent-requests-sort">Sort requests</Label>
            <Select id="parent-requests-sort" value={sort} onChange={(event) => setSort(event.target.value as SortValue)} className="mt-1">
              {SORT_OPTIONS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
            </Select>
          </div>
          {controlsChanged && <Button type="button" variant="outline" onClick={resetControls}>Reset controls</Button>}
        </div>
        {counts && <p role="status" className="text-sm text-muted-foreground">{visibleRequests.length} of {counts.ALL} requests shown</p>}
      </div>
      {content}
    </section>
  );
}
