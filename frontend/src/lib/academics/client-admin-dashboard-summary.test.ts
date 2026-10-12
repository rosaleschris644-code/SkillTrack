import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loadAdminDashboardSummary } from "@/lib/academics/client";

const mockFetch = vi.fn();

const SUMMARY = {
  active_academic_year: {
    id: 8,
    name: "2026-2027",
    starts_on: "2026-06-01",
    ends_on: "2027-03-31",
    state: "CURRENT",
  },
  operational_reference_date: "2026-10-12",
  school_setup: {
    sections_total: 6,
    sections_without_active_classes: 1,
    active_teaching_classes_total: 5,
    active_teaching_classes_without_primary_teacher: 2,
    active_students_total: 42,
    active_students_without_relevant_enrollment: 3,
  },
  curriculum: {
    effective_active_offerings_total: 12,
    effective_active_offerings_without_active_skills: 2,
    active_year_grade_levels_without_offerings: 1,
  },
  accounts: { managed_accounts_awaiting_setup: 4 },
};

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => {
  vi.stubGlobal("fetch", mockFetch);
});

afterEach(() => {
  mockFetch.mockReset();
  vi.unstubAllGlobals();
});

describe("loadAdminDashboardSummary", () => {
  it("loads the strict summary through the same-origin BFF", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, SUMMARY));
    const controller = new AbortController();

    await expect(loadAdminDashboardSummary(controller.signal)).resolves.toEqual({
      ok: true,
      status: 200,
      data: SUMMARY,
    });
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/academics/admin-dashboard-summary",
      {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        signal: controller.signal,
      },
    );
  });

  it.each([401, 403, 500])(
    "preserves upstream %s without parsing the body",
    async (status) => {
      mockFetch.mockResolvedValueOnce(jsonResponse(status, { detail: "Denied." }));

      await expect(loadAdminDashboardSummary()).resolves.toEqual({
        ok: false,
        status,
      });
    },
  );

  it("maps malformed JSON and malformed successful contracts to 502", async () => {
    mockFetch
      .mockResolvedValueOnce(new Response("not-json", { status: 200 }))
      .mockResolvedValueOnce(jsonResponse(200, { ...SUMMARY, extra: true }));

    await expect(loadAdminDashboardSummary()).resolves.toEqual({
      ok: false,
      status: 502,
    });
    await expect(loadAdminDashboardSummary()).resolves.toEqual({
      ok: false,
      status: 502,
    });
  });

  it("preserves fetch cancellation as a rejected request", async () => {
    const aborted = new DOMException("Aborted", "AbortError");
    mockFetch.mockRejectedValueOnce(aborted);

    await expect(loadAdminDashboardSummary()).rejects.toBe(aborted);
  });
});
