import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ cookies: vi.fn(), django: vi.fn() }));
vi.mock("@/lib/auth/cookies", () => ({ readAuthCookies: mocks.cookies, clearAuthCookies: (r: Response) => r, replaceRefreshedCookies: (r: Response) => r }));
vi.mock("@/lib/auth/backend", () => ({ requestDjango: mocks.django }));
import { GET } from "./route";
const request = new Request("http://localhost:3000/api/assessments/assigned/4/answer-review");
const context = { params: Promise.resolve({ assignmentId: "4" }) };
const unavailable = { assignment_id: 4, submission_id: null, available: false, questions: [] };
beforeEach(() => { vi.clearAllMocks(); mocks.cookies.mockResolvedValue({ access: "synthetic" }); });
describe("Answer review BFF", () => {
  it("requires authentication and validates path IDs", async () => {
    expect((await GET(request, { params: Promise.resolve({ assignmentId: "0" }) })).status).toBe(404);
    mocks.cookies.mockResolvedValue({});
    expect((await GET(request, context)).status).toBe(401);
    expect(mocks.django).not.toHaveBeenCalled();
  });
  it("uses authenticated no-store GET and the exact assignment", async () => {
    mocks.django.mockResolvedValue({ ok: true, status: 200, data: unavailable });
    const response = await GET(request, context);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual(unavailable);
    expect(mocks.django).toHaveBeenCalledWith("/api/assessments/assigned/4/answer-review/", expect.objectContaining({ method: "GET", accessToken: "synthetic" }));
  });
  it("rejects mismatched, unrecognized and forbidden key payloads", async () => {
    for (const data of [{ ...unavailable, assignment_id: 5 }, { ...unavailable, token: "private" }, { ...unavailable, questions: [{ correct: ["private"] }] }]) {
      mocks.django.mockResolvedValue({ ok: true, status: 200, data });
      const response = await GET(request, context);
      expect(response.status).toBe(502);
      expect(JSON.stringify(await response.json())).not.toContain("private");
    }
  });
  it("preserves denial without forwarding backend diagnostics", async () => {
    mocks.django.mockResolvedValue({ ok: false, status: 403, data: { detail: "private" } });
    const response = await GET(request, context);
    expect(response.status).toBe(403);
    expect(JSON.stringify(await response.json())).not.toContain("private");
  });
});
