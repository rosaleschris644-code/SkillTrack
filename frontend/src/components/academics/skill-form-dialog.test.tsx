import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/lib/academics/client", () => ({
  createSkillConfig: vi.fn(),
  loadCurriculumSubjectList: vi.fn(),
  updateSkillConfig: vi.fn(),
}));

import { SkillFormDialog } from "@/components/academics/skill-form-dialog";
import {
  createSkillConfig,
  loadCurriculumSubjectList,
  updateSkillConfig,
} from "@/lib/academics/client";
import type {
  CurriculumSubjectRecord,
  SkillConfigRecord,
} from "@/lib/academics/types";

const mockCreate = vi.mocked(createSkillConfig);
const mockLoadOfferings = vi.mocked(loadCurriculumSubjectList);
const mockUpdate = vi.mocked(updateSkillConfig);

const ACTIVE_OFFERING: CurriculumSubjectRecord = {
  id: 12,
  framework: { id: 1, code: "K12", name: "K to 12" },
  subject: { id: 2, name: "Science" },
  grade_level: { id: 3, name: "Grade 7", position: 7 },
  course_type: "CORE",
  track: null,
  cluster: "",
  is_active: true,
};
const HISTORICAL_OFFERING: CurriculumSubjectRecord = {
  ...ACTIVE_OFFERING,
  id: 18,
  framework: { id: 4, code: "OLD", name: "Previous Framework" },
  subject: { id: 5, name: "Earth Science" },
  is_active: false,
};
const SKILL: SkillConfigRecord = {
  id: 7,
  name: "Interpret evidence",
  is_active: false,
  curriculum_subjects: [HISTORICAL_OFFERING],
};

beforeEach(() => {
  mockCreate.mockReset();
  mockLoadOfferings.mockReset();
  mockUpdate.mockReset();
  mockLoadOfferings.mockResolvedValue({
    ok: true,
    status: 200,
    data: [ACTIVE_OFFERING, HISTORICAL_OFFERING],
  });
});

function renderCreate() {
  const props = { onOpenChange: vi.fn(), onSaved: vi.fn() };
  render(<SkillFormDialog mode="create" open {...props} />);
  return props;
}

function renderEdit() {
  const props = { onOpenChange: vi.fn(), onSaved: vi.fn() };
  render(<SkillFormDialog mode="edit" open skill={SKILL} {...props} />);
  return props;
}

describe("SkillFormDialog", () => {
  it("loads all offerings, labels the group, and creates with numeric optional links", async () => {
    mockCreate.mockResolvedValue({
      ok: true,
      status: 201,
      data: { ...SKILL, is_active: true, curriculum_subjects: [ACTIVE_OFFERING] },
    });
    const user = userEvent.setup();
    const props = renderCreate();
    const dialog = screen.getByRole("dialog");

    await waitFor(() => {
      expect(mockLoadOfferings).toHaveBeenCalledWith(
        { includeInactive: true },
        expect.any(AbortSignal),
      );
    });
    expect(within(dialog).getByRole("group", { name: /curriculum offering links/i })).toBeInTheDocument();
    expect(
      await within(dialog).findByRole("checkbox", {
        name: /K12 — Grade 7 — Science/,
      }),
    ).toBeEnabled();
    expect(
      within(dialog).getByRole("checkbox", {
        name: /OLD — Grade 7 — Earth Science — Historical\/inactive/,
      }),
    ).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText(/^name/i), "  Analyze patterns  ");
    await user.click(
      within(dialog).getByRole("checkbox", { name: /K12 — Grade 7 — Science/ }),
    );
    await user.click(within(dialog).getByRole("button", { name: /create skill/i }));

    await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
    expect(mockCreate.mock.calls[0][0]).toEqual({
      name: "Analyze patterns",
      is_active: true,
      curriculum_subjects: [12],
    });
    expect(props.onSaved).toHaveBeenCalled();
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
  });

  it("requires a name and associates the error with its field", async () => {
    const user = userEvent.setup();
    renderCreate();
    await user.click(screen.getByRole("button", { name: /create skill/i }));
    expect(screen.getByText("Enter a skill name.")).toBeInTheDocument();
    expect(screen.getByLabelText(/^name/i)).toHaveAttribute(
      "aria-describedby",
      "skill-name-error",
    );
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("shows structured field and non-field errors while preserving values", async () => {
    mockCreate.mockResolvedValue({
      ok: false,
      status: 400,
      fieldErrors: {
        name: "A Skill with this name already exists.",
        is_active: "This status is unavailable.",
        curriculum_subjects: "Select only existing Curriculum Offerings.",
      },
      nonFieldError: "The Skill could not be configured.",
    });
    const user = userEvent.setup();
    renderCreate();
    await screen.findByRole("checkbox", { name: /K12 — Grade 7 — Science/ });
    await user.type(screen.getByLabelText(/^name/i), "Analyze patterns");
    await user.click(
      screen.getByRole("checkbox", { name: /K12 — Grade 7 — Science/ }),
    );
    await user.click(screen.getByRole("button", { name: /create skill/i }));

    expect(await screen.findByText("A Skill with this name already exists.")).toBeInTheDocument();
    expect(screen.getByText("Select only existing Curriculum Offerings.")).toBeInTheDocument();
    expect(screen.getByText("This status is unavailable.")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Active" })).toHaveAttribute(
      "aria-describedby",
      "skill-is-active-error",
    );
    expect(screen.getByText("The Skill could not be configured.")).toBeInTheDocument();
    expect(screen.getByLabelText(/^name/i)).toHaveValue("Analyze patterns");
    expect(
      screen.getByRole("checkbox", { name: /K12 — Grade 7 — Science/ }),
    ).toBeChecked();
  });

  it("creates an unlinked Skill when the optional offering lookup fails", async () => {
    mockLoadOfferings.mockResolvedValue({ ok: false, status: 503 });
    mockCreate.mockResolvedValue({
      ok: true,
      status: 201,
      data: { ...SKILL, is_active: true, curriculum_subjects: [] },
    });
    const user = userEvent.setup();
    renderCreate();
    expect(
      await screen.findByText(/You can create this Skill without a link/i),
    ).toBeInTheDocument();
    await user.type(screen.getByLabelText(/^name/i), "Unlinked skill");
    await user.click(screen.getByRole("button", { name: /create skill/i }));
    await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
    expect(mockCreate.mock.calls[0][0]).toEqual({
      name: "Unlinked skill",
      is_active: true,
    });
  });

  it("preloads edit values and disables Save until a value changes", async () => {
    renderEdit();
    expect(screen.getByLabelText(/^name/i)).toHaveValue(SKILL.name);
    expect(screen.getByRole("checkbox", { name: "Active" })).not.toBeChecked();
    expect(
      await screen.findByRole("checkbox", { name: /OLD — Grade 7 — Earth Science/ }),
    ).toBeChecked();
    expect(screen.getByRole("button", { name: /save changes/i })).toBeDisabled();
  });

  it.each([
    ["name", { name: "Interpret primary evidence" }],
    ["status", { is_active: true }],
  ] as const)("sends only the changed %s field", async (field, expectedPatch) => {
    mockUpdate.mockResolvedValue({ ok: true, status: 200, data: SKILL });
    const user = userEvent.setup();
    renderEdit();
    await screen.findByRole("checkbox", { name: /OLD — Grade 7 — Earth Science/ });
    if (field === "name") {
      const input = screen.getByLabelText(/^name/i);
      await user.clear(input);
      await user.type(input, "Interpret primary evidence");
    } else {
      await user.click(screen.getByRole("checkbox", { name: "Active" }));
    }
    await user.click(screen.getByRole("button", { name: /save changes/i }));
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));
    expect(mockUpdate.mock.calls[0][0]).toBe(7);
    expect(mockUpdate.mock.calls[0][1]).toEqual(expectedPatch);
  });

  it("replaces and clears offering links with a relationship-only patch", async () => {
    mockUpdate.mockResolvedValue({ ok: true, status: 200, data: SKILL });
    const user = userEvent.setup();
    renderEdit();
    const current = await screen.findByRole("checkbox", {
      name: /OLD — Grade 7 — Earth Science/,
    });
    await user.click(current);
    await user.click(screen.getByRole("button", { name: /save changes/i }));
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));
    expect(mockUpdate.mock.calls[0][1]).toEqual({ curriculum_subjects: [] });
  });

  it("replaces offering links without adding unchanged scalar fields", async () => {
    mockUpdate.mockResolvedValue({ ok: true, status: 200, data: SKILL });
    const user = userEvent.setup();
    renderEdit();
    const current = await screen.findByRole("checkbox", {
      name: /OLD — Grade 7 — Earth Science/,
    });
    await user.click(current);
    await user.click(
      screen.getByRole("checkbox", { name: /K12 — Grade 7 — Science/ }),
    );
    await user.click(screen.getByRole("button", { name: /save changes/i }));
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));
    expect(mockUpdate.mock.calls[0][1]).toEqual({ curriculum_subjects: [12] });
  });

  it("preserves historical links and scalar editing during lookup failure, then retries", async () => {
    mockLoadOfferings
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, status: 200, data: [ACTIVE_OFFERING] });
    mockUpdate.mockResolvedValue({ ok: true, status: 200, data: SKILL });
    const user = userEvent.setup();
    renderEdit();

    expect(await screen.findByText(/Current links are preserved/i)).toBeInTheDocument();
    const historical = screen.getByRole("checkbox", {
      name: /OLD — Grade 7 — Earth Science/,
    });
    expect(historical).toBeChecked();
    expect(historical).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByLabelText(/^name/i)).toBeEnabled();

    await user.click(screen.getByRole("button", { name: /try again/i }));
    await waitFor(() => expect(mockLoadOfferings).toHaveBeenCalledTimes(2));
    expect(
      await screen.findByRole("checkbox", { name: /K12 — Grade 7 — Science/ }),
    ).not.toHaveAttribute("aria-disabled", "true");
    expect(
      screen.getByRole("checkbox", { name: /OLD — Grade 7 — Earth Science/ }),
    ).not.toHaveAttribute("aria-disabled", "true");
  });

  it("blocks duplicate submission and disables dialog actions while pending", async () => {
    let resolveCreate!: (value: Awaited<ReturnType<typeof createSkillConfig>>) => void;
    mockCreate.mockReturnValue(
      new Promise((resolve) => {
        resolveCreate = resolve;
      }),
    );
    const user = userEvent.setup();
    renderCreate();
    await screen.findByRole("checkbox", { name: /K12 — Grade 7 — Science/ });
    await user.type(screen.getByLabelText(/^name/i), "Pending skill");
    const submit = screen.getByRole("button", { name: /create skill/i });
    await user.dblClick(submit);

    await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button", { name: /creating/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /cancel/i })).toBeDisabled();
    expect(screen.getByLabelText(/^name/i)).toBeDisabled();

    resolveCreate({ ok: true, status: 201, data: SKILL });
    await waitFor(() => expect(screen.queryByRole("button", { name: /creating/i })).not.toBeInTheDocument());
  });
});
