"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth/use-auth";
import { Button } from "@/components/ui/button";
import { OperationalPage } from "@/components/workspace/operational-page";
import { Skeleton } from "@/components/ui/skeleton";
import { loadSystemHealth } from "@/lib/system-health/client";
import type { ProviderDiagnostic, SystemHealth } from "@/lib/system-health/types";

const labels = { GEMINI: "Gemini", GROQ: "Groq", CLOUDFLARE: "Cloudflare" };
const flowLabels = { topic: "Topic MCQ", document: "Document MCQ", "typed-document": "Typed Document",
  recommendation: "Teacher Recommendations", "essay-suggestion": "Essay Suggestions" };
const date = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

function providerText(row: ProviderDiagnostic, legacy: boolean): [string, string] {
  if (legacy && row.provider !== "GEMINI") return [row.status === "NOT_CONFIGURED" ? "Not configured" : "Unknown",
    "Backup providers are not used by the current question-generation path."];
  switch (row.status) {
    case "NOT_CONFIGURED": return ["Not configured", "Required provider configuration is incomplete."];
    case "CONFIGURED_UNKNOWN": return ["Configured · not checked", "Configuration exists; current reachability is unverified."];
    case "RECENT_SUCCESS": return ["Recent success", "A validated question-generation request succeeded. This does not guarantee current availability."];
    case "RECENT_FAILURE": return ["Recent failure", "A question-generation request failed on this worker. Other providers may still work."];
    case "TEMPORARILY_PAUSED": return ["Temporarily paused", `Local cooldown: ${row.cooldown_remaining_seconds} seconds remaining at snapshot time.`];
    default: return ["Unknown", "No fresh, trustworthy provider observation is available."];
  }
}

function failure(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "System Health is available only to administrators.";
  if (status === 404) return "The diagnostic endpoint is not deployed yet.";
  if (status === 502) return "The diagnostic response could not be validated.";
  return "The service could not be reached. Try again.";
}

function HealthPanel() {
  const [data, setData] = useState<SystemHealth | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const pending = useRef(true);
  useEffect(() => {
    const controller = new AbortController();
    void loadSystemHealth(controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (result.ok) setData(result.data);
      else { setData(null); setError(failure(result.status)); }
    }).catch(() => {
      if (!controller.signal.aborted) { setData(null); setError(failure(0)); }
    }).finally(() => {
      if (!controller.signal.aborted) { pending.current = false; setLoading(false); }
    });
    return () => controller.abort();
  }, [version]);

  const rows: { name: string; status: string; detail: string; age?: number | null }[] = data ? [
    { name: "Application/API", status: "Responding", detail: "This authenticated diagnostic request was handled. Other endpoints have not been checked." },
    { name: "Database", status: data.database === "AVAILABLE" ? "Available" : "Unavailable",
      detail: data.database === "AVAILABLE" ? "A read-only connectivity check succeeded." : "The connectivity check failed; no connection details are disclosed." },
    ...data.question_generation.providers.map((row) => {
      const rollout = data.question_generation.eligible_flows;
      if (rollout && data.question_generation.mode === "MULTI_PROVIDER") {
        const flows = Object.entries(rollout).filter(([, names]) => names.includes(row.provider))
          .map(([flow]) => flowLabels[flow as keyof typeof flowLabels]);
        if (!flows.length) return { name: labels[row.provider], status: "Not eligible",
          detail: "This provider is excluded from the multi-provider rollout." };
        const [status, detail] = providerText(row, false);
        return { name: labels[row.provider], status, detail: `${detail} Eligible flows: ${flows.join(", ")}.`,
          age: row.observation_age_seconds };
      }
      const [status, detail] = providerText(row, data.question_generation.mode === "GEMINI_ONLY");
      return { name: labels[row.provider], status, detail, age: row.observation_age_seconds };
    }),
  ] : [];
  return <OperationalPage title="System Health" headingId="system-health-heading"
    description="A diagnostic snapshot, not an uptime guarantee. AI observations are passive and reflect eligible provider activity."
    actions={<Button type="button" disabled={loading} onClick={() => {
        if (pending.current) return;
        pending.current = true;
        setData(null); setError(null); setLoading(true); setVersion((current) => current + 1);
      }}>Refresh</Button>}>
    {loading ? <div role="status" className="op-surface divide-y divide-border"><span className="sr-only">Loading health information.</span>
      {[0, 1, 2, 3, 4].map((key) => <Skeleton key={key} className="m-3 h-12 rounded-md" />)}</div> : null}
    {error ? <div role="alert" className="op-surface op-feedback leading-6">
      <h2 className="font-semibold">Health information unavailable.</h2><p>{error}</p>
      <p className="mt-2 text-muted-foreground">No previous snapshot is presented as freshly verified.</p></div> : null}
    {data ? <div className="op-featured">
      <p className="border-b border-border px-4 py-3 text-sm text-muted-foreground tabular-nums">Last checked: <time dateTime={data.checked_at}>{date.format(new Date(data.checked_at))}</time>. Values describe that snapshot; refresh for a new observation.</p>
      <dl className="divide-y divide-border">
        {rows.map((row) => <div key={row.name} className="op-row grid min-w-0 gap-2 px-4 py-3 sm:grid-cols-[minmax(9rem,1fr)_minmax(0,3fr)]">
          <dt className="font-semibold">{row.name}</dt><dd className="min-w-0 break-words">
            <p className={`inline-flex rounded-md px-2 py-1 text-xs font-semibold ${["Responding", "Available", "Recent success"].includes(row.status) ? "bg-success-surface text-success" : ["Unavailable", "Recent failure", "Temporarily paused"].includes(row.status) ? "bg-warning-surface text-warning" : "bg-neutral-surface text-foreground"}`}>{row.status}</p>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">{row.detail}</p>
            {row.age !== null && row.age !== undefined ? <p className="mt-1 text-xs text-muted-foreground">Observed {row.age} seconds before this snapshot.</p> : null}
          </dd></div>)}
      </dl>
      <p className="border-t border-border px-4 py-3 text-xs leading-5 text-muted-foreground">Provider observations are local to this application worker and may reset after restart. Recent observations are at most five minutes old at snapshot time. Different workers may report different observations. No live AI probes are performed. Configured backups do not guarantee availability.</p>
    </div> : null}
  </OperationalPage>;
}

export function SystemHealthPage() {
  const { user } = useAuth();
  if (user?.role !== "ADMIN") return <section role="alert"><h1 className="text-2xl font-semibold">System Health is unavailable.</h1>
    <p className="mt-2 text-sm text-muted-foreground">This page is available only to administrators.</p></section>;
  return <HealthPanel key={user.id} />;
}
