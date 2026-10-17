import { describe, expect, it } from "vitest";
import {
  INTEGRITY_ERRORS, parseIntegrityApiError, parseIntegritySignalInput, parseIntegritySignalReceipt,
  parseIntegrityStudentPolicy, parseIntegrityTeacherPolicy, parseIntegrityTeacherSummary,
} from "./integrity";

const eventId = "4fa31f33-7748-4afc-b84c-19c619223565";
const input = { attempt_id: 18, event_id: eventId, event_type: "PAGE_HIDDEN" };
const policy = { tracking_enabled: true, attempt_id: 18, event_type: "PAGE_HIDDEN", max_events: 200,
  recorded_count: 0, limit_reached: false, recording_allowed: true, unavailable_reason: null };
const receipt = { created: true, event_id: eventId, event_type: "PAGE_HIDDEN", recorded_at: "2026-10-17T03:20:10.123456Z",
  recorded_count: 1, max_events: 200, limit_reached: false };
const summary = { tracking_enabled: true, recorded_count: 1, max_events: 200, limit_reached: false,
  events: [{ recorded_at: receipt.recorded_at }] };

describe("integrity exact backend contracts", () => {
  it("accepts every successful response without changing fields or precision", () => {
    expect(parseIntegrityTeacherPolicy({ tracking_enabled: true })).toEqual({ tracking_enabled: true });
    expect(parseIntegritySignalInput(input)).toEqual(input);
    expect(parseIntegrityStudentPolicy(policy)).toEqual(policy);
    expect(parseIntegritySignalReceipt(receipt, eventId)).toEqual(receipt);
    expect(parseIntegrityTeacherSummary(summary)).toEqual(summary);
  });

  for (const [name, parse, value] of [
    ["teacher policy", parseIntegrityTeacherPolicy, { tracking_enabled: false }],
    ["event input", parseIntegritySignalInput, input],
    ["student policy", parseIntegrityStudentPolicy, policy],
    ["receipt", parseIntegritySignalReceipt, receipt],
    ["summary", parseIntegrityTeacherSummary, summary],
  ] as const) {
    it.each([null, true, [], "{}", 3])(`${name} rejects nonobjects %j`, (bad) => expect(parse(bad)).toBeNull());
    it(`${name} rejects missing, extra and inherited fields`, () => {
      for (const key of Object.keys(value)) {
        const missing = { ...value } as Record<string, unknown>;
        delete missing[key];
        expect(parse(missing)).toBeNull();
      }
      expect(parse({ ...value, private_data: "not allowed" })).toBeNull();
      expect(parse(Object.assign(Object.create(value), {}))).toBeNull();
    });
  }

  it.each([0, -1, true, "18", 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, null, {}])(
    "rejects unsafe Attempt ID %j", (attempt_id) => {
      expect(parseIntegritySignalInput({ ...input, attempt_id })).toBeNull();
      if (attempt_id !== null) expect(parseIntegrityStudentPolicy({ ...policy, attempt_id })).toBeNull();
    });
  it.each(["bad", eventId.replaceAll("-", ""), `{${eventId}}`, `${eventId} `, null, [], 13])(
    "rejects malformed UUID %j", (event_id) => {
      expect(parseIntegritySignalInput({ ...input, event_id })).toBeNull();
      expect(parseIntegritySignalReceipt({ ...receipt, event_id })).toBeNull();
    });
  it("accepts uppercase and non-v4 canonical UUIDs, but rejects wrong receipt identity", () => {
    expect(parseIntegritySignalInput({ ...input, event_id: eventId.toUpperCase() })).not.toBeNull();
    expect(parseIntegritySignalInput({ ...input, event_id: "00000000-0000-0000-0000-000000000000" })).not.toBeNull();
    expect(parseIntegritySignalReceipt(receipt, eventId.toUpperCase())).toEqual(receipt);
    expect(parseIntegritySignalReceipt(receipt, "00000000-0000-0000-0000-000000000000")).toBeNull();
  });
  it.each(["BLUR", "PAGE_VISIBLE", true, null, {}, []])("rejects unapproved event %j", (event_type) => {
    expect(parseIntegritySignalInput({ ...input, event_type })).toBeNull();
    expect(parseIntegritySignalReceipt({ ...receipt, event_type })).toBeNull();
  });
  it.each([1, "false", null, []])("requires Boolean policy %j", (tracking_enabled) => {
    expect(parseIntegrityTeacherPolicy({ tracking_enabled })).toBeNull();
    expect(parseIntegrityStudentPolicy({ ...policy, tracking_enabled })).toBeNull();
  });
  it("accepts disabled, missing-Attempt, timed-prestart and terminal policies", () => {
    expect(parseIntegrityStudentPolicy({ ...policy, tracking_enabled: false, event_type: null, max_events: null,
      recording_allowed: false, unavailable_reason: "integrity.tracking_disabled" })).not.toBeNull();
    for (const unavailable_reason of ["integrity.attempt_unavailable", "assignment.not_started", "submission.already_submitted",
      "integrity.attempt_terminal", "assessment.not_published", "assignment.expired"]) {
      expect(parseIntegrityStudentPolicy({ ...policy, recording_allowed: false, unavailable_reason,
        attempt_id: unavailable_reason === "integrity.attempt_unavailable" ? null : 18 })).not.toBeNull();
    }
  });
  it.each([
    { recorded_count: -1 }, { recorded_count: 201 }, { recorded_count: 1.5 }, { recorded_count: "1" },
    { limit_reached: true }, { max_events: 201 }, { recording_allowed: false }, { attempt_id: null },
    { unavailable_reason: "private" }, { unavailable_reason: "integrity.policy_locked", recording_allowed: false },
    { unavailable_reason: "integrity.limit_reached", recording_allowed: false },
    { unavailable_reason: "integrity.attempt_unavailable", recording_allowed: false },
    { unavailable_reason: "integrity.tracking_disabled", recording_allowed: false },
  ])("rejects inconsistent policy %j", (change) => expect(parseIntegrityStudentPolicy({ ...policy, ...change })).toBeNull());
  it("represents the cap and duplicate-at-cap without pretending recording is available", () => {
    expect(parseIntegrityStudentPolicy({ ...policy, recorded_count: 200, limit_reached: true, recording_allowed: false,
      unavailable_reason: "integrity.limit_reached" })).not.toBeNull();
    expect(parseIntegritySignalReceipt({ ...receipt, created: false, recorded_count: 200, limit_reached: true })).not.toBeNull();
    expect(parseIntegrityTeacherSummary({ ...summary, recorded_count: 200, limit_reached: true,
      events: Array.from({ length: 200 }, () => ({ recorded_at: receipt.recorded_at })) })).not.toBeNull();
  });
  it.each(["2026-02-30T00:00:00Z", "2026-13-01T00:00:00Z", "2026-10-17", "2026-10-17T00:00:00",
    "2026-10-17T24:00:00Z", "2026-10-17T00:00:00+24:00", "private", null])("rejects invalid timestamp %j", (recorded_at) => {
    expect(parseIntegritySignalReceipt({ ...receipt, recorded_at })).toBeNull();
    expect(parseIntegrityTeacherSummary({ ...summary, events: [{ recorded_at }] })).toBeNull();
  });
  it.each(["2024-02-29T00:00:00Z", "2026-10-17T11:20:10.123456+08:00"])("preserves valid timestamp %s", (recorded_at) => {
    expect(parseIntegritySignalReceipt({ ...receipt, recorded_at })?.recorded_at).toBe(recorded_at);
  });
  it.each([{ recorded_count: 0 }, { created: "true" }, { max_events: null }, { limit_reached: true }])(
    "rejects inconsistent receipt %j", (change) => expect(parseIntegritySignalReceipt({ ...receipt, ...change })).toBeNull());
  it("accepts empty/disabled summaries and rejects mismatched, oversized or enriched event lists", () => {
    expect(parseIntegrityTeacherSummary({ ...summary, recorded_count: 0, events: [] })).not.toBeNull();
    expect(parseIntegrityTeacherSummary({ ...summary, tracking_enabled: false, max_events: null, recorded_count: 0, events: [] })).not.toBeNull();
    for (const change of [{ events: [] }, { recorded_count: 201, events: Array(201).fill(summary.events[0]) },
      { events: [{ ...summary.events[0], event_id: eventId }] }, { tracking_enabled: false }, { max_events: 100 }]) {
      expect(parseIntegrityTeacherSummary({ ...summary, ...change })).toBeNull();
    }
  });
  it.each(Object.entries(INTEGRITY_ERRORS))("accepts only the exact status/detail for %s", (code, [status, detail]) => {
    expect(parseIntegrityApiError({ code, detail }, status)).toEqual({ code, detail });
    expect(parseIntegrityApiError({ code, detail: "private SQL" }, status)).toBeNull();
    expect(parseIntegrityApiError({ code, detail }, status + 1)).toBeNull();
    expect(parseIntegrityApiError({ code, detail, extra: true }, status)).toBeNull();
  });
  it("rejects inherited and prototype-shaped error fields", () => {
    expect(parseIntegrityApiError(Object.assign(Object.create({ code: "integrity.attempt_mismatch" }),
      { detail: "The assessment attempt has changed.", extra: true }), 409)).toBeNull();
    expect(parseIntegrityApiError(JSON.parse('{"__proto__":{"code":"integrity.attempt_mismatch"},"detail":"The assessment attempt has changed.","extra":true}'), 409)).toBeNull();
  });
});
