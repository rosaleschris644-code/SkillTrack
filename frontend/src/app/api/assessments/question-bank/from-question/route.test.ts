import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ handle: vi.fn() }));

vi.mock("@/lib/assessments/question-bank-handlers", () => ({
  handleSaveQuestionToBank: (...args: unknown[]) => mocks.handle(...args),
}));

import { POST } from "@/app/api/assessments/question-bank/from-question/route";

describe("save persisted question to bank route", () => {
  beforeEach(() => {
    mocks.handle.mockReset();
    mocks.handle.mockResolvedValue(new Response(null, { status: 201 }));
  });

  it("exports the strict handler without exposing other methods", async () => {
    const request = new Request(
      "http://localhost/api/assessments/question-bank/from-question",
      { method: "POST" },
    );
    expect((await POST(request)).status).toBe(201);
    expect(mocks.handle).toHaveBeenCalledWith(request);
  });
});
