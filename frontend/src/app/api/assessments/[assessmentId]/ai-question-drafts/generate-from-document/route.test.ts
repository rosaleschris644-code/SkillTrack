import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/assessments/backend", () => ({
  requestAssessmentBackend: vi.fn(),
}));
vi.mock("@/lib/auth/config", () => ({
  getAppOrigin: () => "http://localhost:3000",
}));

import * as route from "@/app/api/assessments/[assessmentId]/ai-question-drafts/generate-from-document/route";
import { requestAssessmentBackend } from "@/lib/assessments/backend";

const mockBackend = vi.mocked(requestAssessmentBackend);

function upload(
  name = "lesson.docx",
  type = "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  contents: BlobPart = "document",
) {
  return new File([contents], name, { type });
}

function validForm(file = upload()) {
  const form = new FormData();
  form.set("file", file);
  form.set("skill_id", "7");
  form.set("difficulty", "medium");
  form.set("count", "1");
  return form;
}

function requestWithForm(
  form: FormData,
  options: { origin?: string; contentType?: string; url?: string } = {},
) {
  const request = new Request(
    options.url ??
      "http://localhost:3000/api/assessments/12/ai-question-drafts/generate-from-document",
    {
      method: "POST",
      headers: {
        "Content-Type":
          options.contentType ?? "multipart/form-data; boundary=test",
        Origin: options.origin ?? "http://localhost:3000",
      },
      body: "test multipart body",
    },
  );
  vi.spyOn(request, "formData").mockResolvedValue(form);
  return request;
}

async function post(request: Request, assessmentId = "12") {
  return route.POST(request, {
    params: Promise.resolve({ assessmentId }),
  });
}

async function expectEquivalentFile(actual: File, expected: File) {
  expect(actual.name).toBe(expected.name);
  expect(actual.type).toBe(expected.type);
  expect(actual.size).toBe(expected.size);
  expect(Array.from(new Uint8Array(await actual.arrayBuffer()))).toEqual(
    Array.from(new Uint8Array(await expected.arrayBuffer())),
  );
}

beforeEach(() => {
  mockBackend.mockReset();
  mockBackend.mockResolvedValue(new Response(null, { status: 204 }));
});

describe("document question draft BFF route", () => {
  it.each([
    [upload(), "lesson.docx"],
    [upload("LESSON.PDF", "application/pdf"), "LESSON.PDF"],
  ])("accepts and rebuilds one same-origin upload: %s", async (file) => {
    const incoming = validForm(file);
    const response = await post(
      requestWithForm(incoming, {
        url: "http://localhost:3000/api/assessments/12/ai-question-drafts/generate-from-document?subject=private",
      }),
    );

    expect(response.status).toBe(204);
    expect(mockBackend).toHaveBeenCalledTimes(1);
    const forwarded = mockBackend.mock.calls[0][0];
    expect(forwarded.path).toBe(
      "/api/assessments/12/ai-question-drafts/generate-from-document/",
    );
    expect(forwarded.method).toBe("POST");
    expect(forwarded.body).toBeInstanceOf(FormData);
    expect(forwarded.body).not.toBe(incoming);
    const body = forwarded.body as FormData;
    expect(Array.from(body.keys())).toEqual([
      "file",
      "skill_id",
      "difficulty",
      "count",
    ]);
    await expectEquivalentFile(body.get("file") as File, file);
    expect(body.get("skill_id")).toBe("7");
    expect(body.get("difficulty")).toBe("medium");
    expect(body.get("count")).toBe("1");
  });

  it("rejects cross-origin requests before parsing or forwarding", async () => {
    const request = requestWithForm(validForm(), {
      origin: "https://attacker.example",
    });
    const formData = vi.mocked(request.formData);

    const response = await post(request);

    expect(response.status).toBe(403);
    expect(formData).not.toHaveBeenCalled();
    expect(mockBackend).not.toHaveBeenCalled();
  });

  it.each(["0", "-1", "1.5", "9007199254740992", "bad"])(
    "rejects invalid assessment ID %s before forwarding",
    async (assessmentId) => {
      const response = await post(requestWithForm(validForm()), assessmentId);
      expect(response.status).toBe(404);
      expect(mockBackend).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["missing file", () => {
      const form = validForm();
      form.delete("file");
      return form;
    }],
    ["empty file", () => validForm(upload("empty.docx", undefined, ""))],
    ["duplicate file", () => {
      const form = validForm();
      form.append("file", upload("second.docx"));
      return form;
    }],
    ["non-File upload", () => {
      const form = validForm();
      form.set("file", "not-a-file");
      return form;
    }],
    ["unknown field", () => {
      const form = validForm();
      form.set("grade", "Grade 8");
      return form;
    }],
    ["wrong extension", () => validForm(upload("lesson.txt"))],
    ["wrong MIME", () => validForm(upload("lesson.docx", "text/plain"))],
  ])("rejects %s without forwarding", async (_label, buildForm) => {
    const response = await post(requestWithForm(buildForm()));
    expect(response.status).toBe(400);
    expect(mockBackend).not.toHaveBeenCalled();
  });

  it("rejects oversized files without forwarding", async () => {
    const response = await post(
      requestWithForm(
        validForm(
          upload(
            "large.pdf",
            "application/pdf",
            new Uint8Array(4 * 1024 * 1024 + 1),
          ),
        ),
      ),
    );
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      code: "document.too_large",
      detail: "The document must be 4 MiB or smaller.",
    });
    expect(mockBackend).not.toHaveBeenCalled();
  });

  it.each(["skill_id", "difficulty", "count"])(
    "rejects missing scalar %s",
    async (field) => {
      const form = validForm();
      form.delete(field);
      expect((await post(requestWithForm(form))).status).toBe(400);
      expect(mockBackend).not.toHaveBeenCalled();
    },
  );

  it.each(["skill_id", "difficulty", "count"])(
    "rejects duplicate scalar %s",
    async (field) => {
      const form = validForm();
      form.append(field, "1");
      expect((await post(requestWithForm(form))).status).toBe(400);
      expect(mockBackend).not.toHaveBeenCalled();
    },
  );

  it.each(["0", "-1", "1.5", "1e0", "+1", " 1 ", "true", "9007199254740992"])(
    "rejects malformed skill ID %s",
    async (skillId) => {
      const form = validForm();
      form.set("skill_id", skillId);
      expect((await post(requestWithForm(form))).status).toBe(400);
      expect(mockBackend).not.toHaveBeenCalled();
    },
  );

  it.each(["0", "4", "-1", "1.5", "1e0", "+1", " 1 ", "true"])(
    "rejects malformed count %s",
    async (count) => {
      const form = validForm();
      form.set("count", count);
      expect((await post(requestWithForm(form))).status).toBe(400);
      expect(mockBackend).not.toHaveBeenCalled();
    },
  );

  it("accepts all difficulty values and count bounds", async () => {
    for (const difficulty of ["easy", "medium", "hard"]) {
      for (const count of ["1", "3"]) {
        const form = validForm();
        form.set("difficulty", difficulty);
        form.set("count", count);
        expect((await post(requestWithForm(form))).status).toBe(204);
      }
    }
    expect(mockBackend).toHaveBeenCalledTimes(6);
  });

  it("rejects invalid difficulty, content type, and malformed multipart", async () => {
    const difficulty = validForm();
    difficulty.set("difficulty", "MEDIUM");
    expect((await post(requestWithForm(difficulty))).status).toBe(400);

    expect(
      (
        await post(
          requestWithForm(validForm(), { contentType: "application/json" }),
        )
      ).status,
    ).toBe(400);

    const malformed = requestWithForm(validForm());
    vi.mocked(malformed.formData).mockRejectedValueOnce(new Error("bad body"));
    expect((await post(malformed)).status).toBe(400);
    expect(mockBackend).not.toHaveBeenCalled();
  });

  it("configures strict success and known-error parsing", async () => {
    await post(requestWithForm(validForm()));
    const forwarded = mockBackend.mock.calls[0][0];
    expect(forwarded.expectedSuccessStatuses).toEqual(new Set([200]));
    expect(forwarded.passthroughErrorStatuses).toEqual(
      new Set([400, 409, 429, 502, 503]),
    );
    expect(forwarded.typedPassthroughErrorStatuses).toEqual(
      new Set([400, 409, 429, 502, 503]),
    );

    expect(
      forwarded.parseSuccess?.({
        source: "GEMINI",
        fallback_reason: null,
        drafts: [
          {
            draft_id: "7df57d7c-78f1-4df6-bb75-e30362523be2",
            prompt: "Question",
            points: 1,
            explanation: "Explanation",
            difficulty: "medium",
            skill: { id: 7, code: "SKILL", name: "Skill" },
            choices: [
              { text: "A", is_correct: true },
              { text: "B", is_correct: false },
              { text: "C", is_correct: false },
              { text: "D", is_correct: false },
            ],
          },
        ],
      }),
    ).not.toBeNull();
  });

  it("exports POST only", () => {
    const exports = route as Record<string, unknown>;
    expect(exports.GET).toBeUndefined();
    expect(exports.PUT).toBeUndefined();
    expect(exports.PATCH).toBeUndefined();
    expect(exports.DELETE).toBeUndefined();
  });
});
