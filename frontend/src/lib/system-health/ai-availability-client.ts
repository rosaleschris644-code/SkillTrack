import { parseAiAvailability, type AiAvailability } from "./ai-availability";

export async function loadAiAvailability(signal: AbortSignal): Promise<AiAvailability | null> {
  const bounded = AbortSignal.any([signal, AbortSignal.timeout(10_000)]);
  try {
    const response = await fetch("/api/system/ai-availability", {
      method: "GET", credentials: "same-origin", cache: "no-store", signal: bounded,
    });
    if (bounded.aborted || response.status !== 200) return null;
    const body: unknown = await response.json();
    return bounded.aborted ? null : parseAiAvailability(body);
  } catch {
    return null;
  }
}
