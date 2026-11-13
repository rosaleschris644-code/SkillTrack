import { parseAuditPage, validAuditQuery, type AuditPage } from "./types";
export type AuditResult = { ok: true; data: AuditPage } | { ok: false; status: number };
export async function loadAuditLogs(params: URLSearchParams, signal?: AbortSignal): Promise<AuditResult> {
  if (!validAuditQuery(params)) return { ok: false, status: 400 };
  try {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    const response = await fetch(`/api/audit-logs?${params}`, { method: "GET", credentials: "same-origin", cache: "no-store", signal });
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    if (!response.ok) return { ok: false, status: response.status };
    let value: unknown;
    try { value = await response.json(); }
    catch { if (signal?.aborted) throw new DOMException("Aborted", "AbortError"); return { ok: false, status: 502 }; }
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    const data = parseAuditPage(value, params);
    return data ? { ok: true, data } : { ok: false, status: 502 };
  } catch {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    return { ok: false, status: 503 };
  }
}
