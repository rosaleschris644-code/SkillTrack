import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requestDjango: vi.fn() }));
vi.mock("@/lib/auth/backend", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/auth/backend")>(),
  requestDjango: (...args: unknown[]) => mocks.requestDjango(...args),
}));

import * as requestRoute from "@/app/api/auth/password-reset/request/route";
import * as completeRoute from "@/app/api/auth/password-reset/complete/route";

function post(path: string, body: unknown, origin?: string) {
  return new Request(`http://localhost/api/auth/password-reset/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(origin ? { Origin: origin } : {}) },
    body: JSON.stringify(body),
  });
}

beforeEach(() => mocks.requestDjango.mockReset());

describe("password reset BFF", () => {
  it("forwards exact public request fields and accepts only 204", async () => {
    mocks.requestDjango.mockResolvedValueOnce({ ok: true, status: 204, data: null });
    const response = await requestRoute.POST(post("request", { username: "student", email: "student@example.com" }));
    expect(response.status).toBe(204);
    expect(mocks.requestDjango).toHaveBeenCalledWith("/api/auth/password-reset/request/", {
      method: "POST", body: { username: "student", email: "student@example.com" },
    });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("rejects cross-origin, extra fields, and malformed upstream success", async () => {
    expect((await requestRoute.POST(post("request", { username: "a", email: "a@example.com" }, "https://evil.example"))).status).toBe(403);
    expect((await requestRoute.POST(post("request", { username: "a", email: "a@example.com", role: "ADMIN" }))).status).toBe(400);
    expect(mocks.requestDjango).not.toHaveBeenCalled();
    mocks.requestDjango.mockResolvedValueOnce({ ok: true, status: 200, data: {} });
    expect((await requestRoute.POST(post("request", { username: "a", email: "a@example.com" }))).status).toBe(502);
  });

  it("normalizes reset-token errors and rejects malformed backend errors", async () => {
    mocks.requestDjango.mockResolvedValueOnce({ ok: false, status: 400, data: { token: ["secret token detail"] } });
    const first = await completeRoute.POST(post("complete", { token: "raw", password: "new-password" }));
    expect(await first.json()).toEqual({ token: ["This reset link is invalid or expired."] });
    mocks.requestDjango.mockResolvedValueOnce({ ok: false, status: 400, data: { detail: "raw provider detail" } });
    const malformed = await completeRoute.POST(post("complete", { token: "raw", password: "new-password" }));
    expect(malformed.status).toBe(502);
    expect(JSON.stringify(await malformed.json())).not.toContain("provider detail");
  });

  it("passes exact completion credentials to Django without cookies", async () => {
    mocks.requestDjango.mockResolvedValueOnce({ ok: true, status: 204, data: null });
    const response = await completeRoute.POST(post("complete", { token: "raw", password: "  exact  " }));
    expect(response.status).toBe(204);
    expect(mocks.requestDjango).toHaveBeenCalledWith("/api/auth/password-reset/complete/", {
      method: "POST", body: { token: "raw", password: "  exact  " },
    });
    expect(response.headers.get("set-cookie")).toBeNull();
  });
});
