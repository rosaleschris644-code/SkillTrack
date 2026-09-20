import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  readAuthCookies: vi.fn(),
  requestDjango: vi.fn(),
}));

vi.mock("@/lib/auth/backend", () => ({
  requestDjango: (...args: unknown[]) => mocks.requestDjango(...args),
}));
vi.mock("@/lib/auth/cookies", () => ({
  readAuthCookies: () => mocks.readAuthCookies(),
  clearAuthCookies: (response: Response) => response,
  replaceRefreshedCookies: (response: Response) => response,
}));

import {
  handleAdminParentLinkCreate,
  handleAdminParentLinkVerification,
  handleAdminParentLinksGet,
} from "@/lib/admin-parent-links/handlers";

const LINK = {
  id: 7,
  parent: { id: 10, username: "parent", first_name: "Pat", last_name: "One", email: "", is_active: true },
  student: { id: 20, username: "student", first_name: "Lee", last_name: "One", email: "", is_active: true },
  is_verified: false,
  created_at: "2026-09-21T08:30:00Z",
  updated_at: "2026-09-21T08:30:00Z",
};

function request(method: "POST" | "PATCH", body: unknown): Request {
  return new Request("http://localhost:3000/api/admin/parent-links", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  mocks.requestDjango.mockReset();
  mocks.readAuthCookies.mockResolvedValue({ access: "server-only-access", refresh: undefined });
});

describe("Admin Parent/Learner typed backend passthrough", () => {
  it("rejects malformed successful list and mutation bodies with safe 502", async () => {
    mocks.requestDjango
      .mockResolvedValueOnce({ ok: true, status: 200, data: [{ ...LINK, password: "hidden" }] })
      .mockResolvedValueOnce({ ok: true, status: 201, data: { ...LINK, token: "hidden" } });
    const list = await handleAdminParentLinksGet(new Request("http://localhost:3000/api/admin/parent-links"));
    const created = await handleAdminParentLinkCreate(request("POST", { parent_id: 10, student_id: 20 }));
    for (const response of [list, created]) {
      expect(response.status).toBe(502);
      const body = await response.json();
      expect(body).toEqual({ detail: "SkillTrack returned an invalid response." });
    }
  });

  it("passes only bounded 400 fields across the backend trust boundary", async () => {
    mocks.requestDjango
      .mockResolvedValueOnce({ ok: false, status: 400, data: { parent_id: ["Select an active Parent account."] } })
      .mockResolvedValueOnce({ ok: false, status: 400, data: { parent_id: ["safe"], token: ["hidden"] } });
    const safe = await handleAdminParentLinkCreate(request("POST", { parent_id: 10, student_id: 20 }));
    expect(safe.status).toBe(400);
    await expect(safe.json()).resolves.toEqual({ parent_id: ["Select an active Parent account."] });
    const unsafe = await handleAdminParentLinkCreate(request("POST", { parent_id: 10, student_id: 20 }));
    expect(unsafe.status).toBe(502);
    expect(JSON.stringify(await unsafe.json())).not.toContain("hidden");
  });

  it("passes the exact duplicate conflict only, rejecting malformed 409", async () => {
    const duplicate = {
      code: "parent_student_link.already_exists",
      detail: "This parent and learner are already linked.",
    };
    mocks.requestDjango
      .mockResolvedValueOnce({ ok: false, status: 409, data: duplicate })
      .mockResolvedValueOnce({ ok: false, status: 409, data: { ...duplicate, secret: "hidden" } });
    const safe = await handleAdminParentLinkCreate(request("POST", { parent_id: 10, student_id: 20 }));
    expect(safe.status).toBe(409);
    await expect(safe.json()).resolves.toEqual(duplicate);
    const unsafe = await handleAdminParentLinkCreate(request("POST", { parent_id: 10, student_id: 20 }));
    expect(unsafe.status).toBe(502);
    expect(JSON.stringify(await unsafe.json())).not.toContain("hidden");
  });

  it("keeps safe 404 and strict verification success behavior", async () => {
    mocks.requestDjango
      .mockResolvedValueOnce({ ok: false, status: 404, data: { detail: "private" } })
      .mockResolvedValueOnce({ ok: true, status: 200, data: { ...LINK, is_verified: true } });
    const missing = await handleAdminParentLinkVerification(request("PATCH", { is_verified: true }), 7);
    expect(missing.status).toBe(404);
    await expect(missing.json()).resolves.toEqual({ detail: "Not found." });
    const updated = await handleAdminParentLinkVerification(request("PATCH", { is_verified: true }), 7);
    expect(updated.status).toBe(200);
    await expect(updated.json()).resolves.toMatchObject({ id: 7, is_verified: true });
    expect(mocks.requestDjango.mock.calls[1][0]).toBe("/api/parent/admin/links/7/verification/");
  });
});
