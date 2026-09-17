import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/config", () => ({
  getDjangoApiBaseUrl: () => "http://django.test",
}));

import { requestDjango } from "@/lib/auth/backend";

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("requestDjango request bodies", () => {
  it("forwards FormData without setting Content-Type", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const body = new FormData();
    body.set("kind", "TEACHER");
    body.set("file", new File(["csv"], "teachers.csv"));

    await requestDjango("/api/auth/admin/imports/preview/", {
      method: "POST",
      body,
      accessToken: "access-token",
    });

    const [, options] = fetchMock.mock.calls[0];
    expect(options?.body).toBe(body);
    const headers = new Headers(options?.headers);
    expect(headers.get("content-type")).toBeNull();
    expect(headers.get("accept")).toBe("application/json");
    expect(headers.get("authorization")).toBe("Bearer access-token");
  });

  it("preserves existing JSON serialization and Content-Type", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(null, { status: 204 }),
    );

    await requestDjango("/api/example/", {
      method: "POST",
      body: { value: "json" },
    });

    const [, options] = fetchMock.mock.calls[0];
    expect(options?.body).toBe(JSON.stringify({ value: "json" }));
    expect(new Headers(options?.headers).get("content-type")).toBe(
      "application/json",
    );
  });
});
