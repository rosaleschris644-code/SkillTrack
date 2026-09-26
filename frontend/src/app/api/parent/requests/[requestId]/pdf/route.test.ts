import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/parent-portal/backend", () => ({
  requestParentReportPdfBackend: vi.fn(),
}));

import { GET } from "@/app/api/parent/requests/[requestId]/pdf/route";
import { requestParentReportPdfBackend } from "@/lib/parent-portal/backend";

const mockRequestPdfBackend = vi.mocked(requestParentReportPdfBackend);
const PDF_BYTES_BUFFER = new TextEncoder().encode("%PDF-1.7").buffer;

beforeEach(() => {
  mockRequestPdfBackend.mockReset();
  mockRequestPdfBackend.mockResolvedValue(new Response(null, { status: 204 }));
});

describe("GET /api/parent/requests/[requestId]/pdf", () => {
  it("forwards the exact Django PDF path for a positive id", async () => {
    await GET(new Request("http://localhost/api/parent/requests/17/pdf"), {
      params: Promise.resolve({ requestId: "17" }),
    });

    expect(mockRequestPdfBackend).toHaveBeenCalledTimes(1);
    expect(mockRequestPdfBackend).toHaveBeenCalledWith(
      "/api/parent/requests/17/pdf/",
    );
  });

  it.each(["0", "-1", "1.5", "not-a-number", " 17"])(
    "returns a safe 404 for invalid id %s without contacting Django",
    async (requestId) => {
      const response = await GET(
        new Request(`http://localhost/api/parent/requests/${requestId}/pdf`),
        { params: Promise.resolve({ requestId }) },
      );

      expect(response.status).toBe(404);
      await expect(response.json()).resolves.toEqual({ detail: "Not found." });
      expect(mockRequestPdfBackend).not.toHaveBeenCalled();
    },
  );

  it("returns exactly what the binary backend helper resolves to", async () => {
    const sentinel = new Response(PDF_BYTES_BUFFER, {
      status: 200,
      headers: { "Content-Type": "application/pdf" },
    });
    mockRequestPdfBackend.mockResolvedValueOnce(sentinel);

    const result = await GET(
      new Request("http://localhost/api/parent/requests/17/pdf"),
      { params: Promise.resolve({ requestId: "17" }) },
    );

    expect(result).toBe(sentinel);
  });
});
