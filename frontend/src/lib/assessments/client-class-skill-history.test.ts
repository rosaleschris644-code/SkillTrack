import { afterEach, describe, expect, it, vi } from "vitest";
import { loadTeacherClassSkillHistory, type TeacherClassAnalyticsPagination } from "./client";

const context = { id: 8, assessment: { id: 9, title: "Arithmetic", status: "CLOSED" }, teaching_class_id: 12,
  academic_year: { id: 1, name: "Year" }, section: { id: 2, name: "Section" }, grade_level: { id: 3, name: "Grade" },
  subject: { id: 4, name: "Subject" }, roster_reference_date: "2026-10-14", created_at: "2026-10-14T00:00:00Z" };
const item = { context, assigned_recipients: 0, submitted_recipients: 0, eligible_scored_recipients: 0,
  skill_state: "NO_ELIGIBLE_RESULTS", skill_performance: null };
const page = { as_of: "2026-10-15T00:00:00Z", page: 1, page_size: 25, total: 1, skill_id: 7,
  calculation_mode: "RETROSPECTIVE_CURRENT_RESULTS", ordering: "CREATED_AT_ASC_ID_ASC", results: [item] };
const load = () => loadTeacherClassSkillHistory(12, 7);
afterEach(() => vi.unstubAllGlobals());

describe("class skill history client", () => {
  it("loads one canonical selector pair, omitting unspecified pagination without fan-out", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json(page)); vi.stubGlobal("fetch", fetch);
    expect(await load()).toEqual({ ok: true, status: 200, data: page });
    expect(fetch).toHaveBeenCalledExactlyOnceWith("/api/assessments/class-analytics/history?teaching_class_id=12&skill_id=7",
      { method: "GET", credentials: "same-origin", cache: "no-store", signal: undefined });
  });
  it("appends explicit pagination and forwards AbortSignal", async () => {
    const data = { ...page, page: 2, page_size: 50 };
    const fetch = vi.fn().mockResolvedValue(Response.json(data)); vi.stubGlobal("fetch", fetch);
    const signal = new AbortController().signal;
    expect(await loadTeacherClassSkillHistory(12, 7, { page: 2, page_size: 50 }, signal)).toEqual({ ok: true, status: 200, data });
    expect(fetch).toHaveBeenCalledExactlyOnceWith("/api/assessments/class-analytics/history?teaching_class_id=12&skill_id=7&page=2&page_size=50",
      { method: "GET", credentials: "same-origin", cache: "no-store", signal });
  });
  it.each([0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, "12", null, true])("rejects invalid ID %s without fetching", async (id) => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    expect(await loadTeacherClassSkillHistory(id as number, 7)).toEqual({ ok: false, status: 400, error: null });
    expect(await loadTeacherClassSkillHistory(12, id as number)).toEqual({ ok: false, status: 400, error: null });
    expect(fetch).not.toHaveBeenCalled();
  });
  it.each([null, [], true, "bad", new Date(), Object.create({ page: 2 }), { page: 0 }, { page: 1.5 },
    { page: Infinity }, { page: Number.MAX_SAFE_INTEGER + 1 }, { page_size: 51 }, { page_size: "25" },
    { page_size: null }, { unknown: 1 }, { [Symbol("unknown")]: 1 }])("rejects invalid pagination %j without fetching", async (pagination) => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    expect(await loadTeacherClassSkillHistory(12, 7, pagination as TeacherClassAnalyticsPagination)).toEqual({ ok: false, status: 400, error: null });
    expect(fetch).not.toHaveBeenCalled();
  });
  it("omits optional undefined pagination fields", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json(page)); vi.stubGlobal("fetch", fetch);
    await loadTeacherClassSkillHistory(12, 7, { page: undefined, page_size: undefined });
    expect(fetch.mock.calls[0][0]).toBe("/api/assessments/class-analytics/history?teaching_class_id=12&skill_id=7");
  });
  it.each([400, 401, 403, 404, 409, 413, 503])("preserves safe HTTP %s without reflecting private details", async (status) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ detail: "private" }, { status })));
    expect(await load()).toEqual({ ok: false, status, error: null });
  });
  it.each([
    [400, "class_analytics.invalid_request", "Provide a teaching class and valid pagination parameters."],
    [409, "class_analytics.changed", "Class performance changed while loading. Please try again."],
    [413, "class_analytics.limit_exceeded", "This context exceeds the reporting limit of 2,000 retained recipients."],
  ] as const)("preserves only verified HTTP %s domain errors", async (status, code, detail) => {
    const error = { code, detail };
    const fetch = vi.fn().mockResolvedValueOnce(Response.json(error, { status }))
      .mockResolvedValueOnce(Response.json({ ...error, extra: true }, { status }));
    vi.stubGlobal("fetch", fetch);
    expect(await load()).toEqual({ ok: false, status, error });
    expect(await load()).toEqual({ ok: false, status, error: null });
  });
  it.each([201, 202, 204])("rejects unexpected HTTP %s success", async (status) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(status === 204 ? new Response(null, { status }) : Response.json(page, { status })));
    expect(await load()).toEqual({ ok: false, status: 502, error: null });
  });
  it.each([null, { ...page, skill_id: 8 }, { ...page, results: [{ ...item, context: { ...context, teaching_class_id: 13 } }] },
    { ...page, answers: [] }, { ...page, as_of: "2026-10-14" }])("rejects malformed/unbound success %j", async (data) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(data)));
    expect(await load()).toEqual({ ok: false, status: 502, error: null });
  });
  it("fails closed on invalid JSON", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("bad", { status: 200 })));
    expect(await load()).toEqual({ ok: false, status: 502, error: null });
  });
  it("returns safe 503 for network failure, but preserves fetch/body cancellation", async () => {
    const aborted = new DOMException("Aborted", "AbortError");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new TypeError("private"))
      .mockRejectedValueOnce(aborted).mockResolvedValueOnce({ ok: true, status: 200, json: vi.fn().mockRejectedValue(aborted) }));
    expect(await load()).toEqual({ ok: false, status: 503, error: null });
    await expect(load()).rejects.toBe(aborted);
    await expect(load()).rejects.toBe(aborted);
  });
  it("preserves cancellation indicated by signal even for nonstandard errors", async () => {
    const controller = new AbortController(); controller.abort();
    const error = new Error("cancelled");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(error));
    await expect(loadTeacherClassSkillHistory(12, 7, {}, controller.signal)).rejects.toBe(error);
  });
});
