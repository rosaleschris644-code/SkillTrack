import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ handle: vi.fn() }));

vi.mock("@/lib/assessments/question-bank-handlers", () => ({
  handleAddQuestionFromBank: (...args: unknown[]) => mocks.handle(...args),
}));

import { POST } from "@/app/api/assessments/[assessmentId]/questions/from-bank/route";

const request = new Request(
  "http://localhost/api/assessments/4/questions/from-bank",
  { method: "POST", body: JSON.stringify({ bank_item_id: 7 }) },
);

beforeEach(() => {
  mocks.handle.mockReset();
  mocks.handle.mockResolvedValue(Response.json({ id: 11 }, { status: 201 }));
});

describe("add question from bank route", () => {
  it("forwards a strict positive assessment id", async () => {
    const response = await POST(request, { params: Promise.resolve({ assessmentId: "4" }) });
    expect(response.status).toBe(201);
    expect(mocks.handle).toHaveBeenCalledWith(request, 4);
  });

  it.each(["0", "-1", "1.5", "true", "9007199254740992"])(
    "rejects invalid assessment id %s before forwarding",
    async (assessmentId) => {
      const response = await POST(request, { params: Promise.resolve({ assessmentId }) });
      expect(response.status).toBe(404);
      expect(mocks.handle).not.toHaveBeenCalled();
    },
  );
});
