import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/lib/academics/client", () => ({
  loadCurriculumFrameworkList: vi.fn(),
  loadGradeLevelList: vi.fn(),
  loadSubjectList: vi.fn(),
  loadCurriculumSubjectList: vi.fn(),
  createCurriculumSubject: vi.fn(),
  updateCurriculumSubject: vi.fn(),
  previewCurriculumSubjectDeletion: vi.fn(),
  deleteCurriculumSubject: vi.fn(),
}));

import { CurriculumOfferingsSection } from "@/components/academics/sections/curriculum-offerings-section";
import {
  createCurriculumSubject,
  loadCurriculumFrameworkList,
  loadCurriculumSubjectList,
  loadGradeLevelList,
  loadSubjectList,
  updateCurriculumSubject,
  previewCurriculumSubjectDeletion,
  deleteCurriculumSubject,
} from "@/lib/academics/client";

const mockFrameworkOptions = vi.mocked(loadCurriculumFrameworkList);
const mockGradeLevelOptions = vi.mocked(loadGradeLevelList);
const mockSubjectOptions = vi.mocked(loadSubjectList);
const mockOfferings = vi.mocked(loadCurriculumSubjectList);
const mockCreate = vi.mocked(createCurriculumSubject);
const mockUpdate = vi.mocked(updateCurriculumSubject);
const mockPreviewDeletion = vi.mocked(previewCurriculumSubjectDeletion);
const mockDelete = vi.mocked(deleteCurriculumSubject);

type FrameworkListResult = Awaited<
  ReturnType<typeof loadCurriculumFrameworkList>
>;
type CreateCurriculumSubjectResult = Awaited<
  ReturnType<typeof createCurriculumSubject>
>;

const FRAMEWORK_OPTIONS = [
  { id: 10, code: "FW-A", name: "Framework Alpha", is_active: true },
  { id: 11, code: "FW-B", name: "Framework Beta", is_active: false },
];
const GRADE_LEVEL_OPTIONS = [
  { id: 30, name: "Level A", position: 9, is_active: true },
  { id: 31, name: "Level B", position: 10, is_active: false },
];
const SUBJECT_OPTIONS = [
  {
    id: 20,
    name: "Subject One",
    parent_subject: null,
    parent_subject_name: null,
    is_active: true,
  },
  {
    id: 21,
    name: "Subject Two",
    parent_subject: null,
    parent_subject_name: null,
    is_active: true,
  },
];

const OFFERING_CORE = {
  id: 1,
  framework: { id: 10, code: "FW-A", name: "Framework Alpha" },
  subject: { id: 20, name: "Subject One" },
  grade_level: { id: 30, name: "Level A", position: 9 },
  course_type: "CORE",
  track: "ACADEMIC",
  cluster: "Cluster One",
  is_active: true,
};
const OFFERING_BLANK = {
  id: 2,
  framework: { id: 11, code: "FW-B", name: "Framework Beta" },
  subject: { id: 21, name: "Subject Two" },
  grade_level: { id: 31, name: "Level B", position: 10 },
  course_type: null,
  track: null,
  cluster: "",
  is_active: false,
};
const OFFERING_FUTURE = {
  id: 3,
  framework: { id: 12, code: "FW-C", name: "Framework Gamma" },
  subject: { id: 22, name: "Subject Three" },
  grade_level: { id: 32, name: "Level C", position: 11 },
  course_type: "FUTURE_TYPE",
  track: "FUTURE_TRACK",
  cluster: "Pioneer",
  is_active: true,
};
const OFFERINGS = [OFFERING_CORE, OFFERING_BLANK, OFFERING_FUTURE];

// A domain-valid CORE record (track: null, cluster: "") used only by the
// mutation tests below — OFFERING_CORE above deliberately pairs CORE with a
// non-null track/cluster purely to exercise independent display formatting,
// which would make course-type-transition patch assertions ambiguous.
const OFFERING_EDIT_BASE = {
  id: 5,
  framework: { id: 10, code: "FW-A", name: "Framework Alpha" },
  subject: { id: 20, name: "Subject One" },
  grade_level: { id: 30, name: "Level A", position: 9 },
  course_type: "CORE",
  track: null,
  cluster: "",
  is_active: true,
};
const ALLOWED_DELETION_PREVIEW = {
  resource_type: "curriculum_subject" as const,
  resource_id: 2,
  is_active: false,
  requires_deactivation: false,
  has_blockers: false,
  blocker_count: 0,
  can_delete: true,
  dependencies: [],
};

beforeEach(() => {
  mockFrameworkOptions.mockReset();
  mockGradeLevelOptions.mockReset();
  mockSubjectOptions.mockReset();
  mockOfferings.mockReset();
  mockCreate.mockReset();
  mockUpdate.mockReset();
  mockPreviewDeletion.mockReset();
  mockDelete.mockReset();

  mockFrameworkOptions.mockResolvedValue({
    ok: true,
    status: 200,
    data: FRAMEWORK_OPTIONS,
  });
  mockGradeLevelOptions.mockResolvedValue({
    ok: true,
    status: 200,
    data: GRADE_LEVEL_OPTIONS,
  });
  mockSubjectOptions.mockResolvedValue({
    ok: true,
    status: 200,
    data: SUBJECT_OPTIONS,
  });
});

async function renderReady() {
  render(<CurriculumOfferingsSection />);
  await waitFor(() => {
    expect(screen.getByRole("status")).toHaveTextContent(/shown$/);
  });
}

function findOfferingCard(text: string): HTMLElement {
  const matches = screen.getAllByText(text);
  const card = matches
    .map((el) => el.closest("li"))
    .find((el): el is HTMLLIElement => el !== null);
  if (!card) {
    throw new Error(`No offering card found containing "${text}"`);
  }
  return card;
}

describe("CurriculumOfferingsSection", () => {
  it("renders nested framework, grade level, subject, course type, track, cluster, and status", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    await renderReady();

    const card = findOfferingCard("Cluster One");
    expect(within(card).getByText("FW-A — Framework Alpha")).toBeInTheDocument();
    expect(within(card).getByText("Level A")).toBeInTheDocument();
    expect(within(card).getByText("Subject One")).toBeInTheDocument();
    expect(within(card).getByText("Core")).toBeInTheDocument();
    expect(within(card).getByText("Academic")).toBeInTheDocument();
    expect(within(card).getByText("Cluster One")).toBeInTheDocument();
    expect(within(card).getByText("Active")).toBeInTheDocument();
  });

  it("requests active-only, unfiltered data by default", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    await renderReady();

    await waitFor(() => expect(mockOfferings).toHaveBeenCalledTimes(1));
    expect(mockOfferings.mock.calls[0][0]).toEqual({
      includeInactive: false,
      framework: undefined,
      gradeLevel: undefined,
      subject: undefined,
      courseType: undefined,
      track: undefined,
    });
  });

  it("re-requests with includeInactive:true when the toggle is checked", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    const user = userEvent.setup();
    await renderReady();
    await waitFor(() => expect(mockOfferings).toHaveBeenCalledTimes(1));

    await user.click(
      screen.getByRole("checkbox", { name: /include inactive records/i }),
    );

    await waitFor(() => expect(mockOfferings).toHaveBeenCalledTimes(2));
    expect(mockOfferings.mock.calls[1][0]).toMatchObject({
      includeInactive: true,
    });
  });

  it("encodes a framework filter selection as a numeric id", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    const user = userEvent.setup();
    await renderReady();
    await waitFor(() => expect(mockOfferings).toHaveBeenCalledTimes(1));

    await user.selectOptions(screen.getByLabelText("Framework"), "10");

    await waitFor(() => expect(mockOfferings).toHaveBeenCalledTimes(2));
    expect(mockOfferings.mock.calls[1][0]).toMatchObject({ framework: 10 });
  });

  it("encodes a grade level filter selection as a numeric id", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    const user = userEvent.setup();
    await renderReady();
    await waitFor(() => expect(mockOfferings).toHaveBeenCalledTimes(1));

    await user.selectOptions(screen.getByLabelText("Grade level"), "31");

    await waitFor(() => expect(mockOfferings).toHaveBeenCalledTimes(2));
    expect(mockOfferings.mock.calls[1][0]).toMatchObject({ gradeLevel: 31 });
  });

  it("encodes a subject filter selection as a numeric id", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    const user = userEvent.setup();
    await renderReady();
    await waitFor(() => expect(mockOfferings).toHaveBeenCalledTimes(1));

    await user.selectOptions(screen.getByLabelText("Subject"), "21");

    await waitFor(() => expect(mockOfferings).toHaveBeenCalledTimes(2));
    expect(mockOfferings.mock.calls[1][0]).toMatchObject({ subject: 21 });
  });

  it("encodes a course type filter selection as its raw API value", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    const user = userEvent.setup();
    await renderReady();
    await waitFor(() => expect(mockOfferings).toHaveBeenCalledTimes(1));

    await user.selectOptions(screen.getByLabelText("Course type"), "CORE");

    await waitFor(() => expect(mockOfferings).toHaveBeenCalledTimes(2));
    expect(mockOfferings.mock.calls[1][0]).toMatchObject({ courseType: "CORE" });
  });

  it("encodes a track filter selection as its raw API value", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    const user = userEvent.setup();
    await renderReady();
    await waitFor(() => expect(mockOfferings).toHaveBeenCalledTimes(1));

    await user.selectOptions(screen.getByLabelText("Track"), "ACADEMIC");

    await waitFor(() => expect(mockOfferings).toHaveBeenCalledTimes(2));
    expect(mockOfferings.mock.calls[1][0]).toMatchObject({ track: "ACADEMIC" });
  });

  it("combines multiple structured filters into a single request", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    const user = userEvent.setup();
    await renderReady();
    await waitFor(() => expect(mockOfferings).toHaveBeenCalledTimes(1));

    await user.selectOptions(screen.getByLabelText("Framework"), "10");
    await waitFor(() => expect(mockOfferings).toHaveBeenCalledTimes(2));
    await user.selectOptions(screen.getByLabelText("Grade level"), "30");
    await waitFor(() => expect(mockOfferings).toHaveBeenCalledTimes(3));
    await user.selectOptions(screen.getByLabelText("Course type"), "CORE");
    await waitFor(() => expect(mockOfferings).toHaveBeenCalledTimes(4));

    const lastCall = mockOfferings.mock.calls[3][0];
    expect(lastCall).toMatchObject({
      framework: 10,
      gradeLevel: 30,
      courseType: "CORE",
    });
  });

  it("does not send a filter that has not been set (empty values are omitted)", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    await renderReady();

    await waitFor(() => expect(mockOfferings).toHaveBeenCalledTimes(1));
    const args = mockOfferings.mock.calls[0][0];
    expect(args.framework).toBeUndefined();
    expect(args.gradeLevel).toBeUndefined();
    expect(args.subject).toBeUndefined();
    expect(args.courseType).toBeUndefined();
    expect(args.track).toBeUndefined();
  });

  it("resets structured filters and search, but preserves include-inactive", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    const user = userEvent.setup();
    await renderReady();
    await waitFor(() => expect(mockOfferings).toHaveBeenCalledTimes(1));

    await user.click(
      screen.getByRole("checkbox", { name: /include inactive records/i }),
    );
    await waitFor(() => expect(mockOfferings).toHaveBeenCalledTimes(2));

    await user.selectOptions(screen.getByLabelText("Framework"), "10");
    await waitFor(() => expect(mockOfferings).toHaveBeenCalledTimes(3));

    await user.type(
      screen.getByLabelText("Search offerings"),
      "Cluster One",
    );

    await user.click(screen.getByRole("button", { name: /reset filters/i }));

    await waitFor(() => expect(mockOfferings).toHaveBeenCalledTimes(4));
    expect(mockOfferings.mock.calls[3][0]).toMatchObject({
      includeInactive: true,
      framework: undefined,
    });
    expect(screen.getByLabelText("Framework")).toHaveValue("");
    expect(screen.getByLabelText("Search offerings")).toHaveValue("");
    expect(
      screen.getByRole("checkbox", { name: /include inactive records/i }),
    ).toHaveAttribute("data-checked");
  });

  it("filters visible offerings locally by cluster", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    const user = userEvent.setup();
    await renderReady();

    await user.type(
      screen.getByLabelText("Search offerings"),
      "Cluster One",
    );

    expect(screen.getByText("Cluster One")).toBeInTheDocument();
    expect(screen.queryByText("Pioneer")).not.toBeInTheDocument();
    expect(mockOfferings).toHaveBeenCalledTimes(1);
  });

  it("displays Unclassified for a null course type", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    await renderReady();
    expect(await screen.findByText("Unclassified")).toBeInTheDocument();
  });

  it("displays the neutral placeholder for a null track and a blank cluster", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    await renderReady();

    const blankCard = findOfferingCard("Unclassified");
    const placeholders = within(blankCard).getAllByText("—");
    expect(placeholders.length).toBeGreaterThanOrEqual(2);
  });

  it("displays unknown future course-type/track values safely via raw fallback", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    await renderReady();

    const futureCard = findOfferingCard("Pioneer");
    expect(within(futureCard).getByText("FUTURE_TYPE")).toBeInTheDocument();
    expect(within(futureCard).getByText("FUTURE_TRACK")).toBeInTheDocument();
  });

  it("generates course-type and track filter options from loaded data, not a hard-coded enum", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    await renderReady();

    const courseTypeSelect = screen.getByLabelText("Course type");
    const courseTypeLabels = within(courseTypeSelect)
      .getAllByRole("option")
      .map((option) => option.textContent);
    expect(courseTypeLabels).toEqual(["All course types", "Core", "FUTURE_TYPE"]);
    expect(courseTypeLabels).not.toContain("Academic elective");
    expect(courseTypeLabels).not.toContain("Tech-Pro elective");

    const trackSelect = screen.getByLabelText("Track");
    const trackLabels = within(trackSelect)
      .getAllByRole("option")
      .map((option) => option.textContent);
    expect(trackLabels).toEqual(["All tracks", "Academic", "FUTURE_TRACK"]);
    expect(trackLabels).not.toContain("Tech-Pro");
  });

  it("shows a loading state before data resolves", () => {
    mockOfferings.mockReturnValue(new Promise(() => {}));
    render(<CurriculumOfferingsSection />);
    expect(
      screen.getByText("Loading curriculum offerings."),
    ).toBeInTheDocument();
  });

  it("shows an empty state when no offerings are configured", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: [] });
    render(<CurriculumOfferingsSection />);
    expect(
      await screen.findByText("No curriculum offerings have been configured yet."),
    ).toBeInTheDocument();
  });

  it("shows an error state and supports retry", async () => {
    mockOfferings.mockResolvedValueOnce({ ok: false, status: 401 });
    mockOfferings.mockResolvedValueOnce({ ok: true, status: 200, data: OFFERINGS });
    const user = userEvent.setup();
    render(<CurriculumOfferingsSection />);

    expect(
      await screen.findByText("Your session has expired. Sign in again."),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByText("Cluster One")).toBeInTheDocument();
    expect(mockOfferings).toHaveBeenCalledTimes(2);
  });

  it("renders no permanent-delete control for active offerings", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    await renderReady();

    expect(within(findOfferingCard("Cluster One")).queryByRole("button", { name: /delete/i })).not.toBeInTheDocument();
  });

  it("shows an Add curriculum offering action", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    await renderReady();
    expect(
      screen.getByRole("button", { name: /add curriculum offering/i }),
    ).toBeInTheDocument();
  });

  it("opens the create form when Add curriculum offering is clicked", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    const user = userEvent.setup();
    await renderReady();

    await user.click(
      screen.getByRole("button", { name: /add curriculum offering/i }),
    );

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Add curriculum offering")).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^framework/i)).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^grade level/i)).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^subject/i)).toBeInTheDocument();
  });

  it("loads framework, grade level, and subject options with includeInactive:true when the dialog opens", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    const user = userEvent.setup();
    await renderReady();
    mockFrameworkOptions.mockClear();
    mockGradeLevelOptions.mockClear();
    mockSubjectOptions.mockClear();

    await user.click(
      screen.getByRole("button", { name: /add curriculum offering/i }),
    );

    await waitFor(() => expect(mockFrameworkOptions).toHaveBeenCalledTimes(1));
    expect(mockFrameworkOptions.mock.calls[0][0]).toEqual({ includeInactive: true });
    expect(mockGradeLevelOptions.mock.calls[0][0]).toEqual({ includeInactive: true });
    expect(mockSubjectOptions.mock.calls[0][0]).toEqual({ includeInactive: true });
  });

  it("labels inactive framework, grade level, and subject options and keeps them selectable", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    const user = userEvent.setup();
    await renderReady();

    await user.click(
      screen.getByRole("button", { name: /add curriculum offering/i }),
    );
    const dialog = await screen.findByRole("dialog");

    const frameworkSelect = within(dialog).getByLabelText(/^framework/i);
    expect(
      await within(frameworkSelect).findByRole("option", {
        name: "FW-B — Framework Beta — Inactive",
      }),
    ).toBeInTheDocument();

    const gradeLevelSelect = within(dialog).getByLabelText(/^grade level/i);
    expect(
      await within(gradeLevelSelect).findByRole("option", {
        name: "Level B — Inactive",
      }),
    ).toBeInTheDocument();
  });

  it("disables submission until framework, grade level, and subject options finish loading", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    let resolveFrameworks: (
      value: FrameworkListResult | PromiseLike<FrameworkListResult>,
    ) => void = () => {};
    mockFrameworkOptions.mockReturnValue(
      new Promise<FrameworkListResult>((resolve) => {
        resolveFrameworks = resolve;
      }),
    );
    const user = userEvent.setup();
    await renderReady();

    await user.click(
      screen.getByRole("button", { name: /add curriculum offering/i }),
    );
    const dialog = await screen.findByRole("dialog");

    expect(
      within(dialog).getByRole("button", { name: /create offering/i }),
    ).toBeDisabled();

    resolveFrameworks({ ok: true, status: 200, data: FRAMEWORK_OPTIONS });
    await waitFor(() =>
      expect(
        within(dialog).getByRole("button", { name: /create offering/i }),
      ).not.toBeDisabled(),
    );
  });

  it("shows a usable error state with retry when a lookup fails to load", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    const user = userEvent.setup();
    await renderReady();
    // The section's own filter dropdown already consumed the default
    // resolved value on mount — queue the failure (then a recovery) only
    // for the dialog's own lookup fetch, which fires next, when it opens.
    mockSubjectOptions.mockResolvedValueOnce({ ok: false, status: 503 });
    mockSubjectOptions.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: SUBJECT_OPTIONS,
    });

    await user.click(
      screen.getByRole("button", { name: /add curriculum offering/i }),
    );
    const dialog = await screen.findByRole("dialog");

    expect(
      await within(dialog).findByText(
        "We could not load framework, grade level, or subject options.",
      ),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: /try again/i }));

    await waitFor(() =>
      expect(
        within(dialog).getByRole("button", { name: /create offering/i }),
      ).not.toBeDisabled(),
    );
  });

  it("requires framework, grade level, and subject before submitting", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    const user = userEvent.setup();
    await renderReady();

    await user.click(
      screen.getByRole("button", { name: /add curriculum offering/i }),
    );
    const dialog = await screen.findByRole("dialog");
    await waitFor(() =>
      expect(
        within(dialog).getByRole("button", { name: /create offering/i }),
      ).not.toBeDisabled(),
    );
    await user.click(
      within(dialog).getByRole("button", { name: /create offering/i }),
    );

    expect(within(dialog).getByText("Select a framework.")).toBeInTheDocument();
    expect(within(dialog).getByText("Select a grade level.")).toBeInTheDocument();
    expect(within(dialog).getByText("Select a subject.")).toBeInTheDocument();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("hides Track and Cluster for Unclassified and Core", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    const user = userEvent.setup();
    await renderReady();

    await user.click(
      screen.getByRole("button", { name: /add curriculum offering/i }),
    );
    const dialog = await screen.findByRole("dialog");
    await waitFor(() =>
      expect(
        within(dialog).getByRole("button", { name: /create offering/i }),
      ).not.toBeDisabled(),
    );

    expect(within(dialog).queryByLabelText(/^track/i)).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/^cluster/i)).not.toBeInTheDocument();

    await user.selectOptions(
      within(dialog).getByLabelText(/^course type/i),
      "CORE",
    );
    expect(within(dialog).queryByLabelText(/^track/i)).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/^cluster/i)).not.toBeInTheDocument();
  });

  it("shows a locked Academic track and required Cluster for Academic elective", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    const user = userEvent.setup();
    await renderReady();

    await user.click(
      screen.getByRole("button", { name: /add curriculum offering/i }),
    );
    const dialog = await screen.findByRole("dialog");
    await waitFor(() =>
      expect(
        within(dialog).getByRole("button", { name: /create offering/i }),
      ).not.toBeDisabled(),
    );

    await user.selectOptions(
      within(dialog).getByLabelText(/^course type/i),
      "ACADEMIC_ELECTIVE",
    );

    const trackSelect = within(dialog).getByLabelText(/^track/i);
    expect(trackSelect).toBeDisabled();
    expect(trackSelect).toHaveValue("ACADEMIC");
    expect(within(dialog).getByLabelText(/^cluster/i)).toBeInTheDocument();
  });

  it("shows a locked Tech-Pro track and required Cluster for Tech-Pro elective", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    const user = userEvent.setup();
    await renderReady();

    await user.click(
      screen.getByRole("button", { name: /add curriculum offering/i }),
    );
    const dialog = await screen.findByRole("dialog");
    await waitFor(() =>
      expect(
        within(dialog).getByRole("button", { name: /create offering/i }),
      ).not.toBeDisabled(),
    );

    await user.selectOptions(
      within(dialog).getByLabelText(/^course type/i),
      "TECH_PRO_ELECTIVE",
    );

    const trackSelect = within(dialog).getByLabelText(/^track/i);
    expect(trackSelect).toBeDisabled();
    expect(trackSelect).toHaveValue("TECH_PRO");
    expect(within(dialog).getByLabelText(/^cluster/i)).toBeInTheDocument();
  });

  it("requires a cluster for an elective course type", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    const user = userEvent.setup();
    await renderReady();

    await user.click(
      screen.getByRole("button", { name: /add curriculum offering/i }),
    );
    const dialog = await screen.findByRole("dialog");
    await waitFor(() =>
      expect(
        within(dialog).getByRole("button", { name: /create offering/i }),
      ).not.toBeDisabled(),
    );
    await user.selectOptions(within(dialog).getByLabelText(/^framework/i), "10");
    await user.selectOptions(within(dialog).getByLabelText(/^grade level/i), "30");
    await user.selectOptions(within(dialog).getByLabelText(/^subject/i), "20");
    await user.selectOptions(
      within(dialog).getByLabelText(/^course type/i),
      "ACADEMIC_ELECTIVE",
    );
    await user.click(
      within(dialog).getByRole("button", { name: /create offering/i }),
    );

    expect(
      within(dialog).getByText("Enter a cluster for this elective."),
    ).toBeInTheDocument();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("creates a curriculum offering and refreshes the list on success", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    mockCreate.mockResolvedValue({ ok: true, status: 201, data: OFFERING_CORE });
    const user = userEvent.setup();
    await renderReady();
    await waitFor(() => expect(mockOfferings).toHaveBeenCalledTimes(1));

    await user.click(
      screen.getByRole("button", { name: /add curriculum offering/i }),
    );
    const dialog = await screen.findByRole("dialog");
    await waitFor(() =>
      expect(
        within(dialog).getByRole("button", { name: /create offering/i }),
      ).not.toBeDisabled(),
    );
    await user.selectOptions(within(dialog).getByLabelText(/^framework/i), "10");
    await user.selectOptions(within(dialog).getByLabelText(/^grade level/i), "30");
    await user.selectOptions(within(dialog).getByLabelText(/^subject/i), "20");
    await user.selectOptions(
      within(dialog).getByLabelText(/^course type/i),
      "CORE",
    );
    await user.click(
      within(dialog).getByRole("button", { name: /create offering/i }),
    );

    await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
    expect(mockCreate.mock.calls[0][0]).toEqual({
      framework: 10,
      subject: 20,
      grade_level: 30,
      course_type: "CORE",
      track: null,
      cluster: "",
      is_active: true,
    });
    await waitFor(() => expect(mockOfferings).toHaveBeenCalledTimes(2));
    expect(
      await screen.findByText("Curriculum offering created."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows a composite-uniqueness error in the dialog summary, not on a single field", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    mockCreate.mockResolvedValue({
      ok: false,
      status: 400,
      fieldErrors: {},
      nonFieldError:
        "The fields framework, subject, grade_level must make a unique set.",
    });
    const user = userEvent.setup();
    await renderReady();

    await user.click(
      screen.getByRole("button", { name: /add curriculum offering/i }),
    );
    const dialog = await screen.findByRole("dialog");
    await waitFor(() =>
      expect(
        within(dialog).getByRole("button", { name: /create offering/i }),
      ).not.toBeDisabled(),
    );
    await user.selectOptions(within(dialog).getByLabelText(/^framework/i), "10");
    await user.selectOptions(within(dialog).getByLabelText(/^grade level/i), "30");
    await user.selectOptions(within(dialog).getByLabelText(/^subject/i), "20");
    await user.click(
      within(dialog).getByRole("button", { name: /create offering/i }),
    );

    expect(
      await within(dialog).findByText(
        "The fields framework, subject, grade_level must make a unique set.",
      ),
    ).toBeInTheDocument();
  });

  it("preloads relationship, course-type, and status fields in the edit form", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: [OFFERING_EDIT_BASE] });
    const user = userEvent.setup();
    await renderReady();

    await user.click(await screen.findByRole("button", { name: /edit/i }));

    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(within(dialog).getByLabelText(/^framework/i)).toHaveValue("10"));
    expect(within(dialog).getByLabelText(/^grade level/i)).toHaveValue("30");
    expect(within(dialog).getByLabelText(/^subject/i)).toHaveValue("20");
    expect(within(dialog).getByLabelText(/^course type/i)).toHaveValue("CORE");
    expect(within(dialog).getByRole("checkbox", { name: "Active" })).toBeChecked();
  });

  it("sends only changed relationship fields as numeric ids on edit", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: [OFFERING_EDIT_BASE] });
    mockUpdate.mockResolvedValue({
      ok: true,
      status: 200,
      data: { ...OFFERING_EDIT_BASE, grade_level: { id: 31, name: "Level B", position: 10 } },
    });
    const user = userEvent.setup();
    await renderReady();

    await user.click(await screen.findByRole("button", { name: /edit/i }));
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(within(dialog).getByLabelText(/^framework/i)).toHaveValue("10"));

    await user.selectOptions(within(dialog).getByLabelText(/^grade level/i), "31");
    await user.click(
      within(dialog).getByRole("button", { name: /save changes/i }),
    );

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));
    expect(mockUpdate.mock.calls[0]).toEqual([
      5,
      { grade_level: 31 },
      expect.anything(),
    ]);
  });

  it("changing from an elective to Core clears track and cluster on submit", async () => {
    const electiveOffering = {
      ...OFFERING_EDIT_BASE,
      course_type: "ACADEMIC_ELECTIVE",
      track: "ACADEMIC",
      cluster: "STEM",
    };
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: [electiveOffering] });
    mockUpdate.mockResolvedValue({
      ok: true,
      status: 200,
      data: { ...electiveOffering, course_type: "CORE", track: null, cluster: "" },
    });
    const user = userEvent.setup();
    await renderReady();

    await user.click(await screen.findByRole("button", { name: /edit/i }));
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(within(dialog).getByLabelText(/^framework/i)).toHaveValue("10"));

    await user.selectOptions(
      within(dialog).getByLabelText(/^course type/i),
      "CORE",
    );
    await user.click(
      within(dialog).getByRole("button", { name: /save changes/i }),
    );

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));
    expect(mockUpdate.mock.calls[0]).toEqual([
      5,
      { course_type: "CORE", track: null, cluster: "" },
      expect.anything(),
    ]);
  });

  it("changing from an elective to Unclassified clears track and cluster on submit", async () => {
    const electiveOffering = {
      ...OFFERING_EDIT_BASE,
      course_type: "TECH_PRO_ELECTIVE",
      track: "TECH_PRO",
      cluster: "Robotics",
    };
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: [electiveOffering] });
    mockUpdate.mockResolvedValue({
      ok: true,
      status: 200,
      data: { ...electiveOffering, course_type: null, track: null, cluster: "" },
    });
    const user = userEvent.setup();
    await renderReady();

    await user.click(await screen.findByRole("button", { name: /edit/i }));
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(within(dialog).getByLabelText(/^framework/i)).toHaveValue("10"));

    await user.selectOptions(
      within(dialog).getByLabelText(/^course type/i),
      "",
    );
    await user.click(
      within(dialog).getByRole("button", { name: /save changes/i }),
    );

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));
    expect(mockUpdate.mock.calls[0]).toEqual([
      5,
      { course_type: null, track: null, cluster: "" },
      expect.anything(),
    ]);
  });

  it("changing Core to Academic elective submits the locked track and trimmed cluster", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: [OFFERING_EDIT_BASE] });
    mockUpdate.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        ...OFFERING_EDIT_BASE,
        course_type: "ACADEMIC_ELECTIVE",
        track: "ACADEMIC",
        cluster: "STEM Cluster",
      },
    });
    const user = userEvent.setup();
    await renderReady();

    await user.click(await screen.findByRole("button", { name: /edit/i }));
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(within(dialog).getByLabelText(/^framework/i)).toHaveValue("10"));

    await user.selectOptions(
      within(dialog).getByLabelText(/^course type/i),
      "ACADEMIC_ELECTIVE",
    );
    const clusterField = within(dialog).getByLabelText(/^cluster/i);
    await user.type(clusterField, "  STEM Cluster  ");
    await user.click(
      within(dialog).getByRole("button", { name: /save changes/i }),
    );

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));
    expect(mockUpdate.mock.calls[0]).toEqual([
      5,
      { course_type: "ACADEMIC_ELECTIVE", track: "ACADEMIC", cluster: "STEM Cluster" },
      expect.anything(),
    ]);
  });

  it("disables Save when nothing has changed in the edit form", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: [OFFERING_EDIT_BASE] });
    const user = userEvent.setup();
    await renderReady();

    await user.click(await screen.findByRole("button", { name: /edit/i }));
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(within(dialog).getByLabelText(/^framework/i)).toHaveValue("10"));

    expect(
      within(dialog).getByRole("button", { name: /save changes/i }),
    ).toBeDisabled();
  });

  it("disables Close, Cancel, primary action, and fields while pending", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    mockCreate.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    await renderReady();

    await user.click(
      screen.getByRole("button", { name: /add curriculum offering/i }),
    );
    const dialog = await screen.findByRole("dialog");
    await waitFor(() =>
      expect(
        within(dialog).getByRole("button", { name: /create offering/i }),
      ).not.toBeDisabled(),
    );
    await user.selectOptions(within(dialog).getByLabelText(/^framework/i), "10");
    await user.selectOptions(within(dialog).getByLabelText(/^grade level/i), "30");
    await user.selectOptions(within(dialog).getByLabelText(/^subject/i), "20");
    await user.click(
      within(dialog).getByRole("button", { name: /create offering/i }),
    );

    expect(within(dialog).getByRole("button", { name: /close/i })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(
      within(dialog).getByRole("button", { name: /creating…/i }),
    ).toBeDisabled();
    expect(within(dialog).getByLabelText(/^framework/i)).toBeDisabled();
  });

  it("prevents a duplicate submission while a request is pending", async () => {
    let resolveCreate: (
      value:
        | CreateCurriculumSubjectResult
        | PromiseLike<CreateCurriculumSubjectResult>,
    ) => void = () => {};
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    mockCreate.mockReturnValue(
      new Promise<CreateCurriculumSubjectResult>((resolve) => {
        resolveCreate = resolve;
      }),
    );
    const user = userEvent.setup();
    await renderReady();

    await user.click(
      screen.getByRole("button", { name: /add curriculum offering/i }),
    );
    const dialog = await screen.findByRole("dialog");
    await waitFor(() =>
      expect(
        within(dialog).getByRole("button", { name: /create offering/i }),
      ).not.toBeDisabled(),
    );
    await user.selectOptions(within(dialog).getByLabelText(/^framework/i), "10");
    await user.selectOptions(within(dialog).getByLabelText(/^grade level/i), "30");
    await user.selectOptions(within(dialog).getByLabelText(/^subject/i), "20");
    const submitButton = within(dialog).getByRole("button", {
      name: /create offering/i,
    });
    await user.click(submitButton);
    await user.click(submitButton);

    expect(mockCreate).toHaveBeenCalledTimes(1);
    resolveCreate({ ok: true, status: 201, data: OFFERING_CORE });
  });

  it("does not show Delete for an active offering", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    await renderReady();
    const activeRow = findOfferingCard("Cluster One");
    expect(within(activeRow).queryByRole("button", { name: /delete/i })).not.toBeInTheDocument();
  });

  it("shows Delete for an inactive offering", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    await renderReady();
    const inactiveRow = findOfferingCard("Level B");
    expect(within(inactiveRow).getByRole("button", { name: /delete/i })).toBeInTheDocument();
  });

  it("opens deletion, previews the correct id, and passes an AbortSignal", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    mockPreviewDeletion.mockResolvedValue({ ok: true, status: 200, data: ALLOWED_DELETION_PREVIEW });
    const user = userEvent.setup();
    await renderReady();
    const inactiveRow = findOfferingCard("Level B");
    await user.click(within(inactiveRow).getByRole("button", { name: /delete/i }));
    const dialog = await screen.findByRole("dialog", { name: /permanently delete curriculum offering/i });
    expect(within(dialog).getByText(/FW-B.*Subject Two.*Level B/)).toBeInTheDocument();
    await waitFor(() => expect(mockPreviewDeletion).toHaveBeenCalledTimes(1));
    expect(mockPreviewDeletion.mock.calls[0][0]).toBe(2);
    expect(mockPreviewDeletion.mock.calls[0][1]).toBeInstanceOf(AbortSignal);
  });

  it("blocks deletion for backend-reported assessments and linked skills", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: [OFFERING_BLANK] });
    mockPreviewDeletion.mockResolvedValue({
      ok: true, status: 200,
      data: { ...ALLOWED_DELETION_PREVIEW, has_blockers: true, blocker_count: 2, can_delete: false,
        dependencies: [{ code: "assessments", label: "Assessments", count: 1 }, { code: "skills", label: "Linked skills", count: 1 }] },
    });
    const user = userEvent.setup();
    await renderReady();
    await user.click(within(findOfferingCard("Level B")).getByRole("button", { name: /delete/i }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Assessments \(1\)/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Linked skills \(1\)/)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /permanently delete/i })).toBeDisabled();
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("deletes the offering, reloads, closes, and announces success", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: [OFFERING_BLANK] });
    mockPreviewDeletion.mockResolvedValue({ ok: true, status: 200, data: ALLOWED_DELETION_PREVIEW });
    mockDelete.mockResolvedValue({ ok: true, status: 204 });
    const user = userEvent.setup();
    await renderReady();
    await user.click(within(findOfferingCard("Level B")).getByRole("button", { name: /delete/i }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: /permanently delete/i }));
    await waitFor(() => expect(mockDelete).toHaveBeenCalledTimes(1));
    expect(mockDelete.mock.calls[0][0]).toBe(2);
    expect(mockDelete.mock.calls[0][1]).toBeInstanceOf(AbortSignal);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(await screen.findByText("Curriculum offering deleted permanently.")).toBeInTheDocument();
    await waitFor(() => expect(mockOfferings).toHaveBeenCalledTimes(2));
  });

  it("keeps the offering and dialog when deletion fails", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: [OFFERING_BLANK] });
    mockPreviewDeletion.mockResolvedValue({ ok: true, status: 200, data: ALLOWED_DELETION_PREVIEW });
    mockDelete.mockResolvedValue({ ok: false, status: 500, error: { status: 500, code: null, detail: "We could not delete the curriculum offering. Please try again.", blocker_count: null, dependencies: [] } });
    const user = userEvent.setup();
    await renderReady();
    await user.click(within(findOfferingCard("Level B")).getByRole("button", { name: /delete/i }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: /permanently delete/i }));
    await within(dialog).findByText("We could not delete the curriculum offering. Please try again.");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(within(dialog).getByText(/FW-B.*Subject Two.*Level B/)).toBeInTheDocument();
    expect(mockOfferings).toHaveBeenCalledTimes(1);
  });

  it("requires confirmation before deactivating an active offering", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    mockUpdate.mockResolvedValue({
      ok: true,
      status: 200,
      data: { ...OFFERING_CORE, is_active: false },
    });
    const user = userEvent.setup();
    await renderReady();

    const row = findOfferingCard("Cluster One");
    await user.click(within(row).getByRole("button", { name: /deactivate/i }));

    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByText(/deactivate curriculum offering/i),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Deactivate" }));

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));
    expect(mockUpdate.mock.calls[0]).toEqual([
      1,
      { is_active: false },
      expect.anything(),
    ]);
  });

  it("requires confirmation before activating an inactive offering", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    mockUpdate.mockResolvedValue({
      ok: true,
      status: 200,
      data: { ...OFFERING_BLANK, is_active: true },
    });
    const user = userEvent.setup();
    await renderReady();

    const row = findOfferingCard("Unclassified");
    await user.click(within(row).getByRole("button", { name: /activate/i }));

    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByText(/activate curriculum offering/i),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Activate" }));

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));
    expect(mockUpdate.mock.calls[0]).toEqual([
      2,
      { is_active: true },
      expect.anything(),
    ]);
  });

  it("leaves the visible status badge unchanged when activation fails", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    mockUpdate.mockResolvedValue({
      ok: false,
      status: 500,
      fieldErrors: {},
      nonFieldError: null,
    });
    const user = userEvent.setup();
    await renderReady();

    const row = findOfferingCard("Cluster One");
    expect(within(row).getByText("Active")).toBeInTheDocument();

    await user.click(within(row).getByRole("button", { name: /deactivate/i }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Deactivate" }));

    await within(dialog).findByText(
      "We could not update this curriculum offering. Please try again.",
    );
    expect(mockOfferings).toHaveBeenCalledTimes(1);
    expect(within(row).getByText("Active")).toBeInTheDocument();
  });
});
