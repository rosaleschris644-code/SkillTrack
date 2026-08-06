import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createCurriculumFramework,
  createCurriculumSubject,
  createGradeLevel,
  createSubject,
  updateCurriculumFramework,
  updateCurriculumSubject,
  updateGradeLevel,
  updateSubject,
} from "@/lib/academics/client";

const mockFetch = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", mockFetch);
});

afterEach(() => {
  mockFetch.mockReset();
  vi.unstubAllGlobals();
});

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const VALID_GRADE_LEVEL = {
  id: 1,
  name: "Level A",
  position: 1,
  is_active: true,
};

const VALID_FRAMEWORK = {
  id: 1,
  code: "FW-A",
  name: "Framework Alpha",
  is_active: true,
};

const VALID_SUBJECT = {
  id: 1,
  name: "Science",
  parent_subject: null,
  parent_subject_name: null,
  is_active: true,
};

const VALID_CURRICULUM_SUBJECT = {
  id: 1,
  framework: { id: 10, code: "FW-A", name: "Framework Alpha" },
  subject: { id: 20, name: "Science" },
  grade_level: { id: 30, name: "Level A", position: 1 },
  course_type: "CORE",
  track: null,
  cluster: "",
  is_active: true,
};

describe("createGradeLevel", () => {
  it("parses a successful 201 create response", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(201, VALID_GRADE_LEVEL));

    const result = await createGradeLevel(
      { name: "Level A", position: 1, is_active: true },
      new AbortController().signal,
    );

    expect(result).toEqual({
      ok: true,
      status: 201,
      data: VALID_GRADE_LEVEL,
    });
  });

  it("sends the correct method, path, and JSON body", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(201, VALID_GRADE_LEVEL));

    await createGradeLevel(
      { name: "Level A", position: 1, is_active: true },
      new AbortController().signal,
    );

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, options] = mockFetch.mock.calls[0];
    expect(url).toBe("/api/academics/config/grade-levels");
    expect(options.method).toBe("POST");
    expect(options.credentials).toBe("same-origin");
    expect(options.cache).toBe("no-store");
    expect(options.headers).toEqual({ "Content-Type": "application/json" });
    expect(JSON.parse(options.body)).toEqual({
      name: "Level A",
      position: 1,
      is_active: true,
    });
  });

  it("parses a structured 400 field-error response", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(400, { name: ["Enter a grade level name."] }),
    );

    const result = await createGradeLevel(
      { name: "", position: 1, is_active: true },
      new AbortController().signal,
    );

    expect(result).toEqual({
      ok: false,
      status: 400,
      fieldErrors: { name: "Enter a grade level name." },
      nonFieldError: null,
    });
  });

  it("handles a generic 500 response with a fallback message", async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(null, { status: 500 }),
    );

    const result = await createGradeLevel(
      { name: "Level A", position: 1, is_active: true },
      new AbortController().signal,
    );

    expect(result).toEqual({
      ok: false,
      status: 500,
      fieldErrors: {},
      nonFieldError: "We could not create the grade level. Please try again.",
    });
  });

  it("propagates a network failure rather than swallowing it", async () => {
    mockFetch.mockRejectedValueOnce(new TypeError("Failed to fetch"));

    await expect(
      createGradeLevel(
        { name: "Level A", position: 1, is_active: true },
        new AbortController().signal,
      ),
    ).rejects.toThrow("Failed to fetch");
  });
});

describe("updateGradeLevel", () => {
  it("parses a successful 200 patch response", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(200, { ...VALID_GRADE_LEVEL, is_active: false }),
    );

    const result = await updateGradeLevel(
      1,
      { is_active: false },
      new AbortController().signal,
    );

    expect(result).toEqual({
      ok: true,
      status: 200,
      data: { ...VALID_GRADE_LEVEL, is_active: false },
    });
  });

  it("sends PATCH to the record path with only the given fields", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, VALID_GRADE_LEVEL));

    await updateGradeLevel(1, { is_active: false }, new AbortController().signal);

    const [url, options] = mockFetch.mock.calls[0];
    expect(url).toBe("/api/academics/config/grade-levels/1");
    expect(options.method).toBe("PATCH");
    expect(JSON.parse(options.body)).toEqual({ is_active: false });
  });

  it("parses a non_field_errors response", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(400, {
        non_field_errors: ["A grade level with this position already exists."],
      }),
    );

    const result = await updateGradeLevel(
      1,
      { position: 2 },
      new AbortController().signal,
    );

    expect(result).toEqual({
      ok: false,
      status: 400,
      fieldErrors: {},
      nonFieldError: "A grade level with this position already exists.",
    });
  });
});

describe("createCurriculumFramework", () => {
  it("parses a successful 201 create response", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(201, VALID_FRAMEWORK));

    const result = await createCurriculumFramework(
      { code: "FW-A", name: "Framework Alpha", is_active: true },
      new AbortController().signal,
    );

    expect(result).toEqual({ ok: true, status: 201, data: VALID_FRAMEWORK });
  });

  it("sends the correct method, path, and JSON body", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(201, VALID_FRAMEWORK));

    await createCurriculumFramework(
      { code: "FW-A", name: "Framework Alpha", is_active: true },
      new AbortController().signal,
    );

    const [url, options] = mockFetch.mock.calls[0];
    expect(url).toBe("/api/academics/config/frameworks");
    expect(options.method).toBe("POST");
    expect(JSON.parse(options.body)).toEqual({
      code: "FW-A",
      name: "Framework Alpha",
      is_active: true,
    });
  });

  it("parses a structured 400 field-error response for code and name", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(400, {
        code: ["A framework with this code already exists."],
        name: ["Enter a framework name."],
      }),
    );

    const result = await createCurriculumFramework(
      { code: "FW-A", name: "", is_active: true },
      new AbortController().signal,
    );

    expect(result).toEqual({
      ok: false,
      status: 400,
      fieldErrors: {
        code: "A framework with this code already exists.",
        name: "Enter a framework name.",
      },
      nonFieldError: null,
    });
  });
});

describe("updateCurriculumFramework", () => {
  it("parses a successful 200 patch response", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(200, { ...VALID_FRAMEWORK, is_active: false }),
    );

    const result = await updateCurriculumFramework(
      1,
      { is_active: false },
      new AbortController().signal,
    );

    expect(result).toEqual({
      ok: true,
      status: 200,
      data: { ...VALID_FRAMEWORK, is_active: false },
    });
  });

  it("sends PATCH to the record path with only the given fields", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, VALID_FRAMEWORK));

    await updateCurriculumFramework(
      1,
      { is_active: false },
      new AbortController().signal,
    );

    const [url, options] = mockFetch.mock.calls[0];
    expect(url).toBe("/api/academics/config/frameworks/1");
    expect(options.method).toBe("PATCH");
    expect(JSON.parse(options.body)).toEqual({ is_active: false });
  });

  it("handles a generic 500 response with a fallback message", async () => {
    mockFetch.mockResolvedValueOnce(new Response(null, { status: 500 }));

    const result = await updateCurriculumFramework(
      1,
      { is_active: false },
      new AbortController().signal,
    );

    expect(result).toEqual({
      ok: false,
      status: 500,
      fieldErrors: {},
      nonFieldError: "We could not save the curriculum framework. Please try again.",
    });
  });

  it("propagates a network failure rather than swallowing it", async () => {
    mockFetch.mockRejectedValueOnce(new TypeError("Failed to fetch"));

    await expect(
      updateCurriculumFramework(
        1,
        { is_active: false },
        new AbortController().signal,
      ),
    ).rejects.toThrow("Failed to fetch");
  });
});

describe("createSubject", () => {
  it("parses a successful 201 create response", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(201, VALID_SUBJECT));

    const result = await createSubject(
      { name: "Science", parent_subject: null, is_active: true },
      new AbortController().signal,
    );

    expect(result).toEqual({ ok: true, status: 201, data: VALID_SUBJECT });
  });

  it("sends the correct method, path, and JSON body", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(201, VALID_SUBJECT));

    await createSubject(
      { name: "Science", parent_subject: null, is_active: true },
      new AbortController().signal,
    );

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, options] = mockFetch.mock.calls[0];
    expect(url).toBe("/api/academics/config/subjects");
    expect(options.method).toBe("POST");
    expect(options.credentials).toBe("same-origin");
    expect(options.cache).toBe("no-store");
    expect(options.headers).toEqual({ "Content-Type": "application/json" });
    expect(JSON.parse(options.body)).toEqual({
      name: "Science",
      parent_subject: null,
      is_active: true,
    });
  });

  it("forwards the AbortSignal to fetch", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(201, VALID_SUBJECT));
    const controller = new AbortController();

    await createSubject(
      { name: "Science", parent_subject: null, is_active: true },
      controller.signal,
    );

    const [, options] = mockFetch.mock.calls[0];
    expect(options.signal).toBe(controller.signal);
  });

  it("parses a structured 400 field-error response", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(400, {
        name: ["A subject with this name already exists."],
      }),
    );

    const result = await createSubject(
      { name: "Science", parent_subject: null, is_active: true },
      new AbortController().signal,
    );

    expect(result).toEqual({
      ok: false,
      status: 400,
      fieldErrors: { name: "A subject with this name already exists." },
      nonFieldError: null,
    });
  });

  it("handles a generic 500 response with a fallback message", async () => {
    mockFetch.mockResolvedValueOnce(new Response(null, { status: 500 }));

    const result = await createSubject(
      { name: "Science", parent_subject: null, is_active: true },
      new AbortController().signal,
    );

    expect(result).toEqual({
      ok: false,
      status: 500,
      fieldErrors: {},
      nonFieldError: "We could not create the subject. Please try again.",
    });
  });

  it("propagates a network failure rather than swallowing it", async () => {
    mockFetch.mockRejectedValueOnce(new TypeError("Failed to fetch"));

    await expect(
      createSubject(
        { name: "Science", parent_subject: null, is_active: true },
        new AbortController().signal,
      ),
    ).rejects.toThrow("Failed to fetch");
  });
});

describe("updateSubject", () => {
  it("parses a successful 200 patch response", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(200, { ...VALID_SUBJECT, is_active: false }),
    );

    const result = await updateSubject(
      1,
      { is_active: false },
      new AbortController().signal,
    );

    expect(result).toEqual({
      ok: true,
      status: 200,
      data: { ...VALID_SUBJECT, is_active: false },
    });
  });

  it("sends PATCH to the record path with only the given fields", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, VALID_SUBJECT));

    await updateSubject(1, { parent_subject: null }, new AbortController().signal);

    const [url, options] = mockFetch.mock.calls[0];
    expect(url).toBe("/api/academics/config/subjects/1");
    expect(options.method).toBe("PATCH");
    expect(JSON.parse(options.body)).toEqual({ parent_subject: null });
  });

  it("parses a self-parent field error on parent_subject", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(400, {
        parent_subject: ["A subject cannot be its own parent."],
      }),
    );

    const result = await updateSubject(
      1,
      { parent_subject: 1 },
      new AbortController().signal,
    );

    expect(result).toEqual({
      ok: false,
      status: 400,
      fieldErrors: { parent_subject: "A subject cannot be its own parent." },
      nonFieldError: null,
    });
  });

  it("handles a generic 500 response with a fallback message", async () => {
    mockFetch.mockResolvedValueOnce(new Response(null, { status: 500 }));

    const result = await updateSubject(
      1,
      { is_active: false },
      new AbortController().signal,
    );

    expect(result).toEqual({
      ok: false,
      status: 500,
      fieldErrors: {},
      nonFieldError: "We could not save the subject. Please try again.",
    });
  });

  it("propagates a network failure rather than swallowing it", async () => {
    mockFetch.mockRejectedValueOnce(new TypeError("Failed to fetch"));

    await expect(
      updateSubject(1, { is_active: false }, new AbortController().signal),
    ).rejects.toThrow("Failed to fetch");
  });
});

describe("createCurriculumSubject", () => {
  const CREATE_INPUT = {
    framework: 10,
    subject: 20,
    grade_level: 30,
    course_type: "CORE",
    track: null,
    cluster: "",
    is_active: true,
  };

  it("parses a successful 201 create response", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(201, VALID_CURRICULUM_SUBJECT),
    );

    const result = await createCurriculumSubject(
      CREATE_INPUT,
      new AbortController().signal,
    );

    expect(result).toEqual({
      ok: true,
      status: 201,
      data: VALID_CURRICULUM_SUBJECT,
    });
  });

  it("sends the correct method, path, and JSON body", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(201, VALID_CURRICULUM_SUBJECT),
    );

    await createCurriculumSubject(CREATE_INPUT, new AbortController().signal);

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, options] = mockFetch.mock.calls[0];
    expect(url).toBe("/api/academics/config/curriculum-subjects");
    expect(options.method).toBe("POST");
    expect(options.credentials).toBe("same-origin");
    expect(options.cache).toBe("no-store");
    expect(options.headers).toEqual({ "Content-Type": "application/json" });
    expect(JSON.parse(options.body)).toEqual(CREATE_INPUT);
  });

  it("forwards the AbortSignal to fetch", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(201, VALID_CURRICULUM_SUBJECT),
    );
    const controller = new AbortController();

    await createCurriculumSubject(CREATE_INPUT, controller.signal);

    const [, options] = mockFetch.mock.calls[0];
    expect(options.signal).toBe(controller.signal);
  });

  it("parses a structured 400 field-error response", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(400, {
        framework: ["This field is required."],
      }),
    );

    const result = await createCurriculumSubject(
      CREATE_INPUT,
      new AbortController().signal,
    );

    expect(result).toEqual({
      ok: false,
      status: 400,
      fieldErrors: { framework: "This field is required." },
      nonFieldError: null,
    });
  });

  it("parses a composite-uniqueness non_field_errors response", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(400, {
        non_field_errors: [
          "The fields framework, subject, grade_level must make a unique set.",
        ],
      }),
    );

    const result = await createCurriculumSubject(
      CREATE_INPUT,
      new AbortController().signal,
    );

    expect(result).toEqual({
      ok: false,
      status: 400,
      fieldErrors: {},
      nonFieldError:
        "The fields framework, subject, grade_level must make a unique set.",
    });
  });

  it("handles a generic 500 response with a fallback message", async () => {
    mockFetch.mockResolvedValueOnce(new Response(null, { status: 500 }));

    const result = await createCurriculumSubject(
      CREATE_INPUT,
      new AbortController().signal,
    );

    expect(result).toEqual({
      ok: false,
      status: 500,
      fieldErrors: {},
      nonFieldError:
        "We could not create the curriculum offering. Please try again.",
    });
  });

  it("propagates a network failure rather than swallowing it", async () => {
    mockFetch.mockRejectedValueOnce(new TypeError("Failed to fetch"));

    await expect(
      createCurriculumSubject(CREATE_INPUT, new AbortController().signal),
    ).rejects.toThrow("Failed to fetch");
  });
});

describe("updateCurriculumSubject", () => {
  it("parses a successful 200 patch response", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(200, { ...VALID_CURRICULUM_SUBJECT, is_active: false }),
    );

    const result = await updateCurriculumSubject(
      1,
      { is_active: false },
      new AbortController().signal,
    );

    expect(result).toEqual({
      ok: true,
      status: 200,
      data: { ...VALID_CURRICULUM_SUBJECT, is_active: false },
    });
  });

  it("sends PATCH to the record path with only the given fields", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, VALID_CURRICULUM_SUBJECT));

    await updateCurriculumSubject(
      1,
      { course_type: "ACADEMIC_ELECTIVE", track: "ACADEMIC", cluster: "STEM" },
      new AbortController().signal,
    );

    const [url, options] = mockFetch.mock.calls[0];
    expect(url).toBe("/api/academics/config/curriculum-subjects/1");
    expect(options.method).toBe("PATCH");
    expect(JSON.parse(options.body)).toEqual({
      course_type: "ACADEMIC_ELECTIVE",
      track: "ACADEMIC",
      cluster: "STEM",
    });
  });

  it("forwards the AbortSignal to fetch", async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(200, VALID_CURRICULUM_SUBJECT));
    const controller = new AbortController();

    await updateCurriculumSubject(1, { is_active: false }, controller.signal);

    const [, options] = mockFetch.mock.calls[0];
    expect(options.signal).toBe(controller.signal);
  });

  it("parses a composite-uniqueness non_field_errors response on edit", async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse(400, {
        non_field_errors: [
          "The fields framework, subject, grade_level must make a unique set.",
        ],
      }),
    );

    const result = await updateCurriculumSubject(
      1,
      { grade_level: 31 },
      new AbortController().signal,
    );

    expect(result).toEqual({
      ok: false,
      status: 400,
      fieldErrors: {},
      nonFieldError:
        "The fields framework, subject, grade_level must make a unique set.",
    });
  });

  it("handles a generic 500 response with a fallback message", async () => {
    mockFetch.mockResolvedValueOnce(new Response(null, { status: 500 }));

    const result = await updateCurriculumSubject(
      1,
      { is_active: false },
      new AbortController().signal,
    );

    expect(result).toEqual({
      ok: false,
      status: 500,
      fieldErrors: {},
      nonFieldError:
        "We could not save the curriculum offering. Please try again.",
    });
  });

  it("propagates a network failure rather than swallowing it", async () => {
    mockFetch.mockRejectedValueOnce(new TypeError("Failed to fetch"));

    await expect(
      updateCurriculumSubject(1, { is_active: false }, new AbortController().signal),
    ).rejects.toThrow("Failed to fetch");
  });
});
