import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/academics/handlers", () => ({
  handleAcademicsGet: vi.fn(),
}));

import * as route from "@/app/api/academics/admin-dashboard-summary/route";
import { handleAcademicsGet } from "@/lib/academics/handlers";
import { parseAdminDashboardSummary } from "@/lib/academics/types";

const mockHandleGet = vi.mocked(handleAcademicsGet);

beforeEach(() => {
  mockHandleGet.mockReset();
});

describe("Admin dashboard summary BFF route", () => {
  it("forwards the exact backend path with the strict parser", async () => {
    const sentinel = new Response(null, { status: 200 });
    mockHandleGet.mockResolvedValueOnce(sentinel);

    await expect(route.GET()).resolves.toBe(sentinel);
    expect(mockHandleGet).toHaveBeenCalledOnce();
    expect(mockHandleGet).toHaveBeenCalledWith(
      "/api/academics/admin-dashboard-summary/",
      parseAdminDashboardSummary,
    );
  });

  it("exposes no mutation handler", () => {
    expect((route as Record<string, unknown>).POST).toBeUndefined();
    expect((route as Record<string, unknown>).PUT).toBeUndefined();
    expect((route as Record<string, unknown>).PATCH).toBeUndefined();
    expect((route as Record<string, unknown>).DELETE).toBeUndefined();
  });
});
