import { describe, expect, it } from "vitest";
import { POST } from "./route";

describe("Notification read query validation", () => {
  it("does not silently drop unexpected query parameters", async () => {
    const response = await POST(new Request("https://skilltrack.test/api/notifications/1/read?recipient_id=2", { method: "POST" }),
      { params: Promise.resolve({ id: "1" }) });
    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
