import { afterEach, describe, expect, it, vi } from "vitest";
import { assignClassesToAssessment } from "./client";
const input = { classes: [{ teaching_class_id: 12 }] };
const summary = { assessment_id: 9, roster_reference_date: "2026-10-13", class_assignments_created: 1,
  student_assignments_created: 2, classes: [{ class_assignment_id: 8, teaching_class_id: 12,
    recipient_count: 2, available_from: null, due_at: null }] };
afterEach(() => vi.unstubAllGlobals());
describe("class assignment client", () => {
  it("posts same-origin JSON with no-store and AbortSignal", async () => {
    const mock = vi.fn().mockResolvedValue(Response.json(summary, { status: 201 }));
    vi.stubGlobal("fetch", mock);
    const controller = new AbortController();
    expect(await assignClassesToAssessment(9, input, controller.signal)).toEqual({ ok: true, status: 201, data: summary });
    expect(mock).toHaveBeenCalledExactlyOnceWith("/api/assessments/9/class-assignments", {
      method: "POST", credentials: "same-origin", cache: "no-store", signal: controller.signal,
      headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
    });
  });
  it.each([200, 202, 204])("requires 201 rather than %s", async (status) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(status === 204 ? new Response(null, { status }) : Response.json(summary, { status })));
    expect(await assignClassesToAssessment(9, input)).toEqual({ ok: false, status: 502, error: null });
  });
  it.each([401, 403, 404, 503])("preserves safe failure status %s", async (status) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ detail: "private" }, { status })));
    expect(await assignClassesToAssessment(9, input)).toEqual({ ok: false, status, error: null });
  });
  it("returns typed conflicts without arbitrary details", async () => {
    const error = { code: "class_assignment.assessment_not_published", detail: "Select a published assessment." };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(error, { status: 409 })));
    expect(await assignClassesToAssessment(9, input)).toEqual({ ok: false, status: 409, error });
  });
  it("rejects malformed JSON and mismatched success", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response("not json", { status: 201 }))
      .mockResolvedValueOnce(Response.json({ ...summary, assessment_id: 10 }, { status: 201 })));
    for (let i = 0; i < 2; i++) expect(await assignClassesToAssessment(9, input)).toEqual({ ok: false, status: 502, error: null });
  });
  it("rejects invalid input without fetching", async () => {
    const mock = vi.fn(); vi.stubGlobal("fetch", mock);
    expect((await assignClassesToAssessment(0, input)).ok).toBe(false);
    expect((await assignClassesToAssessment(9, { classes: [] })).ok).toBe(false);
    expect(mock).not.toHaveBeenCalled();
  });
  it("preserves abort rejection", async () => {
    const error = new DOMException("Aborted", "AbortError");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(error));
    await expect(assignClassesToAssessment(9, input)).rejects.toBe(error);
  });
});
