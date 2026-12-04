import { afterEach, describe, expect, it, vi } from "vitest";

import {
  closeAssessment,
  archiveAssessment,
  createAssessment,
  loadManagedAssessments,
  releaseAssessmentResults,
  updateAssessment,
} from "@/lib/assessments/client";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("assessment lifecycle client", () => {
  it("patches the exact draft and exposes safe metadata errors", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({
      instructions: ["Add clearer instructions."],
      result_release_mode: ["Choose a release policy."],
      randomize_delivery_order: ["Choose a delivery setting."],
      non_field_errors: ["Check the draft settings."],
      total_points: ["Unsupported field."],
    }, { status: 400 }));
    vi.stubGlobal("fetch", fetchMock);
    const payload = { title: "Updated draft", description: "", instructions: "", duration_minutes: null };
    const signal = new AbortController().signal;
    await expect(updateAssessment(7, payload, signal)).resolves.toEqual({
      ok: false,
      status: 400,
      fieldErrors: {
        instructions: "Add clearer instructions.",
        result_release_mode: "Choose a release policy.",
        randomize_delivery_order: "Choose a delivery setting.",
      },
      nonFieldError: "Check the draft settings.",
    });
    expect(fetchMock).toHaveBeenCalledWith("/api/assessments/7", expect.objectContaining({
      method: "PATCH", credentials: "same-origin", signal, body: JSON.stringify(payload),
    }));
  });

  it("reports an invalid successful PATCH body as unconfirmed", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ title: "Incomplete detail" })));
    await expect(updateAssessment(7, {
      title: "New title", description: "", instructions: "", duration_minutes: null,
    }, new AbortController().signal))
      .resolves.toEqual({ ok: false, status: 502, fieldErrors: {}, nonFieldError: null });
  });

  it("posts the creation payload unchanged and recognizes settings field errors", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({
      result_release_mode: ["Choose a release policy."],
      randomize_delivery_order: ["Choose a delivery setting."],
    }, { status: 400 }));
    vi.stubGlobal("fetch", fetchMock);
    const payload = {
      title: "Draft assessment",
      description: "",
      instructions: "",
      duration_minutes: null,
      curriculum_subject: 17,
      result_release_mode: "MANUAL" as const,
      randomize_delivery_order: true,
    };
    const signal = new AbortController().signal;
    await expect(createAssessment(payload, signal)).resolves.toEqual({
      ok: false,
      status: 400,
      fieldErrors: {
        result_release_mode: "Choose a release policy.",
        randomize_delivery_order: "Choose a delivery setting.",
      },
      nonFieldError: null,
    });
    expect(fetchMock).toHaveBeenCalledWith("/api/assessments", expect.objectContaining({
      method: "POST",
      credentials: "same-origin",
      signal,
      body: JSON.stringify(payload),
    }));
  });

  it("loads the dedicated managed-assessment list", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json([
        {
          id: 7,
          title: "Published quiz",
          subject: "Science",
          grade_level: "Grade 8",
          status: "PUBLISHED",
          duration_minutes: 20,
          randomize_delivery_order: false,
          result_release_mode: "IMMEDIATE",
          results_released_at: null,
          question_count: 2,
          total_points: 10,
          created_at: "2026-09-20T00:00:00Z",
          updated_at: "2026-09-21T00:00:00Z",
        },
      ]),
    );
    vi.stubGlobal("fetch", fetchMock);
    const controller = new AbortController();

    const result = await loadManagedAssessments(controller.signal);

    expect(result.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/assessments/managed",
      expect.objectContaining({ signal: controller.signal }),
    );
  });

  it("rejects a managed list containing a non-managed lifecycle status", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json([
          {
            id: 7,
            title: "Review quiz",
            subject: "Science",
            grade_level: "Grade 8",
            status: "FOR_REVIEW",
            duration_minutes: 20,
            randomize_delivery_order: false,
            result_release_mode: "IMMEDIATE",
            results_released_at: null,
            question_count: 2,
            total_points: 10,
            created_at: "2026-09-20T00:00:00Z",
            updated_at: "2026-09-21T00:00:00Z",
          },
        ]),
      ),
    );

    await expect(
      loadManagedAssessments(new AbortController().signal),
    ).resolves.toEqual({
      ok: false,
      status: 502,
      fieldErrors: {},
      nonFieldError: null,
    });
  });

  it("posts close without a body and accepts only a closed result", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({ id: 7, status: "CLOSED" }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(closeAssessment(7, new AbortController().signal)).resolves.toEqual({
      ok: true,
      status: 200,
      data: { id: 7, status: "CLOSED" },
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/assessments/7/close",
      expect.objectContaining({ method: "POST" }),
    );
    expect(fetchMock.mock.calls[0][1]).not.toHaveProperty("body");
  });

  it("posts archive without a body and accepts only an archived result", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ id: 7, status: "ARCHIVED" }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(archiveAssessment(7, new AbortController().signal)).resolves.toEqual({ ok: true, status: 200, data: { id: 7, status: "ARCHIVED" } });
    expect(fetchMock).toHaveBeenCalledWith("/api/assessments/7/archive", expect.objectContaining({ method: "POST" }));
  });

  it("posts an exact empty release request and preserves only the fixed conflict", async () => {
    const released = {
      id: 7,
      status: "CLOSED",
      result_release_mode: "MANUAL",
      results_released_at: "2026-10-02T10:00:00Z",
    } as const;
    const conflict = {
      code: "assessment.result_release_invalid_transition",
      detail: "Results can be released only for a closed assessment configured for manual release.",
    } as const;
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json(released))
      .mockResolvedValueOnce(Response.json({ ...conflict, extra: true }, { status: 409 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(releaseAssessmentResults(7, new AbortController().signal)).resolves.toEqual({ ok: true, status: 200, data: released });
    expect(fetchMock).toHaveBeenCalledWith("/api/assessments/7/release-results", expect.objectContaining({ method: "POST", body: "{}" }));
    await expect(releaseAssessmentResults(7, new AbortController().signal)).resolves.toEqual({ ok: false, status: 502, error: null });
  });

  it("preserves only the fixed archive conflict and safe non-conflict statuses", async () => {
    const conflict = { code: "assessment.invalid_transition", detail: "This assessment cannot be archived from its current status." };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json(conflict, { status: 409 }))
      .mockResolvedValueOnce(Response.json({ ...conflict, extra: true }, { status: 409 }))
      .mockResolvedValueOnce(Response.json({ id: 7, status: "CLOSED" }))
      .mockResolvedValueOnce(Response.json({ id: 7, status: "ARCHIVED", extra: true }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(archiveAssessment(7, new AbortController().signal)).resolves.toEqual({ ok: false, status: 409, error: conflict });
    for (let index = 0; index < 3; index += 1) {
      await expect(archiveAssessment(7, new AbortController().signal)).resolves.toEqual({ ok: false, status: 502, error: null });
    }
  });

  it.each([401, 403, 404, 503])("preserves archive safe failure status %s", async (status) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ detail: "Not exposed" }, { status })));
    await expect(archiveAssessment(7, new AbortController().signal)).resolves.toEqual({ ok: false, status, error: null });
  });

  it("preserves only the fixed conflict and rejects malformed responses", async () => {
    const conflict = {
      code: "assessment.invalid_transition",
      detail: "This assessment cannot be closed from its current status.",
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json(conflict, { status: 409 }))
      .mockResolvedValueOnce(
        Response.json({ ...conflict, internal: "unsafe" }, { status: 409 }),
      )
      .mockResolvedValueOnce(Response.json({ id: 7, status: "PUBLISHED" }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(closeAssessment(7, new AbortController().signal)).resolves.toEqual({
      ok: false,
      status: 409,
      error: conflict,
    });
    await expect(closeAssessment(7, new AbortController().signal)).resolves.toEqual({
      ok: false,
      status: 502,
      error: null,
    });
    await expect(closeAssessment(7, new AbortController().signal)).resolves.toEqual({
      ok: false,
      status: 502,
      error: null,
    });
  });

  it.each([401, 403, 404, 503])(
    "preserves safe non-conflict status %s without exposing response text",
    async (status) => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          Response.json({ detail: "Safe BFF message." }, { status }),
        ),
      );

      await expect(
        closeAssessment(7, new AbortController().signal),
      ).resolves.toEqual({ ok: false, status, error: null });
    },
  );
});
