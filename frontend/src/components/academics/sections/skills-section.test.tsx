import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/lib/academics/client", () => ({
  deleteSkill: vi.fn(),
  loadCurriculumSubjectList: vi.fn(),
  loadSkillConfigs: vi.fn(),
  previewSkillDeletion: vi.fn(),
  updateSkillConfig: vi.fn(),
}));

vi.mock("@/components/academics/skill-form-dialog", () => ({
  SkillFormDialog: (props: {
    mode: "create" | "edit";
    skill?: SkillConfigRecord;
    onSaved: (record: SkillConfigRecord, mode: "create" | "edit") => void;
    onOpenChange: (open: boolean) => void;
  }) => (
    <div role="dialog" aria-label={`${props.mode} skill`}>
      <button
        type="button"
        onClick={() => {
          props.onSaved(props.skill ?? ACTIVE_SKILL, props.mode);
          props.onOpenChange(false);
        }}
      >
        Complete {props.mode}
      </button>
    </div>
  ),
}));

vi.mock("@/components/academics/curriculum-status-confirm-dialog", () => ({
  CurriculumStatusConfirmDialog: (props: {
    onConfirm: () => Promise<{ ok: boolean; errorMessage: string | null }>;
  }) => (
    <button type="button" onClick={() => void props.onConfirm()}>
      Confirm status
    </button>
  ),
}));

vi.mock("@/components/academics/curriculum-deletion-confirm-dialog", () => ({
  CurriculumDeletionConfirmDialog: (props: {
    previewDeletion: (signal: AbortSignal) => Promise<unknown>;
    deleteRecord: (signal: AbortSignal) => Promise<unknown>;
    onDeleted: () => void;
  }) => (
    <button
      type="button"
      onClick={() => {
        const signal = new AbortController().signal;
        void props.previewDeletion(signal);
        void props.deleteRecord(signal);
        props.onDeleted();
      }}
    >
      Complete delete
    </button>
  ),
}));

import { SkillsSection } from "@/components/academics/sections/skills-section";
import {
  deleteSkill,
  loadCurriculumSubjectList,
  loadSkillConfigs,
  previewSkillDeletion,
  updateSkillConfig,
} from "@/lib/academics/client";
import type {
  CurriculumSubjectRecord,
  SkillConfigRecord,
} from "@/lib/academics/types";

const mockDelete = vi.mocked(deleteSkill);
const mockLoadOfferings = vi.mocked(loadCurriculumSubjectList);
const mockLoadSkills = vi.mocked(loadSkillConfigs);
const mockPreview = vi.mocked(previewSkillDeletion);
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
const ACTIVE_SKILL: SkillConfigRecord = {
  id: 7,
  name: "Analyze evidence",
  is_active: true,
  curriculum_subjects: [ACTIVE_OFFERING, HISTORICAL_OFFERING],
};
const INACTIVE_SKILL: SkillConfigRecord = {
  id: 8,
  name: "Legacy skill",
  is_active: false,
  curriculum_subjects: [],
};

beforeEach(() => {
  mockDelete.mockReset();
  mockLoadOfferings.mockReset();
  mockLoadSkills.mockReset();
  mockPreview.mockReset();
  mockUpdate.mockReset();
  mockLoadOfferings.mockResolvedValue({
    ok: true,
    status: 200,
    data: [ACTIVE_OFFERING, HISTORICAL_OFFERING],
  });
});

describe("SkillsSection", () => {
  it("shows a loading state and a retryable Skill-list failure", async () => {
    mockLoadSkills.mockResolvedValue({ ok: false, status: 503 });
    render(<SkillsSection />);
    expect(screen.getByText("Loading skills.")).toBeInTheDocument();
    expect(await screen.findByText(/temporarily unavailable/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /try again/i })).toBeInTheDocument();
  });

  it("distinguishes unfiltered and filtered empty states", async () => {
    mockLoadSkills.mockResolvedValue({ ok: true, status: 200, data: [] });
    const user = userEvent.setup();
    render(<SkillsSection />);
    expect(await screen.findByText("No skills have been configured yet.")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Search skills"), "missing");
    expect(await screen.findByText("No skills match your search or filters.")).toBeInTheDocument();
  });

  it("renders compact Skill records with status, offering identities, and actions", async () => {
    mockLoadSkills.mockResolvedValue({
      ok: true,
      status: 200,
      data: [ACTIVE_SKILL, INACTIVE_SKILL],
    });
    render(<SkillsSection />);
    const activeRow = (await screen.findByText("Analyze evidence")).closest("li")!;
    expect(activeRow.querySelector("article")).toBeInTheDocument();
    expect(within(activeRow).getByText("Active")).toBeInTheDocument();
    expect(within(activeRow).getByText("K12 — Grade 7 — Science")).toBeInTheDocument();
    expect(
      within(activeRow).getByText("OLD — Grade 7 — Earth Science — Historical/inactive"),
    ).toBeInTheDocument();
    expect(
      within(activeRow).getByRole("group", {
        name: "Actions for Analyze evidence",
      }),
    ).toBeInTheDocument();
    const inactiveRow = screen.getByText("Legacy skill").closest("li")!;
    expect(within(inactiveRow).getByText("Inactive")).toBeInTheDocument();
    expect(within(inactiveRow).getByText("No linked curriculum offerings.")).toBeInTheDocument();
  });

  it("combines server-side search, inactive, and numeric offering filters", async () => {
    mockLoadSkills.mockResolvedValue({ ok: true, status: 200, data: [] });
    const user = userEvent.setup();
    render(<SkillsSection />);
    await screen.findByText("No skills have been configured yet.");
    await screen.findByRole("option", { name: /K12 — Grade 7 — Science/ });

    await user.type(screen.getByLabelText("Search skills"), " evidence ");
    await user.click(screen.getByRole("checkbox", { name: /include inactive/i }));
    await user.selectOptions(screen.getByLabelText("Curriculum Offering"), "12");

    await waitFor(() => {
      expect(mockLoadSkills).toHaveBeenLastCalledWith(
        {
          includeInactive: true,
          search: " evidence ",
          curriculumSubjectId: 12,
        },
        expect.any(AbortSignal),
      );
    });
  });

  it("resets all filters", async () => {
    mockLoadSkills.mockResolvedValue({ ok: true, status: 200, data: [] });
    const user = userEvent.setup();
    render(<SkillsSection />);
    await screen.findByText("No skills have been configured yet.");
    await user.type(screen.getByLabelText("Search skills"), "evidence");
    await user.click(screen.getByRole("checkbox", { name: /include inactive/i }));
    await user.selectOptions(screen.getByLabelText("Curriculum Offering"), "12");
    await user.click(screen.getByRole("button", { name: /reset filters/i }));
    expect(screen.getByLabelText("Search skills")).toHaveValue("");
    expect(screen.getByRole("checkbox", { name: /include inactive/i })).not.toBeChecked();
    expect(screen.getByLabelText("Curriculum Offering")).toHaveValue("");
  });

  it("keeps Skill records usable when offering-filter lookup fails and retries independently", async () => {
    mockLoadSkills.mockResolvedValue({ ok: true, status: 200, data: [ACTIVE_SKILL] });
    mockLoadOfferings
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, status: 200, data: [ACTIVE_OFFERING] });
    const user = userEvent.setup();
    render(<SkillsSection />);
    expect(await screen.findByText("Analyze evidence")).toBeInTheDocument();
    expect(screen.getByLabelText("Curriculum Offering")).toBeDisabled();
    const lookupAlert = screen
      .getByText(/filters could not be loaded/i)
      .closest("[role=alert]") as HTMLElement;
    await user.click(within(lookupAlert).getByRole("button", { name: /try again/i }));
    await waitFor(() => expect(mockLoadOfferings).toHaveBeenCalledTimes(2));
    expect(screen.getByLabelText("Curriculum Offering")).toBeEnabled();
    expect(screen.getByText("Analyze evidence")).toBeInTheDocument();
  });

  it.each([
    ["create", "Skill created."],
    ["edit", "Skill updated."],
  ] as const)("reloads and announces successful %s", async (mode, message) => {
    mockLoadSkills.mockResolvedValue({ ok: true, status: 200, data: [ACTIVE_SKILL] });
    const user = userEvent.setup();
    render(<SkillsSection />);
    const card = (await screen.findByText("Analyze evidence")).closest("li")!;
    if (mode === "create") {
      await user.click(screen.getByRole("button", { name: /add skill/i }));
    } else {
      await user.click(within(card).getByRole("button", { name: /edit/i }));
    }
    await user.click(screen.getByRole("button", { name: `Complete ${mode}` }));
    await waitFor(() => expect(mockLoadSkills).toHaveBeenCalledTimes(2));
    expect(screen.getByText(message)).toBeInTheDocument();
  });

  it("confirms status, sends only is_active, and reloads with a success banner", async () => {
    mockLoadSkills.mockResolvedValue({ ok: true, status: 200, data: [ACTIVE_SKILL] });
    mockUpdate.mockResolvedValue({
      ok: true,
      status: 200,
      data: { ...ACTIVE_SKILL, is_active: false },
    });
    const user = userEvent.setup();
    render(<SkillsSection />);
    const card = (await screen.findByText("Analyze evidence")).closest("li")!;
    await user.click(within(card).getByRole("button", { name: /deactivate/i }));
    await user.click(screen.getByRole("button", { name: /confirm status/i }));
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith(7, { is_active: false }, expect.any(AbortSignal)));
    await waitFor(() => expect(mockLoadSkills).toHaveBeenCalledTimes(2));
    expect(screen.getByText("Skill deactivated.")).toBeInTheDocument();
  });

  it("keeps the visible authoritative status unchanged after a failed status mutation", async () => {
    mockLoadSkills.mockResolvedValue({ ok: true, status: 200, data: [ACTIVE_SKILL] });
    mockUpdate.mockResolvedValue({
      ok: false,
      status: 500,
      fieldErrors: {},
      nonFieldError: null,
    });
    const user = userEvent.setup();
    render(<SkillsSection />);
    const card = (await screen.findByText("Analyze evidence")).closest("li")!;
    await user.click(within(card).getByRole("button", { name: /deactivate/i }));
    await user.click(screen.getByRole("button", { name: /confirm status/i }));
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));
    expect(mockLoadSkills).toHaveBeenCalledTimes(1);
    expect(within(card).getByText("Active")).toBeInTheDocument();
  });

  it("uses the shared deletion flow with the selected Skill ID and reloads after deletion", async () => {
    mockLoadSkills.mockResolvedValue({ ok: true, status: 200, data: [INACTIVE_SKILL] });
    mockPreview.mockResolvedValue({ ok: false, status: 500 });
    mockDelete.mockResolvedValue({
      ok: false,
      status: 500,
      error: { status: 500, code: null, detail: "failure", blocker_count: null, dependencies: [] },
    });
    const user = userEvent.setup();
    render(<SkillsSection />);
    const card = (await screen.findByText("Legacy skill")).closest("li")!;
    await user.click(within(card).getByRole("button", { name: /delete legacy skill/i }));
    await user.click(screen.getByRole("button", { name: /complete delete/i }));
    expect(mockPreview).toHaveBeenCalledWith(8, expect.any(AbortSignal));
    expect(mockDelete).toHaveBeenCalledWith(8, expect.any(AbortSignal));
    await waitFor(() => expect(mockLoadSkills).toHaveBeenCalledTimes(2));
    expect(screen.getByText("Skill deleted permanently.")).toBeInTheDocument();
  });
});
