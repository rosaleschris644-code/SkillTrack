import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  createAdminParentLearnerLink,
  loadAdminParentLearnerLinks,
  setAdminParentLearnerLinkVerified,
} from "@/lib/admin-parent-links/client";

const LINK = {
  id: 7,
  parent: {
    id: 10, username: "parent-one", first_name: "Pat", last_name: "One",
    email: "pat@example.com", is_active: true,
  },
  student: {
    id: 20, username: "learner-one", first_name: "Lee", last_name: "One",
    email: "", is_active: true,
  },
  is_verified: false,
  created_at: "2026-09-21T08:30:00Z",
  updated_at: "2026-09-21T08:30:00Z",
};

const DUPLICATE = {
  code: "parent_student_link.already_exists",
  detail: "This parent and learner are already linked.",
};

function jsonResponse(value: unknown, status: number) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => vi.restoreAllMocks());

describe("Admin Parent/Learner link browser client", () => {
  it.each([
    [{}, "/api/admin/parent-links"],
    [{ verified: true }, "/api/admin/parent-links?verified=true"],
    [{ verified: false }, "/api/admin/parent-links?verified=false"],
  ])("GET uses only the BFF path and parses links: %#", async (filter, path) => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse([LINK], 200));
    const signal = new AbortController().signal;
    expect(await loadAdminParentLearnerLinks(filter, signal)).toEqual({
      ok: true, status: 200, data: [LINK],
    });
    expect(fetchMock).toHaveBeenCalledWith(path, expect.objectContaining({
      method: "GET", credentials: "same-origin", signal,
    }));
  });

  it("POST sends exact IDs and parses created unverified link", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse(LINK, 201));
    const result = await createAdminParentLearnerLink(
      { parent_id: 10, student_id: 20 }, new AbortController().signal,
    );
    expect(result).toEqual({ ok: true, status: 201, data: LINK });
    expect(fetchMock).toHaveBeenCalledWith("/api/admin/parent-links", expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ parent_id: 10, student_id: 20 }),
    }));
  });

  it("PATCH sends exact status and parses the updated link", async () => {
    const updated = { ...LINK, is_verified: true };
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse(updated, 200));
    const result = await setAdminParentLearnerLinkVerified(7, true, new AbortController().signal);
    expect(result).toEqual({ ok: true, status: 200, data: updated });
    expect(fetchMock).toHaveBeenCalledWith("/api/admin/parent-links/7/verification", expect.objectContaining({
      method: "PATCH", body: JSON.stringify({ is_verified: true }),
    }));
  });

  it("keeps 400 field errors and exact duplicate 409 typed", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse({ parent_id: ["Select an active Parent account."] }, 400))
      .mockResolvedValueOnce(jsonResponse(DUPLICATE, 409));
    const signal = new AbortController().signal;
    expect(await createAdminParentLearnerLink({ parent_id: 10, student_id: 20 }, signal)).toEqual({
      ok: false, kind: "validation", status: 400,
      errors: { parent_id: ["Select an active Parent account."] },
    });
    expect(await createAdminParentLearnerLink({ parent_id: 10, student_id: 20 }, signal)).toEqual({
      ok: false, kind: "duplicate", status: 409, data: DUPLICATE,
    });
  });

  it("parses only verified GET filter errors and rejects mutation fields", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse({ verified: ["Use true or false."] }, 400))
      .mockResolvedValueOnce(jsonResponse({ parent_id: ["unsafe GET field"] }, 400))
      .mockResolvedValueOnce(jsonResponse({ password: ["secret"] }, 400));
    const signal = new AbortController().signal;
    expect(await loadAdminParentLearnerLinks({}, signal)).toEqual({
      ok: false, kind: "validation", status: 400,
      errors: { verified: ["Use true or false."] },
    });
    const invalidGet = await loadAdminParentLearnerLinks({}, signal);
    expect(invalidGet).toMatchObject({ ok: false, kind: "failure", status: 502 });
    expect(JSON.stringify(invalidGet)).not.toContain("unsafe GET field");
    const mutation = await createAdminParentLearnerLink({ parent_id: 10, student_id: 20 }, signal);
    expect(mutation).toMatchObject({ ok: false, kind: "failure", status: 502 });
    expect(JSON.stringify(mutation)).not.toContain("secret");
  });

  it("fails safely for malformed 2xx, 409, and JSON", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse([{ ...LINK, student: { ...LINK.student, token: "secret" } }], 200))
      .mockResolvedValueOnce(jsonResponse({ ...DUPLICATE, detail: "unsafe" }, 409))
      .mockResolvedValueOnce(new Response("broken", { status: 201 }));
    const signal = new AbortController().signal;
    const results = [
      await loadAdminParentLearnerLinks({}, signal),
      await createAdminParentLearnerLink({ parent_id: 10, student_id: 20 }, signal),
      await createAdminParentLearnerLink({ parent_id: 10, student_id: 20 }, signal),
    ];
    for (const result of results) {
      expect(result).toMatchObject({ ok: false, kind: "failure", status: 502 });
      expect(JSON.stringify(result)).not.toContain("secret");
    }
  });
});
