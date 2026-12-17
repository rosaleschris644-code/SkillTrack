"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/auth/use-auth";
import { Button } from "@/components/ui/button";
import { loadAuditLogs } from "@/lib/audit-logs/client";
import type { AuditAction, AuditRecord } from "@/lib/audit-logs/types";

const descriptions: Record<AuditAction, string> = {
  USER_ACTIVATED: "Account activated",
  USER_DEACTIVATED: "Account deactivated",
  ENROLLMENT_CREATED: "Enrollment created",
  ENROLLMENT_TRANSFERRED: "Enrollment transferred",
  TEACHER_ASSIGNMENT_CHANGED: "Teacher assignment changed",
  PARENT_LINK_VERIFIED: "Parent–learner link verified",
  ASSESSMENT_PUBLISHED: "Assessment published",
  REPORT_APPROVED: "Report approved",
  REPORT_REJECTED: "Report rejected",
  RECOMMENDATION_APPROVED: "Recommendation approved",
  CURRICULUM_CHANGED: "Curriculum record changed",
};
const date = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });
type State = { kind: "loading" } | { kind: "error"; status: number } | { kind: "ready"; records: AuditRecord[] };

function ActivityPreview() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void loadAuditLogs(new URLSearchParams({ page_size: "5", result: "SUCCESS" }), controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setState(result.ok
          ? { kind: "ready", records: result.data.results }
          : { kind: "error", status: result.status });
      }).catch(() => {
        if (!controller.signal.aborted) setState({ kind: "error", status: 503 });
      });
    return () => controller.abort();
  }, [version]);

  return <section aria-labelledby="admin-recent-activity-heading" className="@container min-w-0 max-w-full rounded-2xl border border-[#bdcddd] bg-card p-5 dark:border-sky-900/60 sm:p-6">
    <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <h2 id="admin-recent-activity-heading" className="text-xl font-semibold tracking-tight text-foreground">Recent Activity</h2>
      <Link href="/workspace/audit-logs" className="inline-flex min-h-11 max-w-full items-center rounded-lg px-2 text-sm font-semibold text-sky-800 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-sky-500 dark:text-sky-300">View audit logs</Link>
    </header>
    <p className="mt-1 text-sm leading-6 text-muted-foreground">Latest successful recorded changes. Includes authorized Teacher activity; historical IDs do not identify names.</p>
    {state.kind === "loading" ? <p role="status" className="mt-4 text-sm text-muted-foreground">Loading recent activity.</p>
      : state.kind === "error" ? <div role="alert" className="mt-4 text-sm text-muted-foreground">
        <p>{state.status === 401 ? "Your session has expired. Sign in again."
          : state.status === 403 ? "Recent activity is available only to active administrators."
          : "Recent activity could not be loaded. No records are shown."}</p>
        {state.status !== 401 && state.status !== 403 ? <Button type="button" variant="outline" className="mt-3 min-h-11" onClick={() => {
          setState({ kind: "loading" }); setVersion((value) => value + 1);
        }}>Retry recent activity</Button> : null}
      </div>
      : state.records.length === 0 ? <p className="mt-4 text-sm text-muted-foreground">No successful recorded activity yet.</p>
      : <ul aria-label="Recent recorded changes" className="mt-3 divide-y divide-border">
        {state.records.map((record) => <li key={record.event_id} className="grid min-w-0 items-start gap-x-4 gap-y-1 py-2.5 @min-[28rem]:grid-cols-[minmax(0,1fr)_auto]">
          <div className="min-w-0 text-sm leading-6 [overflow-wrap:anywhere]">
            <p className="font-medium text-foreground">{descriptions[record.action] ?? "Recorded operational change"}</p>
            <p className="text-muted-foreground">Record #{record.target_id} · {record.actor_role === "ADMIN" ? "Admin" : record.actor_role === "TEACHER" ? "Teacher" : "User"} #{record.actor_id}</p>
          </div>
          <time dateTime={record.recorded_at} className="min-w-0 text-xs leading-6 text-muted-foreground [overflow-wrap:anywhere]">{date.format(new Date(record.recorded_at))}</time>
        </li>)}
      </ul>}
  </section>;
}

export function AdminRecentActivity() {
  const auth = useAuth();
  if (auth.status !== "authenticated" || auth.isLoggingOut || auth.user?.role !== "ADMIN") return null;
  return <ActivityPreview key={auth.user.id} />;
}
