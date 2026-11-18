import { describe, expect, it } from "vitest";

import {
  parseDocumentQuestionDraftApiError,
  parseDocumentQuestionDraftGenerateResult,
  parseAiQuestionDraftGenerateResult,
} from "@/lib/assessments/types";

const expected = { skillId: 7, difficulty: "medium" as const, count: 1 as const };

const validDraft = {
  draft_id: "7df57d7c-78f1-4df6-bb75-e30362523be2",
  prompt: "Which process moves tectonic plates?",
  points: 1,
  explanation: "Mantle convection contributes to plate movement.",
  difficulty: "medium",
  skill: { id: 7, code: "PLATE_TECTONICS", name: "Plate tectonics" },
  choices: [
    { text: "Mantle convection", is_correct: true },
    { text: "Condensation", is_correct: false },
    { text: "Photosynthesis", is_correct: false },
    { text: "Evaporation", is_correct: false },
  ],
};

const validResult = {
  source: "GEMINI",
  fallback_reason: null,
  drafts: [validDraft],
};

describe("document question draft contracts", () => {
  it.each(["GEMINI", "GROQ", "CEREBRAS", "CLOUDFLARE"])("accepts truthful %s sources for topic and document drafts", (source) => {
    const value = { ...validResult, source };
    expect(parseAiQuestionDraftGenerateResult(value)).toEqual(value);
    expect(parseDocumentQuestionDraftGenerateResult(value, expected)).toEqual(value);
  });

  it.each(["UNKNOWN", "groq", null, {}, ["GEMINI"]])("rejects malformed or unknown source %j", (source) => {
    expect(parseAiQuestionDraftGenerateResult({ ...validResult, source })).toBeNull();
    expect(parseDocumentQuestionDraftGenerateResult({ ...validResult, source }, expected)).toBeNull();
  });

  it("rejects inherited source fields and false fallback claims", () => {
    const inherited = Object.assign(Object.create({ source: "GROQ" }), {
      fallback_reason: null, drafts: [validDraft], extra: true,
    });
    expect(parseAiQuestionDraftGenerateResult(inherited)).toBeNull();
    expect(parseAiQuestionDraftGenerateResult({ ...validResult, source: "CEREBRAS", fallback_reason: "provider_failed" })).toBeNull();
    const template = { ...validResult, source: "RULE_BASED", fallback_reason: "provider_request_failed" };
    expect(parseAiQuestionDraftGenerateResult(template)).toEqual(template);
    expect(parseDocumentQuestionDraftGenerateResult(template, expected)).toBeNull();
  });
  it("accepts the exact grounded Gemini response", () => {
    expect(parseDocumentQuestionDraftGenerateResult(validResult, expected)).toEqual(
      validResult,
    );
  });

  it.each([
    ["missing key", { source: "GEMINI", fallback_reason: null }],
    ["extra key", { ...validResult, source_text: "private" }],
    ["wrong source", { ...validResult, source: "RULE_BASED" }],
    ["fallback", { ...validResult, fallback_reason: "provider_failed" }],
    [
      "malformed UUID",
      { ...validResult, drafts: [{ ...validDraft, draft_id: "temporary-1" }] },
    ],
    ["wrong count", { ...validResult, drafts: [] }],
    [
      "wrong skill",
      {
        ...validResult,
        drafts: [{ ...validDraft, skill: { ...validDraft.skill, id: 8 } }],
      },
    ],
    [
      "wrong difficulty",
      { ...validResult, drafts: [{ ...validDraft, difficulty: "hard" }] },
    ],
    [
      "duplicate choices",
      {
        ...validResult,
        drafts: [
          {
            ...validDraft,
            choices: [
              validDraft.choices[0],
              { text: "mantle convection", is_correct: false },
              validDraft.choices[2],
              validDraft.choices[3],
            ],
          },
        ],
      },
    ],
    [
      "invalid correct-answer count",
      {
        ...validResult,
        drafts: [
          {
            ...validDraft,
            choices: validDraft.choices.map((choice) => ({
              ...choice,
              is_correct: false,
            })),
          },
        ],
      },
    ],
  ])("rejects %s in a document-generation success", (_label, value) => {
    expect(parseDocumentQuestionDraftGenerateResult(value, expected)).toBeNull();
  });

  it.each([
    [400, "document_generation.invalid_request", "The document generation request is invalid."],
    [400, "document.invalid_file", "Upload one valid DOCX or PDF file."],
    [400, "document.invalid_file", "The uploaded file does not match the selected document type."],
    [400, "document.unsupported_type", "This document type is not supported."],
    [400, "document.too_large", "The document must be 4 MiB or smaller."],
    [400, "document.malformed", "The document could not be read."],
    [400, "document.encrypted", "Encrypted or password-protected documents are not supported."],
    [400, "document.page_limit_exceeded", "PDF documents may contain at most 100 pages."],
    [400, "document.no_extractable_text", "Upload a document containing readable text."],
    [400, "document.extracted_text_too_large", "The document contains too much extracted text."],
    [400, "document.unsafe_container", "The document contains an unsupported or unsafe package."],
    [400, "ai_draft.invalid_skill", "Select an active skill."],
    [400, "ai_draft.incompatible_skill", "Select a Skill linked to this assessment's Curriculum Offering."],
    [400, "ai_draft.invalid_difficulty", "Select easy, medium, or hard difficulty."],
    [400, "ai_draft.invalid_count", "Select a draft count from 1 to 3."],
    [502, "document_generation.invalid_response", "The question generator returned an invalid response. Please try again."],
    [503, "ai_draft.generation_unavailable", "Question generation is temporarily unavailable. Please try again."],
  ])("accepts the bounded HTTP %i error %s", (status, code, detail) => {
    expect(parseDocumentQuestionDraftApiError({ code, detail }, status)).toEqual({
      code,
      detail,
    });
  });

  it("rejects unknown, overexposed, status-mismatched, and altered errors", () => {
    expect(
      parseDocumentQuestionDraftApiError(
        { code: "document.private", detail: "parser internals" },
        400,
      ),
    ).toBeNull();
    expect(
      parseDocumentQuestionDraftApiError(
        {
          code: "document.malformed",
          detail: "The document could not be read.",
          traceback: "private",
        },
        400,
      ),
    ).toBeNull();
    expect(
      parseDocumentQuestionDraftApiError(
        {
          code: "document_generation.invalid_response",
          detail: "The question generator returned an invalid response. Please try again.",
        },
        400,
      ),
    ).toBeNull();
    expect(
      parseDocumentQuestionDraftApiError(
        { code: "document.malformed", detail: "ZIP parser failed" },
        400,
      ),
    ).toBeNull();
  });
});
