import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/accounts/backend", () => ({ requestAccountsBackend: vi.fn() }));

import * as collectionRoute from "@/app/api/admin/parent-links/route";
import * as verificationRoute from "@/app/api/admin/parent-links/[linkId]/verification/route";
import { requestAccountsBackend } from "@/lib/accounts/backend";

const mockRequestBackend = vi.mocked(requestAccountsBackend);

function jsonRequest(method: "POST" | "PATCH", path: string, body: unknown): Request {
  return new Request(`http://localhost:3000${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function verificationRequest(body: unknown): Request {
  return jsonRequest("PATCH", "/api/admin/parent-links/7/verification", body);
}

function verificationContext(linkId: string) {
  return { params: Promise.resolve({ linkId }) };
}

beforeEach(() => {
  mockRequestBackend.mockReset();
  mockRequestBackend.mockResolvedValue(new Response(null, { status: 204 }));
});

describe("Admin Parent/Learner link BFF routes", () => {
  it.each([
    ["", "/api/parent/admin/links/"],
    ["?verified=true", "/api/parent/admin/links/?verified=true"],
    ["?verified=false", "/api/parent/admin/links/?verified=false"],
    ["?verified=true&password=hidden", "/api/parent/admin/links/?verified=true"],
  ])("GET forwards only the verified filter %s", async (query, expectedPath) => {
    await collectionRoute.GET(new Request(`http://localhost:3000/api/admin/parent-links${query}`));
    expect(mockRequestBackend).toHaveBeenCalledWith(expect.objectContaining({
      path: expectedPath,
      method: "GET",
    }));
    expect(mockRequestBackend.mock.calls[0][0].parseSuccess([{ unexpected: true }])).toBeNull();
  });

  it("GET allows only typed verified field errors", async () => {
    await collectionRoute.GET(new Request("http://localhost:3000/api/admin/parent-links?verified=bad"));
    const proxy = mockRequestBackend.mock.calls[0][0];
    expect(proxy.path).toBe("/api/parent/admin/links/?verified=bad");
    expect(proxy.parsePassthroughError?.(400, { verified: ["Use true or false."] })).toEqual({
      verified: ["Use true or false."],
    });
    for (const value of [
      { parent_id: ["x"] },
      { student_id: ["x"] },
      { is_verified: ["x"] },
      { non_field_errors: ["x"] },
      { verified: ["x"], parent_id: ["x"] },
      { token: ["hidden"] },
      { password: ["hidden"] },
    ]) {
      expect(proxy.parsePassthroughError?.(400, value)).toBeNull();
    }
  });

  it("POST forwards a fresh exact authoritative body and strict 400/409 parsers", async () => {
    await collectionRoute.POST(jsonRequest("POST", "/api/admin/parent-links", {
      parent_id: 10, student_id: 20,
    }));
    const proxy = mockRequestBackend.mock.calls[0][0];
    expect(proxy).toEqual(expect.objectContaining({
      path: "/api/parent/admin/links/",
      method: "POST",
      body: { parent_id: 10, student_id: 20 },
      passthroughErrorStatuses: new Set([400, 409]),
      typedPassthroughErrorStatuses: new Set([400, 409]),
    }));
    expect(proxy.parsePassthroughError?.(400, { parent_id: ["Select a Parent."] })).toEqual({
      parent_id: ["Select a Parent."],
    });
    expect(proxy.parsePassthroughError?.(409, {
      code: "parent_student_link.already_exists",
      detail: "This parent and learner are already linked.",
    })).toEqual({
      code: "parent_student_link.already_exists",
      detail: "This parent and learner are already linked.",
    });
    expect(proxy.parsePassthroughError?.(409, { code: "other", detail: "unsafe" })).toBeNull();
  });

  it.each([
    { parent_id: 10, student_id: 20, is_verified: true },
    { parent_id: 10, student_id: 20, password: "hidden" },
    { parent: { id: 10 }, student_id: 20 },
    { parent_id: 10 },
    { parent_id: 0, student_id: 20 },
  ])("POST rejects invalid or unknown fields locally: %#", async (body) => {
    const response = await collectionRoute.POST(jsonRequest("POST", "/api/admin/parent-links", body));
    expect(response.status).toBe(400);
    expect(mockRequestBackend).not.toHaveBeenCalled();
    expect(JSON.stringify(await response.json())).not.toContain("hidden");
  });

  it("rejects malformed JSON and cross-site origin before forwarding", async () => {
    const malformed = await collectionRoute.POST(new Request("http://localhost:3000/api/admin/parent-links", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "not-json",
    }));
    expect(malformed.status).toBe(400);
    const crossSite = await collectionRoute.POST(new Request("http://localhost:3000/api/admin/parent-links", {
      method: "POST",
      headers: { "Content-Type": "application/json", "sec-fetch-site": "cross-site" },
      body: JSON.stringify({ parent_id: 10, student_id: 20 }),
    }));
    expect(crossSite.status).toBe(403);
    expect(mockRequestBackend).not.toHaveBeenCalled();
  });

  it("PATCH validates a positive route ID before forwarding", async () => {
    for (const id of ["0", "-1", "bad", "1.5", "9007199254740992"]) {
      const response = await verificationRoute.PATCH(verificationRequest({ is_verified: true }), verificationContext(id));
      expect(response.status).toBe(404);
    }
    expect(mockRequestBackend).not.toHaveBeenCalled();
  });

  it("PATCH forwards only the boolean verification field", async () => {
    await verificationRoute.PATCH(verificationRequest({ is_verified: false }), verificationContext("7"));
    const proxy = mockRequestBackend.mock.calls[0][0];
    expect(proxy).toEqual(expect.objectContaining({
      path: "/api/parent/admin/links/7/verification/",
      method: "PATCH",
      body: { is_verified: false },
      passthroughErrorStatuses: new Set([400]),
      typedPassthroughErrorStatuses: new Set([400]),
    }));
    expect(proxy.parsePassthroughError?.(400, { is_verified: ["Use true or false."] })).toEqual({
      is_verified: ["Use true or false."],
    });
  });

  it.each([
    {},
    { is_verified: "true" },
    { is_verified: 1 },
    { is_verified: true, role: "ADMIN" },
  ])("PATCH rejects malformed verification bodies: %#", async (body) => {
    const response = await verificationRoute.PATCH(verificationRequest(body), verificationContext("7"));
    expect(response.status).toBe(400);
    expect(mockRequestBackend).not.toHaveBeenCalled();
  });

  it("exposes only the intended HTTP methods", () => {
    const collection = collectionRoute as Record<string, unknown>;
    const verification = verificationRoute as Record<string, unknown>;
    expect(collection.DELETE).toBeUndefined();
    expect(collection.PATCH).toBeUndefined();
    expect(verification.DELETE).toBeUndefined();
    expect(verification.POST).toBeUndefined();
    expect(verification.GET).toBeUndefined();
    expect(verification.PUT).toBeUndefined();
  });
});
