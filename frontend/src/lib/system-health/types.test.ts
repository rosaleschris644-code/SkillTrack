import { describe, expect, it } from "vitest";
import { parseSystemHealth } from "./types";
import { validHealth } from "./test-fixtures";

describe("System Health strict contract", () => {
  it("accepts restricted rollout eligibility and rejects observations for excluded providers", () => {
    const data = validHealth();
    data.question_generation.eligible_flows = { topic: ["GEMINI", "GROQ"] };
    expect(parseSystemHealth(data)).toBeNull();
    data.question_generation.providers[2].status = "UNKNOWN";
    expect(parseSystemHealth(data)).toEqual(data);
    data.question_generation.eligible_flows.topic = ["GROQ", "GEMINI"];
    expect(parseSystemHealth(data)).toBeNull();
  });
  it("preserves real snapshot values, including database unavailability", () => {
    expect(parseSystemHealth(validHealth())).toEqual(validHealth());
    expect(parseSystemHealth({ ...validHealth(), database: "UNAVAILABLE" })?.database).toBe("UNAVAILABLE");
  });
  it("rejects extra/missing/inherited keys at every object boundary", () => {
    const root = validHealth();
    const gen = root.question_generation;
    const row = gen.providers[0];
    for (const [value, wrap] of [
      [root, (item: unknown) => item],
      [gen, (item: unknown) => ({ ...root, question_generation: item })],
      [row, (item: unknown) => ({ ...root, question_generation: { ...gen, providers: [item, ...gen.providers.slice(1)] } })],
    ] as const) {
      expect(parseSystemHealth(wrap({ ...value, private: "secret" }))).toBeNull();
      for (const key of Object.keys(value)) {
        const partial = Object.fromEntries(Object.entries(value).filter(([name]) => name !== key));
        expect(parseSystemHealth(wrap(partial))).toBeNull();
        const inherited = Object.assign(Object.create({ [key]: value[key as keyof typeof value] }), partial, { extra: true });
        expect(parseSystemHealth(wrap(inherited))).toBeNull();
      }
    }
  });
  it.each([null, "", "yesterday", "2026-02-30T00:00:00Z", "2026-10-17T00:00:00", "2026-10-17T25:00:00Z", "2026-10-17T00:00:00+99:00"])("rejects invalid timestamp %s", (checked_at) => {
    expect(parseSystemHealth({ ...validHealth(), checked_at })).toBeNull();
  });
  it("rejects false health claims, wrong scopes/modes and provider ordering/duplicates", () => {
    const data = validHealth();
    for (const patch of [{ application: "HEALTHY" }, { database: "ONLINE" }, { database: null }])
      expect(parseSystemHealth({ ...data, ...patch })).toBeNull();
    for (const patch of [{ mode: "OTHER" }, { scope: "GLOBAL" }, { providers: [] }, { providers: null },
      { providers: [...data.question_generation.providers, data.question_generation.providers[0]] },
      { providers: [...data.question_generation.providers].reverse() }])
      expect(parseSystemHealth({ ...data, question_generation: { ...data.question_generation, ...patch } })).toBeNull();
  });
  it.each([
    { status: "ONLINE" }, { status: null }, { provider: "OPENAI" },
    { cooldown_remaining_seconds: -1 }, { cooldown_remaining_seconds: 3601 },
    { cooldown_remaining_seconds: 0 }, { cooldown_remaining_seconds: 0.5 },
    { cooldown_remaining_seconds: "2" }, { observation_age_seconds: -1 },
    { observation_age_seconds: 301 }, { observation_age_seconds: 1.5 }, { observation_age_seconds: true },
    { status: "CONFIGURED_UNKNOWN", observation_age_seconds: null },
  ])("rejects malformed provider states %j", (patch) => {
    const data = validHealth();
    data.question_generation.providers[0] = { ...data.question_generation.providers[0], ...patch } as never;
    expect(parseSystemHealth(data)).toBeNull();
  });
  it("accepts only coherent recent, unknown, paused and legacy states", () => {
    const data = validHealth();
    for (const status of ["NOT_CONFIGURED", "CONFIGURED_UNKNOWN", "UNKNOWN", "RECENT_SUCCESS", "RECENT_FAILURE"] as const) {
      const recent = status.startsWith("RECENT");
      data.question_generation.providers[0] = { provider: "GEMINI", status,
        observation_age_seconds: recent ? 300 : null, cooldown_remaining_seconds: 0 };
      expect(parseSystemHealth(data)).not.toBeNull();
      data.question_generation.providers[0].observation_age_seconds = recent ? null : 1;
      expect(parseSystemHealth(data)).toBeNull();
    }
    data.question_generation.mode = "GEMINI_ONLY";
    data.question_generation.providers = data.question_generation.providers.map((row) => ({
      ...row, status: row.provider === "GEMINI" ? "CONFIGURED_UNKNOWN" : "UNKNOWN",
      observation_age_seconds: null, cooldown_remaining_seconds: 0,
    }));
    expect(parseSystemHealth(data)).not.toBeNull();
    data.question_generation.providers[1].status = "CONFIGURED_UNKNOWN";
    expect(parseSystemHealth(data)).toBeNull();
  });
});
