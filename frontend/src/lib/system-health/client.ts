import { parseSystemHealth, type SystemHealth } from "@/lib/system-health/types";

export type HealthResult = { ok: true; data: SystemHealth } | { ok: false; status: number };

export async function loadSystemHealth(signal?: AbortSignal): Promise<HealthResult> {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  signal?.addEventListener("abort", cancel, { once: true });
  // Page-local timeout only; shared authentication and request defaults stay unchanged.
  const timer = setTimeout(cancel, 10_000);
  try {
    const response = await fetch("/api/system/health", {
      method: "GET", credentials: "same-origin", cache: "no-store", signal: controller.signal,
    });
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    if (!response.ok) return { ok: false, status: response.status };
    let value: unknown;
    try { value = await response.json(); }
    catch (error) {
      if (signal?.aborted) throw error;
      return { ok: false, status: 502 };
    }
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    const data = parseSystemHealth(value);
    return data ? { ok: true, data } : { ok: false, status: 502 };
  } catch {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    return { ok: false, status: 503 };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
}
