import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  detail: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
}));

vi.mock("@/lib/assessments/question-bank-handlers", () => ({
  handleQuestionBankDetail: (...args: unknown[]) => mocks.detail(...args),
  handleQuestionBankUpdate: (...args: unknown[]) => mocks.update(...args),
  handleQuestionBankDelete: (...args: unknown[]) => mocks.remove(...args),
}));

import * as route from "@/app/api/assessments/question-bank/[itemId]/route";

const context = (itemId: string) => ({ params: Promise.resolve({ itemId }) });
const request = new Request("http://localhost/api/assessments/question-bank/7");

beforeEach(() => {
  mocks.detail.mockReset();
  mocks.update.mockReset();
  mocks.remove.mockReset();
  const response = new Response(null, { status: 200 });
  mocks.detail.mockResolvedValue(response);
  mocks.update.mockResolvedValue(response);
  mocks.remove.mockResolvedValue(response);
});

describe("Question Bank item route", () => {
  it("awaits and forwards a positive item id to each method", async () => {
    await route.GET(request, context("7"));
    await route.PATCH(request, context("7"));
    await route.DELETE(request, context("7"));
    expect(mocks.detail).toHaveBeenCalledWith(7);
    expect(mocks.update).toHaveBeenCalledWith(request, 7);
    expect(mocks.remove).toHaveBeenCalledWith(request, 7);
  });

  it.each(["0", "-1", "1.5", "true", "9007199254740992"])(
    "rejects invalid id %s without calling Django handlers",
    async (itemId) => {
      for (const response of [
        await route.GET(request, context(itemId)),
        await route.PATCH(request, context(itemId)),
        await route.DELETE(request, context(itemId)),
      ]) {
        expect(response.status).toBe(404);
        await expect(response.json()).resolves.toEqual({ detail: "Not found." });
      }
      expect(mocks.detail).not.toHaveBeenCalled();
      expect(mocks.update).not.toHaveBeenCalled();
      expect(mocks.remove).not.toHaveBeenCalled();
    },
  );
});
