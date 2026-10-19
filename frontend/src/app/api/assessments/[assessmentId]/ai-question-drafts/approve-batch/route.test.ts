import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ readAuthCookies: vi.fn(), requestDjango: vi.fn(), clearAuthCookies: vi.fn(), replaceRefreshedCookies: vi.fn() }));
vi.mock("@/lib/auth/backend", () => ({ requestDjango: mocks.requestDjango }));
vi.mock("@/lib/auth/cookies", () => ({ readAuthCookies: mocks.readAuthCookies, clearAuthCookies: mocks.clearAuthCookies, replaceRefreshedCookies: mocks.replaceRefreshedCookies }));
import * as route from "./route";
const input = { operation_id: "11111111-1111-4111-8111-111111111111", drafts: [{
  draft_id: "draft-1", prompt: "Question?", points: 1, skill_id: 7,
  choices: ["A", "B", "C", "D"].map((text, i) => ({ text, is_correct: i === 0 })),
}] };
const output = { operation_id: input.operation_id, assessment_id: 4, questions: [{
  id: 12, question_type: "MCQ", prompt: "Question?", points: 1, position: 1, explanation: "",
  accepted_answer_groups: [], rubric_criteria: [], skills: [{ id: 7, name: "Cells", is_active: true }],
  choices: input.drafts[0].choices.map((c, i) => ({ id: 20 + i, position: i + 1, ...c })),
}] };
const backend = (data: unknown, status = 201) => ({ ok: status < 400, status, data });
const post = (body: unknown = input, id = "4", origin = "http://localhost") => route.POST(new Request("http://localhost/api/assessments/4/ai-question-drafts/approve-batch", {
  method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify(body),
}), { params: Promise.resolve({ assessmentId: id }) });
beforeEach(() => {
  vi.stubEnv("APP_ORIGIN", "http://localhost");
  vi.resetAllMocks();
  mocks.readAuthCookies.mockResolvedValue({ access: "test-access", refresh: "test-refresh" });
  mocks.clearAuthCookies.mockImplementation((response: Response) => response);
  mocks.replaceRefreshedCookies.mockImplementation((response: Response) => response);
});
describe("reviewed-question batch BFF", () => {
  it.each([200, 201])("preserves HTTP %s and exact correlated contract", async (status) => {
    mocks.requestDjango.mockResolvedValue(backend(output, status));
    const response = await post();
    expect(response.status).toBe(status);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual(output);
    expect(mocks.requestDjango).toHaveBeenCalledExactlyOnceWith("/api/assessments/4/ai-question-drafts/approve-batch/", { method: "POST", body: input, accessToken: "test-access" });
  });
  it.each(["0", "-1", "NaN", "9007199254740992"])("rejects unsafe ID %s", async (id) => {
    expect((await post(input, id)).status).toBe(404);
    expect(mocks.requestDjango).not.toHaveBeenCalled();
  });
  it("rejects origin and malformed outbound body before contacting Django", async () => {
    expect((await post(input, "4", "https://untrusted.example")).status).toBe(403);
    expect((await post({ ...input, drafts: [] })).status).toBe(400);
    expect((await post({ ...input, extra: true })).status).toBe(400);
    expect(mocks.requestDjango).not.toHaveBeenCalled();
  });
  it("requires session cookies", async () => {
    mocks.readAuthCookies.mockResolvedValue({});
    expect((await post()).status).toBe(401);
    expect(mocks.requestDjango).not.toHaveBeenCalled();
  });
  it.each([401, 403, 404, 503])("handles upstream HTTP %s safely", async (status) => {
    mocks.readAuthCookies.mockResolvedValue({ access: "test-access" });
    mocks.requestDjango.mockResolvedValue(backend({ detail: "private" }, status));
    const response = await post();
    expect(response.status).toBe(status);
    expect(JSON.stringify(await response.json())).not.toContain("private");
  });
  it("refreshes authentication without changing operation identity", async () => {
    mocks.requestDjango.mockResolvedValueOnce(backend({}, 401))
      .mockResolvedValueOnce(backend({ access: "new-access" }, 200)).mockResolvedValueOnce(backend(output, 200));
    expect((await post()).status).toBe(200);
    expect(mocks.requestDjango.mock.calls[2][1]).toMatchObject({ body: input, accessToken: "new-access" });
  });
  it.each([
    [400, "ai_batch.invalid_skill", "Select active Skills compatible with this assessment."],
    [409, "ai_batch.idempotency_conflict", "This operation UUID was already used for different question drafts."],
    [409, "ai_batch.conflict", "The batch conflicts with current assessment data. Refresh and try again."],
  ])("preserves safe domain HTTP %s %s", async (status, code, detail) => {
    mocks.requestDjango.mockResolvedValue(backend({ code, detail }, Number(status)));
    const response = await post();
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ code, detail });
  });
  it.each([null, { ...output, assessment_id: 5 }, { ...output, operation_id: "wrong" }, { ...output, secret: true }])("rejects malformed success %j", async (data) => {
    mocks.requestDjango.mockResolvedValue(backend(data));
    expect((await post()).status).toBe(502);
  });
  it("rejects unexpected success status and malicious upstream errors", async () => {
    mocks.requestDjango.mockResolvedValueOnce(backend(output, 202));
    expect((await post()).status).toBe(502);
    mocks.requestDjango.mockResolvedValueOnce(backend(JSON.parse('{"__proto__":{"code":"ai_batch.conflict"},"detail":"private","extra":true}'), 409));
    expect((await post()).status).toBe(502);
  });
  it("exports POST only; Next.js supplies unsupported-method 405", () => {
    expect(Object.keys(route)).toEqual(["POST"]);
  });
});
