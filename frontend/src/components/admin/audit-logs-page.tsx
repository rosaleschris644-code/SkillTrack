"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { loadAuditLogs } from "@/lib/audit-logs/client";
import { AUDIT_ACTIONS, AUDIT_RESULTS, AUDIT_TARGETS, type AuditPage } from "@/lib/audit-logs/types";

const label = (value: string) => value.toLowerCase().split("_").map((word) => word[0].toUpperCase() + word.slice(1)).join(" ");
const date = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "medium" });
const empty = { action: "", result: "", target_type: "", actor_id: "", target_id: "" };
type State = { kind: "loading" } | { kind: "error"; status: number } | { kind: "ready"; data: AuditPage };

function errorMessage(status: number) {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "Audit Logs is available only to active administrators.";
  if (status === 400) return "The filters or page link are invalid or expired. Reset filters to start again.";
  if (status === 502) return "The audit response could not be validated. No records are shown.";
  return "Audit history could not be loaded. Please try again.";
}

function AuditHistory() {
  const [fields, setFields] = useState(empty);
  const [query, setQuery] = useState("");
  const [cursors, setCursors] = useState<string[]>([""]);
  const [page, setPage] = useState(0);
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<State>({ kind: "loading" });
  const key = `${query}:${cursors[page]}:${version}`;
  const [committedKey, setCommittedKey] = useState(key);
  if (key !== committedKey) { setCommittedKey(key); setState({ kind: "loading" }); }
  const cursor = cursors[page];
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams(query);
    if (cursor) params.set("cursor", cursor);
    void loadAuditLogs(params, controller.signal).then((result) => {
      if (!controller.signal.aborted) setState(result.ok ? { kind: "ready", data: result.data } : { kind: "error", status: result.status });
    }).catch(() => { if (!controller.signal.aborted) setState({ kind: "error", status: 503 }); });
    return () => controller.abort();
  }, [query, cursor, version]);

  function reset() { setFields(empty); setQuery(""); setCursors([""]); setPage(0); setVersion((n) => n + 1); }
  return <section className="min-w-0 space-y-5">
    <header><h1 className="text-3xl font-semibold tracking-tight">Audit Logs</h1>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">Recorded consequential changes, newest first. Actor and target IDs are historical references; no private account details are included.</p>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">Records cover supported operations since auditing was introduced. This is application-level history, not a tamper-proof ledger or a guarantee of legal compliance.</p></header>
    <form aria-label="Audit filters" className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-2 xl:grid-cols-3" onSubmit={(event) => {
      event.preventDefault();
      const params = new URLSearchParams();
      for (const [name, value] of Object.entries(fields)) if (value.trim()) params.set(name, value.trim());
      setQuery(params.toString()); setCursors([""]); setPage(0); setVersion((n) => n + 1);
    }}>
      {([["action", "Action", AUDIT_ACTIONS], ["result", "Result", AUDIT_RESULTS], ["target_type", "Target type", AUDIT_TARGETS]] as const).map(([name, title, options]) =>
        <label key={name} className="min-w-0 text-sm font-medium">{title}<select value={fields[name]} onChange={(event) => setFields((current) => ({ ...current, [name]: event.target.value }))}
          className="mt-1 min-h-11 w-full min-w-0 rounded-lg border border-input bg-background px-3 focus-visible:outline-2 focus-visible:outline-sky-500">
          <option value="">All</option>{options.map((value) => <option key={value} value={value}>{label(value)}</option>)}
        </select></label>)}
      {([["actor_id", "Actor ID"], ["target_id", "Target ID"]] as const).map(([name, title]) => <label key={name} className="text-sm font-medium">{title}
        <Input className="mt-1 min-h-11" inputMode="numeric" maxLength={16} value={fields[name]} onChange={(event) => setFields((current) => ({ ...current, [name]: event.target.value }))} />
      </label>)}
      <div className="flex flex-wrap items-end gap-2"><Button type="submit" className="min-h-11">Apply filters</Button><Button type="button" variant="outline" className="min-h-11" onClick={reset}>Reset filters</Button></div>
    </form>
    {state.kind === "loading" ? <p role="status">Loading audit history.</p> : state.kind === "error" ? <div role="alert" className="rounded-xl border border-border bg-card p-4">
      <p>{errorMessage(state.status)}</p>{state.status === 401 ? <a href="/login" className="mt-2 inline-block underline focus-visible:outline-2">Sign in</a>
        : <Button variant="outline" className="mt-3 min-h-11" onClick={() => setVersion((n) => n + 1)}>Try again</Button>}
    </div> : <>
      {state.data.results.length === 0 ? <p role="status">{query ? "No audit records match these filters." : "No audit records on this page."}</p> :
        <div role="region" aria-label="Audit history table" tabIndex={0} className="max-w-full overflow-x-auto rounded-xl border border-border bg-card focus-visible:outline-2 focus-visible:outline-sky-500 dark:bg-card">
          <table className="w-full min-w-[48rem] text-left text-sm"><caption className="sr-only">Consequential changes, ordered by recorded time and record ID descending</caption>
            <thead className="border-b border-border bg-muted/50"><tr>{["Recorded at", "Action", "Actor", "Target", "Result"].map((heading) => <th key={heading} scope="col" className="px-4 py-3 font-semibold">{heading}</th>)}</tr></thead>
            <tbody className="divide-y divide-border">{state.data.results.map((row) => <tr key={row.id} className="align-top">
              <td className="px-4 py-3"><time dateTime={row.recorded_at}>{date.format(new Date(row.recorded_at))}</time><p className="mt-1 text-xs text-muted-foreground">Record {row.id}</p></td>
              <th scope="row" className="max-w-64 break-words px-4 py-3 font-medium">{label(row.action)}{row.context.channel ? <p className="mt-1 text-xs font-normal text-muted-foreground">{label(row.context.channel)}</p> : null}</th>
              <td className="px-4 py-3">{label(row.actor_role)} · ID {row.actor_id}</td>
              <td className="px-4 py-3">{label(row.target_type)} · ID {row.target_id}</td>
              <td className="px-4 py-3"><span className="inline-flex rounded-full border border-sky-200 px-2 py-1 text-xs font-semibold text-sky-900 dark:border-sky-800 dark:text-sky-200">{label(row.result)}</span></td>
            </tr>)}</tbody>
          </table>
        </div>}
      <p className="text-xs text-muted-foreground">{state.data.results.length} records on this page. Historical actor and target references may outlive their source records.</p>
    </>}
    <nav aria-label="Audit history pages" className="flex flex-wrap items-center gap-3">
      <Button variant="outline" className="min-h-11" disabled={page === 0 || state.kind !== "ready"} onClick={() => setPage(page - 1)}>Previous</Button>
      <span className="text-sm">Page {page + 1}</span>
      <Button variant="outline" className="min-h-11" disabled={state.kind !== "ready" || state.data.next_cursor === null} onClick={() => {
        if (state.kind !== "ready" || !state.data.next_cursor) return;
        setCursors((current) => [...current.slice(0, page + 1), state.data.next_cursor!]); setPage(page + 1);
      }}>Next</Button>
      <Button variant="outline" className="min-h-11" disabled={state.kind === "loading"} onClick={() => { setCursors([""]); setPage(0); setVersion((n) => n + 1); }}>Refresh history</Button>
    </nav>
  </section>;
}

export function AuditLogsPage() {
  const auth = useAuth();
  if (auth.status !== "authenticated" || auth.isLoggingOut || auth.user?.role !== "ADMIN") return <section role="alert"><h1 className="text-2xl font-semibold">Audit Logs is unavailable.</h1><p>This page is available only to active administrators.</p></section>;
  return <AuditHistory key={auth.user.id} />;
}
