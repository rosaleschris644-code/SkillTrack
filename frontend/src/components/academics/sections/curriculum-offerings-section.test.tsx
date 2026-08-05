import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/lib/academics/client", () => ({
  loadCurriculumFrameworkList: vi.fn(),
  loadGradeLevelList: vi.fn(),
  loadSubjectList: vi.fn(),
  loadCurriculumSubjectList: vi.fn(),
}));

import { CurriculumOfferingsSection } from "@/components/academics/sections/curriculum-offerings-section";
import {
  loadCurriculumFrameworkList,
  loadCurriculumSubjectList,
  loadGradeLevelList,
  loadSubjectList,
} from "@/lib/academics/client";

const mockFrameworkOptions = vi.mocked(loadCurriculumFrameworkList);
const mockGradeLevelOptions = vi.mocked(loadGradeLevelList);
const mockSubjectOptions = vi.mocked(loadSubjectList);
const mockOfferings = vi.mocked(loadCurriculumSubjectList);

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

beforeEach(() => {
  mockFrameworkOptions.mockReset();
  mockGradeLevelOptions.mockReset();
  mockSubjectOptions.mockReset();
  mockOfferings.mockReset();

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

  it("renders no create, edit, or delete controls", async () => {
    mockOfferings.mockResolvedValue({ ok: true, status: 200, data: OFFERINGS });
    await renderReady();

    expect(
      screen.queryByRole("button", {
        name: /^(add|create|edit|delete|activate|deactivate)/i,
      }),
    ).not.toBeInTheDocument();
  });
});
