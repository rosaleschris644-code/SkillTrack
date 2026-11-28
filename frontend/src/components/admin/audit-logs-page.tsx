"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/use-auth";
import { Button } from "@/components/ui/button";
import { FilterDisclosure } from "@/components/ui/filter-disclosure";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { OperationalPage } from "@/components/workspace/operational-page";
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
  return <OperationalPage title="Audit Logs" description={<>
      <p>Recorded consequential changes, newest first. Actor and target IDs are historical references; no private account details are included.</p>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">Records cover supported operations since auditing was introduced. This is application-level history, not a tamper-proof ledger or a guarantee of legal compliance.</p></>}>
    <div className="op-surface filter-scope @container">
      <div className="border-b border-border p-3 sm:p-4">
      <FilterDisclosure label="Audit filters" activeCount={Array.from(new URLSearchParams(query)).length}>
      <form aria-label="Audit filters" className="op-toolbar p-0 @min-[38rem]:grid-cols-3 @min-[64rem]:grid-cols-[minmax(10rem,1.4fr)_repeat(2,minmax(7rem,1fr))_repeat(2,minmax(5.5rem,0.65fr))_auto]" onSubmit={(event) => {
        event.preventDefault();
        const params = new URLSearchParams();
        for (const [name, value] of Object.entries(fields)) if (value.trim()) params.set(name, value.trim());
        setQuery(params.toString()); setCursors([""]); setPage(0); setVersion((n) => n + 1);
      }}>
        {([["action", "Action", AUDIT_ACTIONS], ["result", "Result", AUDIT_RESULTS], ["target_type", "Target type", AUDIT_TARGETS]] as const).map(([name, title, options]) =>
          <div key={name} className="min-w-0 space-y-1 text-sm font-medium"><label htmlFor={`audit-${name}`} className="block">{title}</label><Select id={`audit-${name}`} value={fields[name]} onChange={(event) => setFields((current) => ({ ...current, [name]: event.target.value }))}
            className="h-10 pointer-coarse:h-11">
            <option value="">All</option>{options.map((value) => <option key={value} value={value}>{label(value)}</option>)}
          </Select></div>)}
        {([["actor_id", "Actor ID"], ["target_id", "Target ID"]] as const).map(([name, title]) => <label key={name} className="text-sm font-medium">{title}
          <Input className="mt-1 h-10 pointer-coarse:h-11" inputMode="numeric" maxLength={16} value={fields[name]} onChange={(event) => setFields((current) => ({ ...current, [name]: event.target.value }))} />
        </label>)}
        <div className="op-actions col-span-2 @min-[38rem]:col-span-1 @min-[64rem]:flex-nowrap"><Button type="submit">Apply filters</Button><Button type="button" variant="outline" onClick={reset}>Reset filters</Button></div>
      </form>
      </FilterDisclosure>
      </div>
      {state.kind === "loading" ? <p role="status" className="op-feedback">Loading audit history.</p> : state.kind === "error" ? <div role="alert" className="op-feedback">
        <p>{errorMessage(state.status)}</p>{state.status === 401 ? <a href="/login" className="mt-2 inline-block underline focus-visible:outline-2">Sign in</a>
          : <Button variant="outline" className="mt-3 min-h-11" onClick={() => setVersion((n) => n + 1)}>Try again</Button>}
      </div> : <>
        {state.data.results.length === 0 ? <p role="status" className="op-feedback">{query ? "No audit records match these filters." : "No audit records on this page."}</p> :
          <div role="region" aria-label="Audit history table" tabIndex={0} className="max-w-full overflow-x-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
            <table className="w-full min-w-[48rem] text-left text-sm"><caption className="sr-only">Consequential changes, ordered by recorded time and record ID descending</caption>
              <thead className="op-table-head border-b border-border"><tr>{["Recorded at", "Action", "Actor", "Target", "Result"].map((heading) => <th key={heading} scope="col" className="px-4 py-3 font-semibold">{heading}</th>)}</tr></thead>
              <tbody className="divide-y divide-border">{state.data.results.map((row) => <tr key={row.id} className="op-row align-top">
                <td className="px-4 py-3 tabular-nums"><time dateTime={row.recorded_at}>{date.format(new Date(row.recorded_at))}</time><p className="mt-1 text-xs text-muted-foreground">Record {row.id}</p></td>
                <th scope="row" className="max-w-64 break-words px-4 py-3 font-medium">{label(row.action)}{row.context.channel ? <p className="mt-1 text-xs font-normal text-muted-foreground">{label(row.context.channel)}</p> : null}</th>
                <td className="px-4 py-3 tabular-nums">{label(row.actor_role)} · ID {row.actor_id}</td>
                <td className="px-4 py-3 tabular-nums">{label(row.target_type)} · ID {row.target_id}</td>
                <td className="px-4 py-3"><span className={`inline-flex rounded-md px-2 py-1 text-xs font-semibold ${row.result === "SUCCESS" ? "bg-success-surface text-success" : "bg-danger-surface text-destructive"}`}>{label(row.result)}</span></td>
              </tr>)}</tbody>
            </table>
          </div>}
        <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground tabular-nums">{state.data.results.length} {state.data.results.length === 1 ? "record" : "records"} on this page. Historical actor and target references may outlive their source records.</p>
      </>}
      <div className="op-pager">
      <nav aria-label="Audit history pages" className="op-actions">
        <Button variant="outline" className="min-h-11" disabled={page === 0 || state.kind !== "ready"} onClick={() => setPage(page - 1)}>Previous</Button>
        <span className="text-sm">Page {page + 1}</span>
        <Button variant="outline" className="min-h-11" disabled={state.kind !== "ready" || state.data.next_cursor === null} onClick={() => {
          if (state.kind !== "ready" || !state.data.next_cursor) return;
          setCursors((current) => [...current.slice(0, page + 1), state.data.next_cursor!]); setPage(page + 1);
        }}>Next</Button>
      </nav>
        <Button variant="outline" className="min-h-11" disabled={state.kind === "loading"} onClick={() => { setCursors([""]); setPage(0); setVersion((n) => n + 1); }}>Refresh history</Button>
      </div>
    </div>
  </OperationalPage>;
}

export function AuditLogsPage() {
  const auth = useAuth();
  if (auth.status !== "authenticated" || auth.isLoggingOut || auth.user?.role !== "ADMIN") return <section role="alert"><h1 className="text-2xl font-semibold">Audit Logs is unavailable.</h1><p>This page is available only to active administrators.</p></section>;
  return <AuditHistory key={auth.user.id} />;
}
