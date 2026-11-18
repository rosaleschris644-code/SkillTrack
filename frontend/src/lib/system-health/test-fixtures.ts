import type { SystemHealth } from "./types";

export function validHealth(): SystemHealth {
  return { checked_at: "2026-10-17T01:00:00.123456Z", application: "RESPONDING", database: "AVAILABLE",
    question_generation: { mode: "MULTI_PROVIDER", scope: "WORKER_LOCAL", providers: [
      { provider: "GEMINI", status: "TEMPORARILY_PAUSED", observation_age_seconds: 4, cooldown_remaining_seconds: 56 },
      { provider: "GROQ", status: "RECENT_SUCCESS", observation_age_seconds: 2, cooldown_remaining_seconds: 0 },
      { provider: "CLOUDFLARE", status: "CONFIGURED_UNKNOWN", observation_age_seconds: null, cooldown_remaining_seconds: 0 },
    ] } };
}
