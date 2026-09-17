import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

vi.mock("@/lib/academics/backend", () => ({
  requestAcademicsBackend: vi.fn(),
  requestAcademicsDeleteBackend: vi.fn(),
  requestAcademicsMutationBackend: vi.fn(),
}));

vi.mock("@/lib/auth/origin", () => ({
  validateMutationOrigin: vi.fn(),
}));

import {
  requestAcademicsBackend,
  requestAcademicsDeleteBackend,
  requestAcademicsMutationBackend,
} from "@/lib/academics/backend";
import {
  buildAcademicsListPath,
  handleAcademicsDelete,
  handleAcademicsGet,
  handleAcademicsMutation,
} from "@/lib/academics/handlers";
import { validateMutationOrigin } from "@/lib/auth/origin";
import type { SafeApiError } from "@/lib/auth/types";

const mockRequestAcademicsBackend = vi.mocked(requestAcademicsBackend);
const mockRequestAcademicsDeleteBackend = vi.mocked(
  requestAcademicsDeleteBackend,
);
const mockRequestAcademicsMutationBackend = vi.mocked(
  requestAcademicsMutationBackend,
);
const mockValidateMutationOrigin = vi.mocked(validateMutationOrigin);

beforeEach(() => {
  mockRequestAcademicsBackend.mockReset();
  mockRequestAcademicsDeleteBackend.mockReset();
  mockRequestAcademicsMutationBackend.mockReset();
  mockValidateMutationOrigin.mockReset();
  mockValidateMutationOrigin.mockReturnValue(null);
});

describe("buildAcademicsListPath", () => {
  const BASE = "/api/academics/config/curriculum-subjects/";
  const ALLOWED = [
    "include_inactive",
    "framework",
    "grade_level",
    "subject",
    "course_type",
    "track",
  ] as const;

  it("returns the base path unchanged when no query params are present", () => {
    expect(
      buildAcademicsListPath(BASE, "http://localhost/api/x", ALLOWED),
    ).toBe(BASE);
  });

  it("forwards only allow-listed params", () => {
    const url =
      "http://localhost/api/x?framework=5&not_allowed=1&another_unknown=2";
    expect(buildAcademicsListPath(BASE, url, ALLOWED)).toBe(
      `${BASE}?framework=5`,
    );
  });

  it("discards unknown query parameters entirely", () => {
    const url = "http://localhost/api/x?evil=drop-table&framework=5";
    const result = buildAcademicsListPath(BASE, url, ALLOWED);
    expect(result).not.toContain("evil");
    expect(result).toContain("framework=5");
  });

  it("omits empty-string param values", () => {
    const url = "http://localhost/api/x?framework=&subject=7";
    expect(buildAcademicsListPath(BASE, url, ALLOWED)).toBe(
      `${BASE}?subject=7`,
    );
  });

  it("omits params not present in the URL at all", () => {
    const url = "http://localhost/api/x?subject=7";
    const result = buildAcademicsListPath(BASE, url, ALLOWED);
    expect(result).toBe(`${BASE}?subject=7`);
    expect(result).not.toContain("framework");
    expect(result).not.toContain("grade_level");
  });

  it("serializes include_inactive correctly", () => {
    const url = "http://localhost/api/x?include_inactive=true";
    expect(buildAcademicsListPath(BASE, url, ALLOWED)).toBe(
      `${BASE}?include_inactive=true`,
    );
  });

  it("safely URL-encodes forwarded values", () => {
    const url = "http://localhost/api/x?course_type=" + encodeURIComponent("A & B");
    const result = buildAcademicsListPath(BASE, url, ALLOWED);
    expect(result).toBe(`${BASE}?course_type=A+%26+B`);
  });

  it("combines multiple allow-listed params in a single query string", () => {
    const url =
      "http://localhost/api/x?framework=1&grade_level=2&subject=3&course_type=CORE&track=ACADEMIC&include_inactive=true";
    const result = buildAcademicsListPath(BASE, url, ALLOWED);
    const [, query] = result.split("?");
    const params = new URLSearchParams(query);
    expect(params.get("framework")).toBe("1");
    expect(params.get("grade_level")).toBe("2");
    expect(params.get("subject")).toBe("3");
    expect(params.get("course_type")).toBe("CORE");
    expect(params.get("track")).toBe("ACADEMIC");
    expect(params.get("include_inactive")).toBe("true");
  });

  it("respects a narrower allow-list for a single-param route", () => {
    const narrowAllowed = ["include_inactive"] as const;
    const url =
      "http://localhost/api/x?include_inactive=true&framework=5&subject=7";
    expect(
      buildAcademicsListPath(
        "/api/academics/config/grade-levels/",
        url,
        narrowAllowed,
      ),
    ).toBe("/api/academics/config/grade-levels/?include_inactive=true");
  });
});

describe("handleAcademicsGet", () => {
  it("delegates directly to requestAcademicsBackend with the given path and parser, issuing no other calls", async () => {
    const parser = vi.fn();
    const sentinelResponse = new Response(null, { status: 204 });
    mockRequestAcademicsBackend.mockResolvedValueOnce(sentinelResponse);

    const result = await handleAcademicsGet(
      "/api/academics/config/grade-levels/",
      parser,
    );

    expect(result).toBe(sentinelResponse);
    expect(mockRequestAcademicsBackend).toHaveBeenCalledTimes(1);
    expect(mockRequestAcademicsBackend).toHaveBeenCalledWith(
      "/api/academics/config/grade-levels/",
      parser,
    );
  });
});

describe("handleAcademicsMutation", () => {
  it("validates origin and forwards a parsed JSON body", async () => {
    const parser = vi.fn();
    const sentinelResponse = new Response(null, { status: 201 });
    mockRequestAcademicsMutationBackend.mockResolvedValueOnce(sentinelResponse);
    const request = new Request(
      "http://localhost/api/academics/academic-years",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "2026-2027" }),
      },
    );

    const result = await handleAcademicsMutation(
      request,
      "/api/academics/academic-years/",
      "POST",
      parser,
    );

    expect(result).toBe(sentinelResponse);
    expect(mockValidateMutationOrigin).toHaveBeenCalledWith(request);
    expect(mockRequestAcademicsMutationBackend).toHaveBeenCalledWith({
      path: "/api/academics/academic-years/",
      method: "POST",
      body: { name: "2026-2027" },
      parseSuccess: parser,
    });
  });

  it("rejects a disallowed origin without forwarding the mutation", async () => {
    const originError = NextResponse.json<SafeApiError>(
      { detail: "Forbidden." },
      { status: 403 },
    );
    mockValidateMutationOrigin.mockReturnValueOnce(originError);
    const request = new Request(
      "http://localhost/api/academics/academic-years",
      { method: "POST" },
    );

    const result = await handleAcademicsMutation(
      request,
      "/api/academics/academic-years/",
      "POST",
      vi.fn(),
    );

    expect(result).toBe(originError);
    expect(mockRequestAcademicsMutationBackend).not.toHaveBeenCalled();
  });
});

describe("handleAcademicsDelete", () => {
  it("validates mutation origin before delegating to requestAcademicsDeleteBackend", async () => {
    const sentinelResponse = new Response(null, { status: 204 });
    mockRequestAcademicsDeleteBackend.mockResolvedValueOnce(sentinelResponse);

    const request = new Request(
      "http://localhost/api/academics/config/grade-levels/1",
      { method: "DELETE" },
    );
    const result = await handleAcademicsDelete(
      request,
      "/api/academics/config/grade-levels/1/",
    );

    expect(result).toBe(sentinelResponse);
    expect(mockValidateMutationOrigin).toHaveBeenCalledTimes(1);
    expect(mockValidateMutationOrigin).toHaveBeenCalledWith(request);
    expect(mockRequestAcademicsDeleteBackend).toHaveBeenCalledTimes(1);
    expect(mockRequestAcademicsDeleteBackend).toHaveBeenCalledWith(
      "/api/academics/config/grade-levels/1/",
    );
  });

  it("returns the origin error and never calls requestAcademicsDeleteBackend when origin validation fails", async () => {
    const originError = NextResponse.json<SafeApiError>(
      { detail: "Forbidden." },
      { status: 403 },
    );
    mockValidateMutationOrigin.mockReturnValueOnce(originError);

    const request = new Request(
      "http://localhost/api/academics/config/grade-levels/1",
      { method: "DELETE" },
    );
    const result = await handleAcademicsDelete(
      request,
      "/api/academics/config/grade-levels/1/",
    );

    expect(result).toBe(originError);
    expect(mockRequestAcademicsDeleteBackend).not.toHaveBeenCalled();
  });
});
