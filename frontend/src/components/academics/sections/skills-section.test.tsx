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

function tableRecords(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    ...ACTIVE_SKILL, id: index + 1, name: `Record ${String(index + 1).padStart(2, "0")}`,
    is_active: true, curriculum_subjects: [],
  }));
}

function displayedRecordNames() {
  return within(screen.getByRole("table")).getAllByRole("rowheader").map((cell) => cell.textContent);
}

describe("SkillsSection compact table", () => {
  it("uses semantic headers and a labeled, keyboard-focusable scroll region", async () => {
    mockLoadSkills.mockResolvedValue({ ok: true, status: 200, data: tableRecords(2) });
    const user = userEvent.setup();
    render(<SkillsSection />);
    const table = await screen.findByRole("table");
    expect(within(table).getAllByRole("columnheader").map((cell) => cell.textContent?.replace(/[↑↓↕]/g, ""))).toEqual(["Skill","Linked offerings","Status","Actions"]);
    expect(within(table).getAllByRole("rowheader")).toHaveLength(2);
    const region = screen.getByRole("region", { name: "Skills table" });
    expect(region).toHaveAttribute("tabindex", "0");
    expect(region).toHaveClass("overflow-x-auto", "max-w-full");
    expect(table).toHaveClass("table-fixed");
    region.focus();
    await user.tab();
    expect(screen.getByRole("button", { name: "Sort by Skill" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.getByLabelText("Sort skills")).toHaveValue("name:desc");
    expect(screen.getByRole("button", { name: "Sort by Skill" }).closest("th")).toHaveAttribute("aria-sort", "descending");
  });

  it("paginates all 23 returned records without fetching or truncating the data", async () => {
    const data = tableRecords(23);
    data.forEach(Object.freeze);
    Object.freeze(data);
    mockLoadSkills.mockResolvedValue({ ok: true, status: 200, data });
    const user = userEvent.setup();
    render(<SkillsSection />);
    await screen.findByRole("table");
    expect(displayedRecordNames()).toEqual(data.slice(0, 10).map((record) => record.name));
    expect(screen.getByRole("status")).toHaveTextContent("10 skills shown");
    expect(screen.getByText(/1–10 of 23/)).toHaveTextContent("Page 1 of 3");
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(displayedRecordNames()).toEqual(data.slice(10, 20).map((record) => record.name));
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(displayedRecordNames()).toEqual(data.slice(20).map((record) => record.name));
    expect(screen.getByText(/21–23 of 23/)).toHaveTextContent("Page 3 of 3");
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(displayedRecordNames()).toHaveLength(10);
    expect(mockLoadSkills).toHaveBeenCalledTimes(1);
    expect(data.map((record) => record.id)).toEqual(Array.from({ length: 23 }, (_, index) => index + 1));
  });

  it.each([["name:asc",["Alpha","Beta","Gamma"]],["name:desc",["Gamma","Beta","Alpha"]],["offerings:asc",["Alpha","Gamma","Beta"]],["offerings:desc",["Beta","Gamma","Alpha"]],["status:asc",["Gamma","Beta","Alpha"]],["status:desc",["Alpha","Gamma","Beta"]]] as const)("sorts the full returned data using %s without mutating it", async (sort, expected) => {
    const data = [
      { ...ACTIVE_SKILL, id: 10, name: "Beta", is_active: true, curriculum_subjects: [ACTIVE_OFFERING, HISTORICAL_OFFERING] },
      { ...ACTIVE_SKILL, id: 2, name: "Alpha", is_active: false, curriculum_subjects: [] },
      { ...ACTIVE_SKILL, id: 3, name: "Gamma", is_active: true, curriculum_subjects: [ACTIVE_OFFERING] },
    ];
    data.forEach(Object.freeze);
    Object.freeze(data);
    mockLoadSkills.mockResolvedValue({ ok: true, status: 200, data });
    const user = userEvent.setup();
    render(<SkillsSection />);
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Sort skills"), sort);
    expect(displayedRecordNames()).toEqual(expected);
    expect(data.map((record) => record.id)).toEqual([10, 2, 3]);
    expect(mockLoadSkills).toHaveBeenCalledTimes(1);
  });

  it.each(["status:asc", "status:desc"])("uses ascending numeric ID ties for %s", async (sort) => {
    mockLoadSkills.mockResolvedValue({ ok: true, status: 200, data: [
      { ...ACTIVE_SKILL, id: 10, name: "First input", is_active: true },
      { ...ACTIVE_SKILL, id: 2, name: "Second input", is_active: true },
    ] });
    const user = userEvent.setup();
    render(<SkillsSection />);
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Sort skills"), sort);
    expect(displayedRecordNames()).toEqual(["Second input", "First input"]);
  });

  it("sorts before pagination, combines search, and resets to page one", async () => {
    const data = tableRecords(23);
    mockLoadSkills.mockImplementation(async (filters) => ({ ok: true, status: 200, data: data.filter((record) => record.name.toLowerCase().includes(filters?.search?.trim().toLowerCase() ?? "")) }));
    const user = userEvent.setup();
    render(<SkillsSection />);
    await screen.findByRole("table");
    await user.selectOptions(screen.getByLabelText("Sort skills"), "name:desc");
    expect(displayedRecordNames()[0]).toBe("Record 23");
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(displayedRecordNames()[0]).toBe("Record 13");
    await user.type(screen.getByLabelText("Search skills"), "Record 02");
    await waitFor(() => expect(displayedRecordNames()).toEqual(["Record 02"]));
    expect(screen.getByText(/1–1 of 1/)).toHaveTextContent("Page 1 of 1");
    await user.click(screen.getByRole("button", { name: "Reset filters" }));
    await waitFor(() => expect(displayedRecordNames()[0]).toBe("Record 23"));
    expect(screen.getByText(/1–10 of 23/)).toHaveTextContent("Page 1 of 3");

  });

  it("resets pagination when the server-side inactive filter changes", async () => {
    mockLoadSkills.mockResolvedValue({ ok: true, status: 200, data: tableRecords(23) });
    const user = userEvent.setup();
    render(<SkillsSection />);
    await screen.findByRole("table");
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("checkbox", { name: "Include inactive records" }));
    await waitFor(() => expect(screen.getByText(/Page 1 of 3/)).toBeInTheDocument());
    expect(mockLoadSkills).toHaveBeenLastCalledWith(expect.objectContaining({ includeInactive: true }), expect.any(AbortSignal));
  });

  it("clamps the last page after a successful deactivation removes its only row", async () => {
    const data = tableRecords(11);
    mockLoadSkills.mockResolvedValueOnce({ ok: true, status: 200, data })
      .mockResolvedValue({ ok: true, status: 200, data: data.slice(0, 10) });
    mockUpdate.mockResolvedValue({ ok: true, status: 200, data: { ...data[10], is_active: false } });
    const user = userEvent.setup();
    render(<SkillsSection />);
    await screen.findByRole("table");
    await user.click(screen.getByRole("button", { name: "Next" }));
    const row = screen.getByRole("rowheader", { name: "Record 11" }).closest("tr")!;
    await user.click(within(row).getByRole("button", { name: "Deactivate" }));
    await user.click(screen.getByRole("button", { name: "Confirm status" }));
    await waitFor(() => expect(screen.getByText(/Page 1 of 1/)).toBeInTheDocument());
    expect(displayedRecordNames()).toHaveLength(10);
    expect(screen.queryByRole("rowheader", { name: "Record 11" })).not.toBeInTheDocument();
    expect(mockUpdate).toHaveBeenCalledWith(11, { is_active: false }, expect.any(AbortSignal));
    expect(mockLoadSkills).toHaveBeenCalledTimes(2);
  });

  it("aborts its request on unmount", () => {
    mockLoadSkills.mockReturnValue(new Promise(() => {}));
    const view = render(<SkillsSection />);
    const signal = mockLoadSkills.mock.calls[0][1]!;
    expect(signal.aborted).toBe(false);
    view.unmount();
    expect(signal.aborted).toBe(true);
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
    const activeRow = (await screen.findByText("Analyze evidence")).closest("tr")!;
    expect(within(activeRow!).getByRole("rowheader")).toBeInTheDocument();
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
    const inactiveRow = screen.getByText("Legacy skill").closest("tr")!;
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
    const card = (await screen.findByText("Analyze evidence")).closest("tr")!;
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
    const card = (await screen.findByText("Analyze evidence")).closest("tr")!;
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
    const card = (await screen.findByText("Analyze evidence")).closest("tr")!;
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
    const card = (await screen.findByText("Legacy skill")).closest("tr")!;
    await user.click(within(card).getByRole("button", { name: /delete legacy skill/i }));
    await user.click(screen.getByRole("button", { name: /complete delete/i }));
    expect(mockPreview).toHaveBeenCalledWith(8, expect.any(AbortSignal));
    expect(mockDelete).toHaveBeenCalledWith(8, expect.any(AbortSignal));
    await waitFor(() => expect(mockLoadSkills).toHaveBeenCalledTimes(2));
    expect(screen.getByText("Skill deleted permanently.")).toBeInTheDocument();
  });
});
