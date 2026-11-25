export const PROVIDERS = ["GEMINI", "GROQ", "CLOUDFLARE"] as const;
export type ProviderName = typeof PROVIDERS[number];
const FLOWS = ["topic", "document", "typed-document", "recommendation", "essay-suggestion"] as const;
export type GenerationFlow = typeof FLOWS[number];
export type ProviderStatus = "NOT_CONFIGURED" | "CONFIGURED_UNKNOWN" | "RECENT_SUCCESS"
  | "RECENT_FAILURE" | "TEMPORARILY_PAUSED" | "UNKNOWN";
export interface ProviderDiagnostic {
  provider: ProviderName;
  status: ProviderStatus;
  observation_age_seconds: number | null;
  cooldown_remaining_seconds: number;
}
export interface SystemHealth {
  checked_at: string;
  application: "RESPONDING";
  database: "AVAILABLE" | "UNAVAILABLE";
  question_generation: {
    mode: "MULTI_PROVIDER" | "GEMINI_ONLY";
    scope: "WORKER_LOCAL";
    providers: ProviderDiagnostic[];
    eligible_flows?: Partial<Record<GenerationFlow, ProviderName[]>>;
  };
}

function exact(value: unknown, keys: string[]): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    && Object.keys(value).length === keys.length
    && keys.every((key) => Object.prototype.hasOwnProperty.call(value, key));
}

function timestamp(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 40) return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,6})?(?:Z|[+-](\d{2}):(\d{2}))$/.exec(value);
  if (!match) return false;
  const [, y, m, d, h, min, sec, oh, om] = match;
  const year = Number(y), month = Number(m), day = Number(d);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return year >= 1 && month >= 1 && month <= 12 && day >= 1 && day <= days[month - 1]
    && Number(h) <= 23 && Number(min) <= 59 && Number(sec) <= 59
    && (oh === undefined || Number(oh) <= 23 && Number(om) <= 59)
    && Number.isFinite(Date.parse(value));
}

export function parseSystemHealth(value: unknown): SystemHealth | null {
  if (!exact(value, ["checked_at", "application", "database", "question_generation"])
    || !timestamp(value.checked_at) || value.application !== "RESPONDING"
    || (value.database !== "AVAILABLE" && value.database !== "UNAVAILABLE")) return null;
  const generation = value.question_generation;
  if (!(exact(generation, ["mode", "scope", "providers"])
    || exact(generation, ["mode", "scope", "providers", "eligible_flows"]))
    || (generation.mode !== "MULTI_PROVIDER" && generation.mode !== "GEMINI_ONLY")
    || generation.scope !== "WORKER_LOCAL" || !Array.isArray(generation.providers)
    || generation.providers.length !== 3) return null;
  let eligibleFlows: SystemHealth["question_generation"]["eligible_flows"];
  if ("eligible_flows" in generation) {
    const rollout = generation.eligible_flows;
    if (!rollout || typeof rollout !== "object" || Array.isArray(rollout)) return null;
    const entries = Object.entries(rollout);
    if ((entries.length > 0) !== (generation.mode === "MULTI_PROVIDER")) return null;
    eligibleFlows = {};
    for (const [flow, names] of entries) {
      if (!FLOWS.includes(flow as GenerationFlow) || !Array.isArray(names) || names.length < 2
        || names[0] !== "GEMINI") return null;
      const ordered = PROVIDERS.filter((name) => names.includes(name));
      if (ordered.length !== names.length || !ordered.every((name, index) => name === names[index])) return null;
      eligibleFlows[flow as GenerationFlow] = ordered;
    }
  }
  const providers: ProviderDiagnostic[] = [];
  for (const [index, row] of generation.providers.entries()) {
    if (!exact(row, ["provider", "status", "observation_age_seconds", "cooldown_remaining_seconds"])
      || row.provider !== PROVIDERS[index]
      || typeof row.status !== "string" || !["NOT_CONFIGURED", "CONFIGURED_UNKNOWN", "RECENT_SUCCESS",
        "RECENT_FAILURE", "TEMPORARILY_PAUSED", "UNKNOWN"].includes(row.status)) return null;
    const age = row.observation_age_seconds, remaining = row.cooldown_remaining_seconds;
    if (typeof remaining !== "number" || !Number.isSafeInteger(remaining) || remaining < 0 || remaining > 3600
      || (age !== null && (typeof age !== "number" || !Number.isSafeInteger(age) || age < 0 || age > 300))) return null;
    if (row.status === "TEMPORARILY_PAUSED") {
      if (remaining === 0) return null;
    } else {
      if (remaining !== 0) return null;
      if ((row.status === "RECENT_SUCCESS" || row.status === "RECENT_FAILURE") !== (age !== null)) return null;
    }
    if (generation.mode === "GEMINI_ONLY" && (age !== null || remaining !== 0
      || (index === 0 ? !["NOT_CONFIGURED", "CONFIGURED_UNKNOWN", "UNKNOWN"].includes(row.status)
        : !["NOT_CONFIGURED", "UNKNOWN"].includes(row.status)))) return null;
    if (generation.mode === "MULTI_PROVIDER" && eligibleFlows
      && !Object.values(eligibleFlows).some((names) => names.includes(PROVIDERS[index]))
      && row.status !== "UNKNOWN") return null;
    providers.push({ provider: row.provider as ProviderName, status: row.status as ProviderStatus,
      observation_age_seconds: age as number | null, cooldown_remaining_seconds: remaining });
  }
  return { checked_at: value.checked_at, application: value.application, database: value.database,
    question_generation: { mode: generation.mode, scope: "WORKER_LOCAL", providers,
      ...(eligibleFlows && { eligible_flows: eligibleFlows }) } };
}
