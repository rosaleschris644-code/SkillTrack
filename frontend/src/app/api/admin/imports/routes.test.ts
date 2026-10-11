import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/accounts/backend", () => ({
  requestAccountsBackend: vi.fn(),
}));

import * as confirmRoute from "@/app/api/admin/imports/confirm/route";
import * as previewRoute from "@/app/api/admin/imports/preview/route";
import { requestAccountsBackend } from "@/lib/accounts/backend";

const mockRequestBackend = vi.mocked(requestAccountsBackend);

function requestWithForm(formData: FormData, path = "preview") {
  const request = new Request(
    `http://localhost:3000/api/admin/imports/${path}`,
    {
    method: "POST",
      headers: { "Content-Type": "multipart/form-data; boundary=test" },
      body: "test multipart body",
    },
  );
  vi.spyOn(request, "formData").mockResolvedValue(formData);
  return request;
}

function validForm(kind = "TEACHER") {
  const formData = new FormData();
  formData.set("kind", kind);
  formData.set("file", new File(["csv"], "users.csv", { type: "text/csv" }));
  if (kind === "STUDENT_ROSTER") {
    formData.set("section_id", "7");
    formData.set("start_date", "2030-06-01");
  }
  return formData;
}

beforeEach(() => {
  mockRequestBackend.mockReset();
  mockRequestBackend.mockResolvedValue(new Response(null, { status: 204 }));
});

describe("bulk import BFF routes", () => {
  it("forwards a fresh FormData body to each exact Django endpoint", async () => {
    const previewIncoming = validForm("STUDENT_ROSTER");
    const previewResponse = await previewRoute.POST(
      requestWithForm(previewIncoming),
    );
    expect(previewResponse.status).toBe(204);
    const previewRequest = mockRequestBackend.mock.calls[0][0];
    expect(previewRequest.path).toBe("/api/auth/admin/imports/preview/");
    expect(previewRequest.method).toBe("POST");
    expect(previewRequest.body).toBeInstanceOf(FormData);
    expect(previewRequest.body).not.toBe(previewIncoming);
    const previewBody = previewRequest.body as FormData;
    expect(previewBody.get("kind")).toBe("STUDENT_ROSTER");
    expect(previewBody.get("file")).toBeInstanceOf(File);
    expect(previewBody.get("section_id")).toBe("7");
    expect(previewBody.get("start_date")).toBe("2030-06-01");

    mockRequestBackend.mockClear();
    await confirmRoute.POST(requestWithForm(validForm(), "confirm"));
    const confirmRequest = mockRequestBackend.mock.calls[0][0];
    expect(confirmRequest.path).toBe("/api/auth/admin/imports/confirm/");
    expect(confirmRequest.body).toBeInstanceOf(FormData);
    expect(confirmRequest.passthroughErrorStatuses).toEqual(new Set([400, 409]));
    expect(confirmRequest.typedPassthroughErrorStatuses).toEqual(
      new Set([400, 409]),
    );
  });

  it.each([
    ["unknown field", () => {
      const form = validForm();
      form.set("password", "must-not-forward");
      return form;
    }],
    ["duplicate field", () => {
      const form = validForm();
      form.append("kind", "TEACHER");
      return form;
    }],
    ["missing file", () => {
      const form = validForm();
      form.delete("file");
      return form;
    }],
    ["non-File upload", () => {
      const form = validForm();
      form.set("file", "not-a-file");
      return form;
    }],
    ["invalid kind", () => validForm("ADMIN")],
  ])("rejects %s before authentication forwarding", async (_label, buildForm) => {
    const response = await previewRoute.POST(requestWithForm(buildForm()));
    expect(response.status).toBe(400);
    expect(mockRequestBackend).not.toHaveBeenCalled();
    expect(JSON.stringify(await response.json())).not.toContain(
      "must-not-forward",
    );
  });

  it("enforces student context requirements and non-student exclusion", async () => {
    const missingContext = validForm("STUDENT_ROSTER");
    missingContext.delete("section_id");
    const missingResponse = await previewRoute.POST(
      requestWithForm(missingContext),
    );
    expect(missingResponse.status).toBe(400);
    await expect(missingResponse.json()).resolves.toEqual({
      section_id: ["This field is required."],
    });

    const teacherContext = validForm();
    teacherContext.set("section_id", "7");
    const teacherResponse = await previewRoute.POST(
      requestWithForm(teacherContext),
    );
    expect(teacherResponse.status).toBe(400);
    expect(mockRequestBackend).not.toHaveBeenCalled();
  });

  it("requires explicit Parent attestation only for confirmation", async () => {
    const parent = validForm("PARENT_GUARDIAN");
    const missing = await confirmRoute.POST(requestWithForm(parent, "confirm"));
    expect(missing.status).toBe(400);
    await expect(missing.json()).resolves.toEqual({ verify_relationships: ["Confirm that you verified the Parent and learner relationships."] });
    expect(mockRequestBackend).not.toHaveBeenCalled();

    for (const malformed of ["false", "TRUE", "1"]) {
      const form = validForm("PARENT_GUARDIAN");
      form.set("verify_relationships", malformed);
      const response = await confirmRoute.POST(requestWithForm(form, "confirm"));
      expect(response.status).toBe(400);
      expect(mockRequestBackend).not.toHaveBeenCalled();
    }

    const attested = validForm("PARENT_GUARDIAN");
    attested.set("verify_relationships", "true");
    const response = await confirmRoute.POST(requestWithForm(attested, "confirm"));
    expect(response.status).toBe(204);
    const body = mockRequestBackend.mock.calls[0][0].body as FormData;
    expect([...body.keys()]).toEqual(["kind", "file", "verify_relationships"]);
    expect(body.get("verify_relationships")).toBe("true");

    mockRequestBackend.mockClear();
    expect((await previewRoute.POST(requestWithForm(attested))).status).toBe(400);
    const teacher = validForm();
    teacher.set("verify_relationships", "true");
    expect((await confirmRoute.POST(requestWithForm(teacher, "confirm"))).status).toBe(400);
    expect(mockRequestBackend).not.toHaveBeenCalled();
  });

  it("rejects oversized files and malformed multipart locally", async () => {
    const oversized = validForm();
    oversized.set(
      "file",
      new File([new Uint8Array(2 * 1024 * 1024 + 1)], "large.csv"),
    );
    const oversizedResponse = await previewRoute.POST(requestWithForm(oversized));
    expect(oversizedResponse.status).toBe(400);
    await expect(oversizedResponse.json()).resolves.toEqual({
      file: ["The upload must be 2 MiB or smaller."],
    });

    const malformedResponse = await previewRoute.POST(
      new Request("http://localhost:3000/api/admin/imports/preview", {
        method: "POST",
        headers: { "Content-Type": "multipart/form-data; boundary=broken" },
        body: "not multipart",
      }),
    );
    expect(malformedResponse.status).toBe(400);
    expect(mockRequestBackend).not.toHaveBeenCalled();
  });

  it("exports POST only", () => {
    for (const route of [previewRoute, confirmRoute]) {
      const exports = route as Record<string, unknown>;
      expect(exports.GET).toBeUndefined();
      expect(exports.PUT).toBeUndefined();
      expect(exports.PATCH).toBeUndefined();
      expect(exports.DELETE).toBeUndefined();
    }
  });
});
