import { describe, expect, it } from "vitest";
import { parseNotificationItem, parseNotificationPage, parseNotificationRead } from "./types";

export const item = () => ({ id: 1, kind: "STUDENT_ASSIGNED" as const, occurred_at: "2026-10-17T01:00:00.123456Z",
  title: "Assessment assigned", detail: "An assessment has been assigned to you.", href: "/workspace/assigned", read_at: null as string | null });

describe("Notification strict contracts", () => {
  it("accepts complete, read, and empty pages without inventing a count", () => {
    expect(parseNotificationItem(item())).toEqual(item());
    expect(parseNotificationPage({ results: [], next_cursor: null })).toEqual({ results: [], next_cursor: null });
    expect(parseNotificationPage({ results: [item()], next_cursor: "signed:cursor-1" })?.results).toHaveLength(1);
    expect(parseNotificationRead({ ...item(), read_at: item().occurred_at })?.id).toBe(1);
    expect(parseNotificationRead(item())).toBeNull();
  });
  it("rejects missing, extra, and inherited properties", () => {
    for (const key of Object.keys(item())) {
      const partial = Object.fromEntries(Object.entries(item()).filter(([name]) => name !== key));
      expect(parseNotificationItem(partial)).toBeNull();
      expect(parseNotificationItem(Object.assign(Object.create({ [key]: item()[key as keyof ReturnType<typeof item>] }), partial, { extra: true }))).toBeNull();
    }
    expect(parseNotificationItem({ ...item(), score: 100 })).toBeNull();
    expect(parseNotificationPage({ results: [], next_cursor: null, total: 0 })).toBeNull();
  });
  it.each([
    { id: 0 }, { id: -1 }, { id: 1.5 }, { id: Number.MAX_SAFE_INTEGER + 1 }, { id: "1" },
    { kind: "UNKNOWN" }, { title: "" }, { detail: "x".repeat(501) }, { title: "bad\ntext" },
    { occurred_at: "2026-02-30T00:00:00Z" }, { occurred_at: "2026-10-17T00:00:00" },
    { occurred_at: "2026-10-17T25:00:00Z" }, { read_at: "invalid" },
    { href: "https://evil.example" }, { href: "//evil.example" }, { href: "/workspace/reports/1" },
    { href: "/workspace/assigned?next=evil" }, { href: "/workspace/assigned#fake" },
  ])("rejects malformed item %j", (patch) => expect(parseNotificationItem({ ...item(), ...patch })).toBeNull());
  it("validates role-specific internal destinations and bounded IDs", () => {
    expect(parseNotificationItem({ ...item(), kind: "TEACHER_REVIEW", href: "/workspace/assessments/assign/2/results" })).not.toBeNull();
    expect(parseNotificationItem({ ...item(), kind: "PARENT_APPROVED", href: "/workspace/reports/0" })).toBeNull();
    expect(parseNotificationItem({ ...item(), kind: "PARENT_APPROVED", href: "/workspace/reports/99999999999999999999" })).toBeNull();
    expect(parseNotificationItem({ ...item(), kind: "ADMIN_SETUP_FAILED", href: "/workspace/school-setup" })).not.toBeNull();
  });
  it("enforces page bounds, unique IDs and cursor shape", () => {
    expect(parseNotificationPage({ results: Array.from({ length: 50 }, (_, i) => ({ ...item(), id: i + 1 })), next_cursor: null })).not.toBeNull();
    for (const results of [[item(), item()], Array.from({ length: 51 }, (_, i) => ({ ...item(), id: i + 1 })), [null]])
      expect(parseNotificationPage({ results, next_cursor: null })).toBeNull();
    for (const next_cursor of ["", 1, "bad?cursor", "x".repeat(1025)])
      expect(parseNotificationPage({ results: [item()], next_cursor })).toBeNull();
    expect(parseNotificationPage({ results: [], next_cursor: "not-empty" })).toBeNull();
  });
});
