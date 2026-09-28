import { afterEach, describe, expect, it, vi } from "vitest";

import {
  loadStudentAssessmentDraft,
  saveStudentAssessmentDraft,
} from "@/lib/assessments/client";

afterEach(() => vi.unstubAllGlobals());

describe("student draft browser client", () => {
  it("loads an empty draft with same-origin credentials and no cache", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({ revision: 0, updated_at: null, answers: [] }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const signal = new AbortController().signal;

    await expect(loadStudentAssessmentDraft(7, signal)).resolves.toEqual({
      ok: true,
      status: 200,
      data: { revision: 0, updated_at: null, answers: [] },
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/assessments/assigned/7/draft",
      expect.objectContaining({
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        signal,
      }),
    );
  });

  it("sends a complete PUT snapshot and returns the canonical revision", async () => {
    const saved = {
      revision: 4,
      updated_at: "2026-09-28T09:00:00Z",
      answers: [{ question_id: 11, choice_id: 101 }],
    };
    const fetchMock = vi.fn().mockResolvedValue(Response.json(saved));
    vi.stubGlobal("fetch", fetchMock);
    const signal = new AbortController().signal;

    await expect(
      saveStudentAssessmentDraft(
        7,
        { revision: 3, answers: saved.answers },
        signal,
      ),
    ).resolves.toEqual({ ok: true, status: 200, data: saved });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/assessments/assigned/7/draft",
      expect.objectContaining({
        method: "PUT",
        credentials: "same-origin",
        cache: "no-store",
        signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revision: 3, answers: saved.answers }),
      }),
    );
  });

  it.each([
    [
      403,
      "assignment.deadline_passed",
      "The deadline for this assessment has passed.",
    ],
    [
      409,
      "draft.version_conflict",
      "This draft has changed. Reload it before saving again.",
    ],
    [
      409,
      "submission.already_submitted",
      "This assessment has already been submitted.",
    ],
  ])("preserves approved HTTP %i error %s", async (status, code, detail) => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json({ code, detail }, { status })),
    );

    await expect(
      saveStudentAssessmentDraft(
        7,
        { revision: 0, answers: [] },
        new AbortController().signal,
      ),
    ).resolves.toEqual({
      ok: false,
      status,
      error: { code, detail },
    });
  });

  it("rejects malformed success and unsafe error bodies", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ revision: 1, updated_at: null, answers: "invalid" }),
      )
      .mockResolvedValueOnce(
        Response.json(
          { code: "draft.version_conflict", detail: "private", token: "x" },
          { status: 409 },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      loadStudentAssessmentDraft(7, new AbortController().signal),
    ).resolves.toEqual({ ok: false, status: 502, error: null });
    await expect(
      saveStudentAssessmentDraft(
        7,
        { revision: 0, answers: [] },
        new AbortController().signal,
      ),
    ).resolves.toEqual({ ok: false, status: 409, error: null });
  });
});
