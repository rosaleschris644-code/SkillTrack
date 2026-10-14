import { afterEach, describe, expect, it, vi } from "vitest";
import { loadTeacherClassAnalyticsContexts, loadTeacherClassSkillPerformance } from "./client";

const context = { id: 8, assessment: { id: 9, title: "Assessment", status: "CLOSED" }, teaching_class_id: 12,
  academic_year: { id: 1, name: "Year" }, section: { id: 2, name: "Section" }, grade_level: { id: 3, name: "Grade" },
  subject: { id: 4, name: "Subject" }, roster_reference_date: "2026-10-14", created_at: "2026-10-14T00:00:00Z" };
const page = { as_of: "2026-10-14", page: 1, page_size: 25, total: 1, results: [context] };
const performance = { as_of: page.as_of, context, assigned_recipients: 0, submitted_recipients: 0,
  eligible_scored_recipients: 0, has_eligible_results: false, skill_performance: [] };

afterEach(() => vi.unstubAllGlobals());

describe("class analytics client", () => {
  it("loads only the selected class page with canonical query, same-origin credentials, no-store and signal", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ ...page, page: 2, page_size: 50 }));
    vi.stubGlobal("fetch", fetch);
    const controller = new AbortController();
    expect(await loadTeacherClassAnalyticsContexts(12, { page: 2, page_size: 50 }, controller.signal)).toEqual({
      ok: true, status: 200, data: { ...page, page: 2, page_size: 50 },
    });
    expect(fetch).toHaveBeenCalledExactlyOnceWith("/api/assessments/class-analytics/contexts?teaching_class_id=12&page=2&page_size=50",
      { method: "GET", credentials: "same-origin", cache: "no-store", signal: controller.signal });
  });
  it("omits absent pagination and never fans out to context performance", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json(page)); vi.stubGlobal("fetch", fetch);
    await loadTeacherClassAnalyticsContexts(12);
    expect(fetch).toHaveBeenCalledExactlyOnceWith("/api/assessments/class-analytics/contexts?teaching_class_id=12",
      { method: "GET", credentials: "same-origin", cache: "no-store", signal: undefined });
  });
  it("loads exactly one selected context on demand", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json(performance)); vi.stubGlobal("fetch", fetch);
    const signal = new AbortController().signal;
    expect(await loadTeacherClassSkillPerformance(8, signal)).toEqual({ ok: true, status: 200, data: performance });
    expect(fetch).toHaveBeenCalledExactlyOnceWith("/api/assessments/class-analytics/contexts/8/performance",
      { method: "GET", credentials: "same-origin", cache: "no-store", signal });
  });
  it.each([0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])("rejects invalid resource %s without fetching", async (id) => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    expect(await loadTeacherClassAnalyticsContexts(id)).toEqual({ ok: false, status: 400, error: null });
    expect(await loadTeacherClassSkillPerformance(id)).toEqual({ ok: false, status: 404, error: null });
    expect(fetch).not.toHaveBeenCalled();
  });
  it.each([{ page: 0 }, { page_size: 51 }, { page: 1.5 }, { page: Infinity }, { page_size: -1 }, { page: Number.MAX_SAFE_INTEGER + 1 }])(
    "rejects invalid pagination %j without fetching", async (pagination) => {
      const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
      expect(await loadTeacherClassAnalyticsContexts(12, pagination)).toEqual({ ok: false, status: 400, error: null });
      expect(fetch).not.toHaveBeenCalled();
    },
  );
  it("rejects unknown programmatic query fields without fetching", async () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    expect((await loadTeacherClassAnalyticsContexts(12, { page: 1, teacher_id: 9 } as { page: number })).status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });
  for (const [name, fixture, load] of [
    ["contexts", page, () => loadTeacherClassAnalyticsContexts(12)],
    ["performance", performance, () => loadTeacherClassSkillPerformance(8)],
  ] as const) {
    describe(name, () => {
      it.each([201, 202, 204])("rejects unexpected successful status %s", async (status) => {
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(status === 204 ? new Response(null, { status }) : Response.json(fixture, { status })));
        expect(await load()).toEqual({ ok: false, status: 502, error: null });
      });
      it.each([400, 401, 403, 404, 409, 413, 503])("preserves HTTP %s without arbitrary private error text", async (status) => {
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ detail: "private" }, { status })));
        expect(await load()).toEqual({ ok: false, status, error: null });
      });
      it.each([
        [400, "class_analytics.invalid_request", "Provide a teaching class and valid pagination parameters."],
        [409, "class_analytics.changed", "Class performance changed while loading. Please try again."],
        [413, "class_analytics.limit_exceeded", "This context exceeds the reporting limit of 2,000 retained recipients."],
      ] as const)("preserves verified typed HTTP %s", async (status, code, detail) => {
        const error = { code, detail };
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(error, { status })));
        expect(await load()).toEqual({ ok: false, status, error });
      });
      it("fails closed on invalid JSON and extra success fields", async () => {
        vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response("bad", { status: 200 }))
          .mockResolvedValueOnce(Response.json({ ...fixture, student_id: 99 })));
        expect(await load()).toEqual({ ok: false, status: 502, error: null });
        expect(await load()).toEqual({ ok: false, status: 502, error: null });
      });
      it("returns safe 503 for network failure but preserves abort rejection", async () => {
        const aborted = new DOMException("Aborted", "AbortError");
        vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new TypeError("private network error")).mockRejectedValueOnce(aborted));
        expect(await load()).toEqual({ ok: false, status: 503, error: null });
        await expect(load()).rejects.toBe(aborted);
      });
      it("preserves response-body cancellation", async () => {
        const aborted = new DOMException("Aborted", "AbortError");
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 200, json: vi.fn().mockRejectedValue(aborted) }));
        await expect(load()).rejects.toBe(aborted);
      });
    });
  }
  it("rejects a different class or context in the response", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({ ...page, results: [{ ...context, teaching_class_id: 13 }] }))
      .mockResolvedValueOnce(Response.json({ ...performance, context: { ...context, id: 9 } })));
    expect((await loadTeacherClassAnalyticsContexts(12)).status).toBe(502);
    expect((await loadTeacherClassSkillPerformance(8)).status).toBe(502);
  });
});
