import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  readAuthCookies: vi.fn(),
  requestDjango: vi.fn(),
}));

vi.mock("@/lib/auth/config", () => ({
  getDjangoApiBaseUrl: () => "http://django.test",
}));

vi.mock("@/lib/auth/backend", () => ({
  requestDjango: (...args: unknown[]) => mocks.requestDjango(...args),
}));

vi.mock("@/lib/auth/cookies", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/auth/cookies")
  >("@/lib/auth/cookies");
  return {
    ...actual,
    readAuthCookies: () => mocks.readAuthCookies(),
  };
});

import { requestParentReportPdfBackend } from "@/lib/parent-portal/backend";

const PDF_BYTES = new TextEncoder().encode("%PDF-1.7\nsecure-pdf\n%%EOF");
const PDF_PATH = "/api/parent/requests/17/pdf/";

function pdfResponse(
  bytes: Uint8Array<ArrayBuffer> = PDF_BYTES,
  headers: HeadersInit = {},
) {
  return new Response(bytes.buffer, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      ...Object.fromEntries(new Headers(headers)),
    },
  });
}

beforeEach(() => {
  vi.restoreAllMocks();
  mocks.readAuthCookies.mockReset();
  mocks.requestDjango.mockReset();
  mocks.readAuthCookies.mockResolvedValue({
    access: "server-access-token",
    refresh: undefined,
  });
});

describe("requestParentReportPdfBackend", () => {
  it("returns exact PDF bytes with only the fixed safe download headers", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      pdfResponse(PDF_BYTES, {
        "Content-Disposition": 'inline; filename="unsafe.pdf"',
        "Set-Cookie": "upstream=must-not-cross",
      }),
    );

    const response = await requestParentReportPdfBackend(PDF_PATH);

    expect(response.status).toBe(200);
    expect(Array.from(new Uint8Array(await response.arrayBuffer()))).toEqual(
      Array.from(PDF_BYTES),
    );
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("content-disposition")).toBe(
      'attachment; filename="skilltrack-report.pdf"',
    );
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("set-cookie")).toBeNull();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("http://django.test/api/parent/requests/17/pdf/");
    expect(init?.method).toBe("GET");
    expect(init?.cache).toBe("no-store");
    expect(init?.redirect).toBe("manual");
    const headers = new Headers(init?.headers);
    expect(headers.get("accept")).toBe("application/pdf");
    expect(headers.get("authorization")).toBe(
      "Bearer server-access-token",
    );
  });

  it("returns 401 without contacting Django when both cookies are missing", async () => {
    mocks.readAuthCookies.mockResolvedValueOnce({});
    const fetchMock = vi.spyOn(globalThis, "fetch");

    const response = await requestParentReportPdfBackend(PDF_PATH);

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({
      detail: "Authentication required.",
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.requestDjango).not.toHaveBeenCalled();
  });

  it("refreshes an expired access token once, retries, and rotates cookies", async () => {
    mocks.readAuthCookies.mockResolvedValueOnce({
      access: "expired-access-token",
      refresh: "server-refresh-token",
    });
    mocks.requestDjango.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: { access: "fresh-access-token", refresh: "rotated-refresh-token" },
    });
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ detail: "private backend text" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(pdfResponse());

    const response = await requestParentReportPdfBackend(PDF_PATH);

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(mocks.requestDjango).toHaveBeenCalledTimes(1);
    expect(mocks.requestDjango).toHaveBeenCalledWith("/api/auth/refresh/", {
      method: "POST",
      body: { refresh: "server-refresh-token" },
    });
    const retryHeaders = new Headers(fetchMock.mock.calls[1][1]?.headers);
    expect(retryHeaders.get("authorization")).toBe("Bearer fresh-access-token");

    const setCookie = response.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain("skilltrack_access=fresh-access-token");
    expect(setCookie).toContain("Path=/");
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");
    expect(setCookie).toContain("skilltrack_refresh=rotated-refresh-token");
    expect(setCookie).toContain("Path=/api");
  });

  it("clears authentication cookies when refresh credentials are expired", async () => {
    mocks.readAuthCookies.mockResolvedValueOnce({
      access: "expired-access-token",
      refresh: "expired-refresh-token",
    });
    mocks.requestDjango.mockResolvedValueOnce({
      ok: false,
      status: 401,
      data: { token: "private backend response" },
    });
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(null, { status: 401 }),
    );

    const response = await requestParentReportPdfBackend(PDF_PATH);

    expect(response.status).toBe(401);
    await expect(response.clone().json()).resolves.toEqual({
      detail: "Authentication required.",
    });
    expect(await response.text()).not.toContain("expired-refresh-token");
    const setCookie = response.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain("skilltrack_access=");
    expect(setCookie).toContain("Max-Age=0");
  });

  it.each([
    [403, "Forbidden."],
    [404, "Not found."],
  ])("preserves safe HTTP %i semantics without forwarding its body", async (statusCode, detail) => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({ token: "secret", detail: "private report state" }),
        { status: statusCode, headers: { "Content-Type": "application/json" } },
      ),
    );

    const response = await requestParentReportPdfBackend(PDF_PATH);

    expect(response.status).toBe(statusCode);
    const body = await response.json();
    expect(body).toEqual({ detail });
    expect(JSON.stringify(body)).not.toContain("secret");
    expect(JSON.stringify(body)).not.toContain("private report state");
  });

  it.each([
    ["incorrect content type", pdfResponse(PDF_BYTES, { "Content-Type": "text/html" })],
    ["malformed signature", pdfResponse(new TextEncoder().encode("not-a-pdf"))],
  ])("rejects %s as a safe 502", async (_label, upstreamResponse) => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(upstreamResponse);

    const response = await requestParentReportPdfBackend(PDF_PATH);

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({
      detail: "SkillTrack returned an invalid response.",
    });
  });

  it("rejects a declared content length above 5 MiB", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      pdfResponse(PDF_BYTES, { "Content-Length": String(5 * 1024 * 1024 + 1) }),
    );

    const response = await requestParentReportPdfBackend(PDF_PATH);

    expect(response.status).toBe(502);
  });

  it("stops and rejects a streamed body above 5 MiB without a length header", async () => {
    const oversized = new Uint8Array(new ArrayBuffer(5 * 1024 * 1024 + 1));
    oversized.set(PDF_BYTES);
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(pdfResponse(oversized));

    const response = await requestParentReportPdfBackend(PDF_PATH);

    expect(response.status).toBe(502);
  });

  it("maps network and upstream failures to generic 503 responses", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");
    fetchMock.mockRejectedValueOnce(
      new Error("server-access-token and private report data"),
    );

    const networkResponse = await requestParentReportPdfBackend(PDF_PATH);
    expect(networkResponse.status).toBe(503);
    const networkBody = await networkResponse.json();
    expect(networkBody).toEqual({
      detail: "SkillTrack is temporarily unavailable. Please try again.",
    });
    expect(JSON.stringify(networkBody)).not.toContain("server-access-token");

    fetchMock.mockResolvedValueOnce(
      new Response("private Django failure", { status: 500 }),
    );
    const upstreamResponse = await requestParentReportPdfBackend(PDF_PATH);
    expect(upstreamResponse.status).toBe(503);
    const upstreamBody = await upstreamResponse.json();
    expect(JSON.stringify(upstreamBody)).not.toContain("private Django failure");
  });
});
