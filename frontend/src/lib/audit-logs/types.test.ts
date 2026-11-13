import { describe, expect, it } from "vitest";
import { ACTION_TARGETS, parseAuditPage, parseAuditRecord, validAuditQuery } from "./types";
export const row = { id: 2, event_id: "11111111-1111-4111-8111-111111111111", actor_id: 1, actor_role: "ADMIN",
  action: "USER_ACTIVATED", target_type: "USER", target_id: 3, recorded_at: "2026-11-02T02:00:00.123456+08:00", result: "SUCCESS", context: { channel: "ADMIN_UI" } };
describe("Audit contracts", () => {
  it.each(Object.entries(ACTION_TARGETS))("accepts only the controlled target for %s", (action, targets) => {
    for (const target_type of targets) expect(parseAuditRecord({ ...row, action, target_type })).not.toBeNull();
    expect(parseAuditRecord({ ...row, action, target_type: "PRIVATE" })).toBeNull();
  });
  it.each([0, -1, 1.2, Number.MAX_SAFE_INTEGER + 1, "1", null])("rejects unsafe identifiers %s", (id) => {
    for (const key of ["id", "actor_id", "target_id"]) expect(parseAuditRecord({ ...row, [key]: id })).toBeNull();
  });
  it.each(["2026-02-30T00:00:00Z", "2026-11-02T00:00:00", "2026-11-02T00:00:00+24:00", "2026-11-02T00:00:60Z"])("rejects malformed time %s", (recorded_at) => {
    expect(parseAuditRecord({ ...row, recorded_at })).toBeNull();
  });
  it("rejects extra, inherited and sensitive fields, invalid UUIDs and context", () => {
    expect(parseAuditRecord({ ...row, password: "PRIVATE" })).toBeNull();
    const inherited = Object.assign(Object.create({ action: row.action }), row); delete inherited.action;
    expect(parseAuditRecord(inherited)).toBeNull();
    expect(parseAuditRecord({ ...row, event_id: "not-a-uuid" })).toBeNull();
    expect(parseAuditRecord({ ...row, actor_role: "ROOT" })).toBeNull();
    for (const context of [{ password: "PRIVATE" }, { channel: "browser" }, { reason_code: "ACCESS_DENIED" }]) {
      expect(parseAuditRecord({ ...row, context })).toBeNull();
    }
    expect(parseAuditRecord({ ...row, result: "FAILURE", context: { reason_code: "ACCESS_DENIED" } })).not.toBeNull();
  });
  it.each(["page_size=0", "page_size=51", "actor_id=-1", "actor_id=9007199254740992", "action=UNKNOWN", "result=OK", "target_type=PRIVATE", "actor_id=1&actor_id=2", "cursor=", "cursor=bad%20cursor", "extra=x"])("rejects malformed query %s", (query) => {
    expect(validAuditQuery(new URLSearchParams(query))).toBe(false);
  });
  it("bounds pages, rejects duplicates, correlates filters and keeps signed cursors opaque", () => {
    expect(parseAuditPage({ results: [row], next_cursor: "opaque:signed" }, new URLSearchParams("page_size=1"))).not.toBeNull();
    expect(parseAuditPage({ results: [row], next_cursor: "opaque:signed" })).toBeNull();
    expect(parseAuditPage({ results: [row], next_cursor: "opaque:signed" }, new URLSearchParams("page_size=1&cursor=opaque:signed"))).toBeNull();
    expect(parseAuditPage({ results: [], next_cursor: null })).toEqual({ results: [], next_cursor: null });
    expect(parseAuditPage({ results: [row, row], next_cursor: null })).toBeNull();
    expect(parseAuditPage({ results: [row], next_cursor: null }, new URLSearchParams("actor_id=2"))).toBeNull();
    expect(parseAuditPage({ results: [row], next_cursor: null }, new URLSearchParams("actor_id=01"))).not.toBeNull();
    expect(parseAuditPage({ results: Array.from({ length: 26 }, () => row), next_cursor: null })).toBeNull();
    expect(parseAuditPage({ results: [], next_cursor: "x" })).toBeNull();
    expect(parseAuditPage({ results: [], next_cursor: "x".repeat(2049) })).toBeNull();
  });
});
