import { describe, expect, it } from "vitest";

import {
  parseAccountSetupInvitationMutationErrors,
  parseAccountSetupInvitationRecord,
  parseAdminUserRecord,
} from "@/lib/accounts/types";

const ADMIN_USER = {
  id: 17,
  username: "teacher-one",
  role: "TEACHER",
  is_active: true,
  first_name: "Terry",
  last_name: "Teacher",
  email: "teacher@example.com",
} as const;

describe("Admin user email parsing", () => {
  it("requires a string email while accepting blank email", () => {
    expect(parseAdminUserRecord(ADMIN_USER)).toEqual(ADMIN_USER);
    expect(parseAdminUserRecord({ ...ADMIN_USER, email: "" })).toEqual({
      ...ADMIN_USER,
      email: "",
    });
    expect(
      parseAdminUserRecord({
        id: ADMIN_USER.id,
        username: ADMIN_USER.username,
        role: ADMIN_USER.role,
        is_active: ADMIN_USER.is_active,
        first_name: ADMIN_USER.first_name,
        last_name: ADMIN_USER.last_name,
      }),
    ).toBeNull();
    expect(parseAdminUserRecord({ ...ADMIN_USER, email: 42 })).toBeNull();
  });
});

describe("account setup invitation parsing", () => {
  const record = { expires_at: "2026-09-17T08:30:00.123456+08:00" };

  it("accepts only an exact timezone-aware expiry record", () => {
    expect(parseAccountSetupInvitationRecord(record)).toEqual(record);
    expect(parseAccountSetupInvitationRecord({})).toBeNull();
    expect(
      parseAccountSetupInvitationRecord({ expires_at: "2026-09-17" }),
    ).toBeNull();
    expect(
      parseAccountSetupInvitationRecord({
        expires_at: "2026-09-17T08:30:00",
      }),
    ).toBeNull();
    expect(
      parseAccountSetupInvitationRecord({
        expires_at: "2026-02-30T08:30:00Z",
      }),
    ).toBeNull();
  });

  it.each(["token", "token_digest", "setup_url", "username"])(
    "rejects unexpected success key %s",
    (key) => {
      expect(
        parseAccountSetupInvitationRecord({ ...record, [key]: "secret" }),
      ).toBeNull();
    },
  );

  it("allows only email and safe non-field invitation errors", () => {
    const fallback = "fallback";
    expect(
      parseAccountSetupInvitationMutationErrors(
        { email: ["Add a valid email address."] },
        fallback,
      ),
    ).toEqual({
      fieldErrors: { email: "Add a valid email address." },
      nonFieldError: null,
    });
    expect(
      parseAccountSetupInvitationMutationErrors(
        { token: ["must-not-cross"] },
        fallback,
      ),
    ).toEqual({ fieldErrors: {}, nonFieldError: fallback });
  });
});
