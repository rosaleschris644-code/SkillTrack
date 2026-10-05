import { describe, expect, it } from "vitest";

import * as route from "@/app/api/assessments/question-bank/route";

describe("Question Bank collection route", () => {
  it("exports only GET and POST", () => {
    expect(typeof route.GET).toBe("function");
    expect(typeof route.POST).toBe("function");
    expect("PATCH" in route).toBe(false);
    expect("DELETE" in route).toBe(false);
  });
});
