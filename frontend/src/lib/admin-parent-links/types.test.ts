import { describe, expect, it } from "vitest";

import {
  parseAdminParentLearnerIdentity,
  parseAdminParentLearnerLink,
  parseAdminParentLearnerLinkDuplicate,
  parseAdminParentLearnerLinkFilterErrors,
  parseAdminParentLearnerLinkList,
  parseAdminParentLearnerLinkValidationErrors,
} from "@/lib/admin-parent-links/types";

const IDENTITY = {
  id: 10,
  username: "parent-one",
  first_name: "Pat",
  last_name: "One",
  email: "pat@example.com",
  is_active: true,
};

const LINK = {
  id: 1,
  parent: IDENTITY,
  student: { ...IDENTITY, id: 20, username: "learner-one" },
  is_verified: false,
  created_at: "2026-09-21T08:30:00.123456Z",
  updated_at: "2026-09-21T16:30:00+08:00",
};

const DUPLICATE = {
  code: "parent_student_link.already_exists",
  detail: "This parent and learner are already linked.",
};

describe("Admin Parent/Learner link parsers", () => {
  it("accepts the exact safe link and list shapes", () => {
    expect(parseAdminParentLearnerIdentity(IDENTITY)).toEqual(IDENTITY);
    expect(parseAdminParentLearnerLink(LINK)).toEqual(LINK);
    expect(parseAdminParentLearnerLinkList([LINK])).toEqual([LINK]);
    expect(parseAdminParentLearnerLinkList([])).toEqual([]);
  });

  it.each([
    { ...LINK, id: 0 },
    { ...LINK, id: -1 },
    { ...LINK, id: 1.5 },
    { ...LINK, parent: { ...IDENTITY, id: 0 } },
    { ...LINK, parent: { ...IDENTITY, role: "PARENT" } },
    { ...LINK, student: { ...IDENTITY, password: "hidden" } },
    { ...LINK, student: { ...IDENTITY, token: "hidden" } },
    { ...LINK, setup_url: "hidden" },
    { ...LINK, created_at: "2026-02-30T08:30:00Z" },
    { ...LINK, updated_at: "2026-09-21T25:30:00Z" },
    { ...LINK, updated_at: "not-a-timestamp" },
  ])("rejects malformed or extra link data: %#", (value) => {
    expect(parseAdminParentLearnerLink(value)).toBeNull();
    expect(parseAdminParentLearnerLinkList([value])).toBeNull();
  });

  it("caps list size and rejects malformed members", () => {
    expect(parseAdminParentLearnerLinkList({ results: [LINK] })).toBeNull();
    expect(parseAdminParentLearnerLinkList(Array(10001).fill(LINK))).toBeNull();
    expect(parseAdminParentLearnerLinkList([LINK, null])).toBeNull();
  });

  it("accepts only the exact duplicate code and detail", () => {
    expect(parseAdminParentLearnerLinkDuplicate(DUPLICATE)).toEqual(DUPLICATE);
    expect(parseAdminParentLearnerLinkDuplicate({ ...DUPLICATE, detail: "different" })).toBeNull();
    expect(parseAdminParentLearnerLinkDuplicate({ ...DUPLICATE, password: "hidden" })).toBeNull();
    expect(parseAdminParentLearnerLinkDuplicate({ code: "other", detail: DUPLICATE.detail })).toBeNull();
  });

  it("accepts only bounded mutation field errors", () => {
    expect(parseAdminParentLearnerLinkValidationErrors({ parent_id: ["Select a Parent."] })).toEqual({
      parent_id: ["Select a Parent."],
    });
    expect(parseAdminParentLearnerLinkValidationErrors({
      student_id: ["Select a Learner."],
      is_verified: ["Use true or false."],
      non_field_errors: ["Cannot save this link."],
    })).toEqual({
      student_id: ["Select a Learner."],
      is_verified: ["Use true or false."],
      non_field_errors: ["Cannot save this link."],
    });
    expect(parseAdminParentLearnerLinkValidationErrors({ verified: ["Use true or false."] })).toBeNull();
    expect(parseAdminParentLearnerLinkValidationErrors({ token: ["secret"] })).toBeNull();
    expect(parseAdminParentLearnerLinkValidationErrors({ parent_id: [{ nested: "unsafe" }] })).toBeNull();
    expect(parseAdminParentLearnerLinkValidationErrors({ parent_id: ["x".repeat(501)] })).toBeNull();
  });

  it("accepts only the exact bounded GET verified filter error", () => {
    expect(parseAdminParentLearnerLinkFilterErrors({ verified: ["Use true or false."] })).toEqual({
      verified: ["Use true or false."],
    });
    for (const value of [
      { parent_id: ["x"] },
      { student_id: ["x"] },
      { is_verified: ["x"] },
      { non_field_errors: ["x"] },
      { verified: ["x"], parent_id: ["x"] },
      { token: ["secret"] },
      { password: ["secret"] },
      { unknown: ["x"] },
      { verified: [{ token: "secret" }] },
      { verified: ["x".repeat(501)] },
    ]) {
      expect(parseAdminParentLearnerLinkFilterErrors(value)).toBeNull();
    }
  });
});
