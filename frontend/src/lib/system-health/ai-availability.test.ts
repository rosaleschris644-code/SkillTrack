import { afterEach, describe, expect, it, vi } from "vitest";
import { parseAiAvailability } from "./ai-availability";
import { loadAiAvailability } from "./ai-availability-client";

const valid = { status: "ONLINE", checked_at: "2026-12-11T14:00:00.000001Z", valid_for_seconds: 120 };
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("Teacher AI availability contract", () => {
  it.each(["ONLINE", "LIMITED", "OFFLINE", "UNKNOWN"])("accepts %s metadata only", (status) => {
    expect(parseAiAvailability({ ...valid, status })).toEqual({ ...valid, status });
  });

  it.each([
    { status: "CHECKING" }, { provider: "fictional" }, { checked_at: "2026-02-30T15:00:00Z" },
    { checked_at: "2026-12-11T14:00:00" }, { valid_for_seconds: 0 }, { valid_for_seconds: 121 },
    { valid_for_seconds: 1.5 },
  ])("rejects unsupported metadata %j", (fields) => {
    expect(parseAiAvailability({ ...valid, ...fields })).toBeNull();
  });

  it("uses the same-origin no-store GET and rejects malformed or non-200 responses", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(Response.json(valid))
      .mockResolvedValueOnce(Response.json(valid, { status: 201 }))
      .mockResolvedValueOnce(Response.json({ ...valid, provider: "private" }))
      .mockResolvedValueOnce(new Response("{", { status: 200 }))
      .mockRejectedValueOnce(new Error("private diagnostics"));
    vi.stubGlobal("fetch", fetcher);
    const signal = new AbortController().signal;
    await expect(loadAiAvailability(signal)).resolves.toEqual(valid);
    for (let index = 0; index < 4; index++) await expect(loadAiAvailability(signal)).resolves.toBeNull();
    expect(fetcher).toHaveBeenNthCalledWith(1, "/api/system/ai-availability", {
      method: "GET", credentials: "same-origin", cache: "no-store", signal: expect.any(AbortSignal),
    });
  });

  it("rejects late data after timeout or caller abort", async () => {
    const timeout = new AbortController();
    const timer = vi.spyOn(AbortSignal, "timeout").mockReturnValue(timeout.signal);
    const fetcher = vi.fn(() => new Promise<Response>(resolve => {
      timeout.abort();
      resolve(Response.json(valid));
    }));
    vi.stubGlobal("fetch", fetcher);
    await expect(loadAiAvailability(new AbortController().signal)).resolves.toBeNull();
    expect(timer).toHaveBeenCalledWith(10_000);
    timer.mockRestore();
    const owner = new AbortController();
    owner.abort();
    expect(await loadAiAvailability(owner.signal)).toBeNull();
  });
});
