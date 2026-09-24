import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/lib/academics/client", () => ({
  loadSubjectList: vi.fn(),
  createSubject: vi.fn(),
  updateSubject: vi.fn(),
  previewSubjectDeletion: vi.fn(),
  deleteSubject: vi.fn(),
}));

import { SubjectsSection } from "@/components/academics/sections/subjects-section";
import {
  createSubject,
  deleteSubject,
  loadSubjectList,
  previewSubjectDeletion,
  updateSubject,
} from "@/lib/academics/client";

const mockLoad = vi.mocked(loadSubjectList);
const mockCreate = vi.mocked(createSubject);
const mockUpdate = vi.mocked(updateSubject);
const mockPreviewDeletion = vi.mocked(previewSubjectDeletion);
const mockDelete = vi.mocked(deleteSubject);

type CreateSubjectResult = Awaited<ReturnType<typeof createSubject>>;

const SUBJECTS = [
  {
    id: 1,
    name: "Subject One",
    parent_subject: null,
    parent_subject_name: null,
    is_active: true,
  },
  {
    id: 2,
    name: "Subject Two",
    parent_subject: 1,
    parent_subject_name: "Subject One",
    is_active: false,
  },
];

const ALLOWED_DELETION_PREVIEW = {
  resource_type: "subject" as const,
  resource_id: 2,
  is_active: false,
  requires_deactivation: false,
  has_blockers: false,
  blocker_count: 0,
  can_delete: true,
  dependencies: [],
};

beforeEach(() => {
  mockLoad.mockReset();
  mockCreate.mockReset();
  mockUpdate.mockReset();
  mockPreviewDeletion.mockReset();
  mockDelete.mockReset();
});

describe("SubjectsSection", () => {
  it("shows a loading state before data resolves", () => {
    mockLoad.mockReturnValue(new Promise(() => {}));
    render(<SubjectsSection />);
    expect(screen.getByText("Loading subjects.")).toBeInTheDocument();
  });

  it("renders a compact root subject record with parent metadata and actions", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    render(<SubjectsSection />);

    await screen.findByText("Subject One");
    const rootRow = screen.getByText("Subject One").closest("li");
    expect(rootRow).not.toBeNull();
    expect(rootRow!.querySelector("article")).toBeInTheDocument();
    expect(within(rootRow!).getByText("Root")).toBeInTheDocument();
    expect(within(rootRow!).getByText("None")).toBeInTheDocument();
    expect(
      within(rootRow!).getByRole("group", { name: "Actions for Subject One" }),
    ).toBeInTheDocument();
  });

  it("renders a component subject as Component with its parent name", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    render(<SubjectsSection />);

    await screen.findByText("Subject Two");
    const componentCard = screen.getByText("Subject Two").closest("li");
    expect(componentCard).not.toBeNull();
    expect(within(componentCard!).getByText("Component")).toBeInTheDocument();
    expect(componentCard).toHaveTextContent("Parent: Subject One");
  });

  it("renders readable Active/Inactive states", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    render(<SubjectsSection />);

    await screen.findByText("Subject One");
    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.getByText("Inactive")).toBeInTheDocument();
  });

  it("searches by subject name", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    const user = userEvent.setup();
    render(<SubjectsSection />);
    await screen.findByText("Subject One");

    await user.type(screen.getByLabelText("Search subjects"), "Two");

    expect(screen.queryByText("Subject One")).not.toBeInTheDocument();
    expect(screen.getByText("Subject Two")).toBeInTheDocument();
  });

  it("searches by parent name", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    const user = userEvent.setup();
    render(<SubjectsSection />);
    await screen.findByText("Subject One");

    await user.type(screen.getByLabelText("Search subjects"), "Subject One");

    expect(screen.getByText("Subject One")).toBeInTheDocument();
    expect(screen.getByText("Subject Two")).toBeInTheDocument();
  });

  it("requests active-only data by default and re-requests on include-inactive", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    const user = userEvent.setup();
    render(<SubjectsSection />);

    await waitFor(() => expect(mockLoad).toHaveBeenCalledTimes(1));
    expect(mockLoad.mock.calls[0][0]).toEqual({ includeInactive: false });

    await user.click(
      screen.getByRole("checkbox", { name: /include inactive records/i }),
    );
    await waitFor(() => expect(mockLoad).toHaveBeenCalledTimes(2));
    expect(mockLoad.mock.calls[1][0]).toEqual({ includeInactive: true });
  });

  it("shows an empty state when no subjects are configured", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: [] });
    render(<SubjectsSection />);
    expect(
      await screen.findByText("No subjects have been configured yet."),
    ).toBeInTheDocument();
  });

  it("shows an error state and supports retry", async () => {
    mockLoad.mockResolvedValueOnce({ ok: false, status: 503 });
    mockLoad.mockResolvedValueOnce({ ok: true, status: 200, data: SUBJECTS });
    const user = userEvent.setup();
    render(<SubjectsSection />);

    expect(
      await screen.findByText(
        "SkillTrack is temporarily unavailable. Please try again.",
      ),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByText("Subject One")).toBeInTheDocument();
    expect(mockLoad).toHaveBeenCalledTimes(2);
  });

  it("does not show Delete for an active subject", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    render(<SubjectsSection />);
    const activeRow = (await screen.findByText("Subject One")).closest("li")!;

    expect(
      within(activeRow).queryByRole("button", { name: /delete/i }),
    ).not.toBeInTheDocument();
  });

  it("shows Delete for an inactive subject", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    render(<SubjectsSection />);
    const inactiveRow = (await screen.findByText("Subject Two")).closest(
      "li",
    )!;

    expect(
      within(inactiveRow).getByRole("button", { name: /delete/i }),
    ).toBeInTheDocument();
  });

  it("opens the deletion dialog for the clicked subject and previews with the correct id and an AbortSignal", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    mockPreviewDeletion.mockResolvedValue({
      ok: true,
      status: 200,
      data: ALLOWED_DELETION_PREVIEW,
    });
    const user = userEvent.setup();
    render(<SubjectsSection />);
    const inactiveRow = (await screen.findByText("Subject Two")).closest(
      "li",
    )!;

    await user.click(
      within(inactiveRow).getByRole("button", { name: /delete/i }),
    );

    const dialog = await screen.findByRole("dialog", {
      name: /permanently delete subject/i,
    });
    expect(within(dialog).getByText(/Subject Two/)).toBeInTheDocument();
    await waitFor(() => expect(mockPreviewDeletion).toHaveBeenCalledTimes(1));
    expect(mockPreviewDeletion.mock.calls[0][0]).toBe(2);
    expect(mockPreviewDeletion.mock.calls[0][1]).toBeInstanceOf(AbortSignal);
  });

  it("prevents deletion when the preview reports dependent curriculum offerings", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    mockPreviewDeletion.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        ...ALLOWED_DELETION_PREVIEW,
        has_blockers: true,
        blocker_count: 2,
        can_delete: false,
        dependencies: [
          {
            code: "curriculum_subject_offerings",
            label: "Curriculum offerings",
            count: 2,
          },
        ],
      },
    });
    const user = userEvent.setup();
    render(<SubjectsSection />);
    const inactiveRow = (await screen.findByText("Subject Two")).closest(
      "li",
    )!;
    await user.click(
      within(inactiveRow).getByRole("button", { name: /delete/i }),
    );

    const dialog = await screen.findByRole("dialog");
    expect(
      await within(dialog).findByText("Curriculum offerings (2)"),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: /permanently delete/i }),
    ).toBeDisabled();
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("prevents deletion when the preview reports dependent component subjects", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    mockPreviewDeletion.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        ...ALLOWED_DELETION_PREVIEW,
        has_blockers: true,
        blocker_count: 1,
        can_delete: false,
        dependencies: [
          {
            code: "child_subjects",
            label: "Component subjects",
            count: 1,
          },
        ],
      },
    });
    const user = userEvent.setup();
    render(<SubjectsSection />);
    const inactiveRow = (await screen.findByText("Subject Two")).closest(
      "li",
    )!;
    await user.click(
      within(inactiveRow).getByRole("button", { name: /delete/i }),
    );

    const dialog = await screen.findByRole("dialog");
    expect(
      await within(dialog).findByText("Component subjects (1)"),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: /permanently delete/i }),
    ).toBeDisabled();
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("prevents deletion when the preview reports dependent teaching classes", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    mockPreviewDeletion.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        ...ALLOWED_DELETION_PREVIEW,
        has_blockers: true,
        blocker_count: 5,
        can_delete: false,
        dependencies: [
          {
            code: "teaching_classes",
            label: "Teaching classes",
            count: 5,
          },
        ],
      },
    });
    const user = userEvent.setup();
    render(<SubjectsSection />);
    const inactiveRow = (await screen.findByText("Subject Two")).closest(
      "li",
    )!;
    await user.click(
      within(inactiveRow).getByRole("button", { name: /delete/i }),
    );

    const dialog = await screen.findByRole("dialog");
    expect(
      await within(dialog).findByText("Teaching classes (5)"),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: /permanently delete/i }),
    ).toBeDisabled();
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("deletes the subject, refreshes the list, and shows a success banner", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    mockPreviewDeletion.mockResolvedValue({
      ok: true,
      status: 200,
      data: ALLOWED_DELETION_PREVIEW,
    });
    mockDelete.mockResolvedValue({ ok: true, status: 204 });
    const user = userEvent.setup();
    render(<SubjectsSection />);
    await waitFor(() => expect(mockLoad).toHaveBeenCalledTimes(1));
    const inactiveRow = (await screen.findByText("Subject Two")).closest(
      "li",
    )!;
    await user.click(
      within(inactiveRow).getByRole("button", { name: /delete/i }),
    );

    const dialog = await screen.findByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: /permanently delete/i }),
    );

    await waitFor(() => expect(mockDelete).toHaveBeenCalledTimes(1));
    expect(mockDelete.mock.calls[0][0]).toBe(2);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(
      await screen.findByText("Subject deleted permanently."),
    ).toBeInTheDocument();
    await waitFor(() => expect(mockLoad).toHaveBeenCalledTimes(2));
  });

  it("keeps the subject visible when deletion fails", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    mockPreviewDeletion.mockResolvedValue({
      ok: true,
      status: 200,
      data: ALLOWED_DELETION_PREVIEW,
    });
    mockDelete.mockResolvedValue({
      ok: false,
      status: 500,
      error: {
        status: 500,
        code: null,
        detail: "We could not delete the subject. Please try again.",
        blocker_count: null,
        dependencies: [],
      },
    });
    const user = userEvent.setup();
    render(<SubjectsSection />);
    const inactiveRow = (await screen.findByText("Subject Two")).closest(
      "li",
    )!;
    await user.click(
      within(inactiveRow).getByRole("button", { name: /delete/i }),
    );

    const dialog = await screen.findByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: /permanently delete/i }),
    );

    await screen.findByText(
      "We could not delete the subject. Please try again.",
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Subject Two")).toBeInTheDocument();
    expect(mockLoad).toHaveBeenCalledTimes(1);
  });

  it("shows an Add subject action", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    render(<SubjectsSection />);
    expect(
      await screen.findByRole("button", { name: /add subject/i }),
    ).toBeInTheDocument();
  });

  it("opens the create form when Add subject is clicked", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    const user = userEvent.setup();
    render(<SubjectsSection />);

    await user.click(
      await screen.findByRole("button", { name: /add subject/i }),
    );

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Add subject")).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^name/i)).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/parent subject/i)).toBeInTheDocument();
  });

  it("defaults Active to true and parent to No parent subject in the create form", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    const user = userEvent.setup();
    render(<SubjectsSection />);
    await user.click(
      await screen.findByRole("button", { name: /add subject/i }),
    );

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("checkbox", { name: "Active" })).toBeChecked();
    expect(within(dialog).getByLabelText(/parent subject/i)).toHaveValue("");
  });

  it("loads parent options with includeInactive:true, independent of the list toggle", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    const user = userEvent.setup();
    render(<SubjectsSection />);
    await waitFor(() => expect(mockLoad).toHaveBeenCalledTimes(1));
    expect(mockLoad.mock.calls[0][0]).toEqual({ includeInactive: false });

    await user.click(
      await screen.findByRole("button", { name: /add subject/i }),
    );

    await waitFor(() => expect(mockLoad).toHaveBeenCalledTimes(2));
    expect(mockLoad.mock.calls[1][0]).toEqual({ includeInactive: true });
  });

  it("labels an inactive parent option and includes it as selectable", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    const user = userEvent.setup();
    render(<SubjectsSection />);
    await user.click(
      await screen.findByRole("button", { name: /add subject/i }),
    );

    const dialog = await screen.findByRole("dialog");
    const parentSelect = within(dialog).getByLabelText(/parent subject/i);
    expect(
      within(parentSelect).getByRole("option", { name: "Subject One" }),
    ).toBeInTheDocument();
    expect(
      within(parentSelect).getByRole("option", {
        name: "Subject Two — Inactive",
      }),
    ).toBeInTheDocument();
  });

  it("creates a subject and refreshes the list on success", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    mockCreate.mockResolvedValue({
      ok: true,
      status: 201,
      data: {
        id: 3,
        name: "Geography",
        parent_subject: null,
        parent_subject_name: null,
        is_active: true,
      },
    });
    const user = userEvent.setup();
    render(<SubjectsSection />);
    await waitFor(() => expect(mockLoad).toHaveBeenCalledTimes(1));

    await user.click(
      await screen.findByRole("button", { name: /add subject/i }),
    );
    // Opening the create dialog triggers its own independent
    // includeInactive:true fetch for the parent-subject Select options.
    await waitFor(() => expect(mockLoad).toHaveBeenCalledTimes(2));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/^name/i), "Geography");
    await user.click(
      within(dialog).getByRole("button", { name: /create subject/i }),
    );

    await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
    expect(mockCreate.mock.calls[0][0]).toEqual({
      name: "Geography",
      parent_subject: null,
      is_active: true,
    });
    await waitFor(() => expect(mockLoad).toHaveBeenCalledTimes(3));
    expect(await screen.findByText("Subject created.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("creates a subject with a selected parent", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    mockCreate.mockResolvedValue({
      ok: true,
      status: 201,
      data: {
        id: 3,
        name: "Biology",
        parent_subject: 1,
        parent_subject_name: "Subject One",
        is_active: true,
      },
    });
    const user = userEvent.setup();
    render(<SubjectsSection />);

    await user.click(
      await screen.findByRole("button", { name: /add subject/i }),
    );
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/^name/i), "Biology");
    await user.selectOptions(
      within(dialog).getByLabelText(/parent subject/i),
      "1",
    );
    await user.click(
      within(dialog).getByRole("button", { name: /create subject/i }),
    );

    await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
    expect(mockCreate.mock.calls[0][0]).toEqual({
      name: "Biology",
      parent_subject: 1,
      is_active: true,
    });
  });

  it("requires a name before submitting", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    const user = userEvent.setup();
    render(<SubjectsSection />);

    await user.click(
      await screen.findByRole("button", { name: /add subject/i }),
    );
    const dialog = await screen.findByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: /create subject/i }),
    );

    expect(within(dialog).getByText("Enter a subject name.")).toBeInTheDocument();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("shows a backend name error directly under the Name field", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    mockCreate.mockResolvedValue({
      ok: false,
      status: 400,
      fieldErrors: { name: "A subject with this name already exists." },
      nonFieldError: null,
    });
    const user = userEvent.setup();
    render(<SubjectsSection />);

    await user.click(
      await screen.findByRole("button", { name: /add subject/i }),
    );
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/^name/i), "Subject One");
    await user.click(
      within(dialog).getByRole("button", { name: /create subject/i }),
    );

    const nameField = within(dialog).getByLabelText(/^name/i);
    expect(
      await within(dialog).findByText(
        "A subject with this name already exists.",
      ),
    ).toBeInTheDocument();
    expect(nameField).toHaveAttribute("aria-describedby", "subject-name-error");
  });

  it("shows a backend self-parent error directly under the Parent field", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    mockCreate.mockResolvedValue({
      ok: false,
      status: 400,
      fieldErrors: { parent_subject: "A subject cannot be its own parent." },
      nonFieldError: null,
    });
    const user = userEvent.setup();
    render(<SubjectsSection />);

    await user.click(
      await screen.findByRole("button", { name: /add subject/i }),
    );
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/^name/i), "Science");
    await user.click(
      within(dialog).getByRole("button", { name: /create subject/i }),
    );

    const parentField = within(dialog).getByLabelText(/parent subject/i);
    expect(
      await within(dialog).findByText("A subject cannot be its own parent."),
    ).toBeInTheDocument();
    expect(parentField).toHaveAttribute(
      "aria-describedby",
      "subject-parent-error",
    );
  });

  it("prevents a duplicate submission while a request is pending", async () => {
    let resolveCreate: (
      value: CreateSubjectResult | PromiseLike<CreateSubjectResult>,
    ) => void = () => {};
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    mockCreate.mockReturnValue(
      new Promise<CreateSubjectResult>((resolve) => {
        resolveCreate = resolve;
      }),
    );
    const user = userEvent.setup();
    render(<SubjectsSection />);

    await user.click(
      await screen.findByRole("button", { name: /add subject/i }),
    );
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/^name/i), "Geography");
    const submitButton = within(dialog).getByRole("button", {
      name: /create subject/i,
    });
    await user.click(submitButton);
    await user.click(submitButton);

    expect(mockCreate).toHaveBeenCalledTimes(1);
    resolveCreate({
      ok: true,
      status: 201,
      data: {
        id: 3,
        name: "Geography",
        parent_subject: null,
        parent_subject_name: null,
        is_active: true,
      },
    });
  });

  it("disables Close, Cancel, primary action, and fields while pending", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    mockCreate.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    render(<SubjectsSection />);

    await user.click(
      await screen.findByRole("button", { name: /add subject/i }),
    );
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/^name/i), "Geography");
    await user.click(
      within(dialog).getByRole("button", { name: /create subject/i }),
    );

    expect(within(dialog).getByRole("button", { name: /close/i })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(
      within(dialog).getByRole("button", { name: /creating…/i }),
    ).toBeDisabled();
    expect(within(dialog).getByLabelText(/^name/i)).toBeDisabled();
    expect(within(dialog).getByLabelText(/parent subject/i)).toBeDisabled();
  });

  it("renders a Plus icon on the create-mode primary action", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    const user = userEvent.setup();
    render(<SubjectsSection />);
    await user.click(
      await screen.findByRole("button", { name: /add subject/i }),
    );

    const dialog = await screen.findByRole("dialog");
    const submit = within(dialog).getByRole("button", { name: /create subject/i });
    expect(submit.querySelector("svg.lucide-plus")).not.toBeNull();
    expect(submit.querySelector("svg.lucide-save")).toBeNull();
  });

  it("preloads name, parent, and status in the edit form and excludes itself as a parent option", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    const user = userEvent.setup();
    render(<SubjectsSection />);
    await screen.findByText("Subject Two");

    const row = screen.getByText("Subject Two").closest("li")!;
    await user.click(within(row).getByRole("button", { name: /edit/i }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText(/^name/i)).toHaveValue("Subject Two");
    expect(within(dialog).getByLabelText(/parent subject/i)).toHaveValue("1");
    expect(within(dialog).getByRole("checkbox", { name: "Active" })).not.toBeChecked();

    const parentSelect = within(dialog).getByLabelText(/parent subject/i);
    expect(
      within(parentSelect).queryByRole("option", { name: "Subject Two" }),
    ).not.toBeInTheDocument();
  });

  it("uses a Save icon and Save changes label on the edit-mode primary action", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    const user = userEvent.setup();
    render(<SubjectsSection />);
    await screen.findByText("Subject One");

    const row = screen.getByText("Subject One").closest("li")!;
    await user.click(within(row).getByRole("button", { name: /edit/i }));

    const dialog = await screen.findByRole("dialog");
    const submit = within(dialog).getByRole("button", { name: "Save changes" });
    expect(submit.querySelector("svg.lucide-save")).not.toBeNull();
  });

  it("sends only the changed field on edit", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    mockUpdate.mockResolvedValue({
      ok: true,
      status: 200,
      data: { ...SUBJECTS[0], name: "Subject One Renamed" },
    });
    const user = userEvent.setup();
    render(<SubjectsSection />);
    await screen.findByText("Subject One");

    const row = screen.getByText("Subject One").closest("li")!;
    await user.click(within(row).getByRole("button", { name: /edit/i }));
    const dialog = await screen.findByRole("dialog");
    const nameField = within(dialog).getByLabelText(/^name/i);
    await user.clear(nameField);
    await user.type(nameField, "Subject One Renamed");
    await user.click(
      within(dialog).getByRole("button", { name: /save changes/i }),
    );

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));
    expect(mockUpdate.mock.calls[0]).toEqual([
      1,
      { name: "Subject One Renamed" },
      expect.anything(),
    ]);
  });

  it("submits parent_subject: null when the parent is cleared", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    mockUpdate.mockResolvedValue({
      ok: true,
      status: 200,
      data: { ...SUBJECTS[1], parent_subject: null, parent_subject_name: null },
    });
    const user = userEvent.setup();
    render(<SubjectsSection />);
    await screen.findByText("Subject Two");

    const row = screen.getByText("Subject Two").closest("li")!;
    await user.click(within(row).getByRole("button", { name: /edit/i }));
    const dialog = await screen.findByRole("dialog");
    await user.selectOptions(
      within(dialog).getByLabelText(/parent subject/i),
      "",
    );
    await user.click(
      within(dialog).getByRole("button", { name: /save changes/i }),
    );

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));
    expect(mockUpdate.mock.calls[0]).toEqual([
      2,
      { parent_subject: null },
      expect.anything(),
    ]);
  });

  it("disables Save when nothing has changed in the edit form", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    const user = userEvent.setup();
    render(<SubjectsSection />);
    await screen.findByText("Subject One");

    const row = screen.getByText("Subject One").closest("li")!;
    await user.click(within(row).getByRole("button", { name: /edit/i }));
    const dialog = await screen.findByRole("dialog");

    expect(
      within(dialog).getByRole("button", { name: /save changes/i }),
    ).toBeDisabled();
  });

  it("requires confirmation before deactivating an active subject", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    mockUpdate.mockResolvedValue({
      ok: true,
      status: 200,
      data: { ...SUBJECTS[0], is_active: false },
    });
    const user = userEvent.setup();
    render(<SubjectsSection />);
    await screen.findByText("Subject One");

    const row = screen.getByText("Subject One").closest("li")!;
    await user.click(within(row).getByRole("button", { name: /deactivate/i }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/deactivate subject/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/Subject One/)).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Deactivate" }));

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));
    expect(mockUpdate.mock.calls[0]).toEqual([
      1,
      { is_active: false },
      expect.anything(),
    ]);
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("requires confirmation before activating an inactive subject", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    mockUpdate.mockResolvedValue({
      ok: true,
      status: 200,
      data: { ...SUBJECTS[1], is_active: true },
    });
    const user = userEvent.setup();
    render(<SubjectsSection />);
    await screen.findByText("Subject Two");

    const row = screen.getByText("Subject Two").closest("li")!;
    await user.click(within(row).getByRole("button", { name: /activate/i }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/activate subject/i)).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Activate" }));

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));
    expect(mockUpdate.mock.calls[0]).toEqual([
      2,
      { is_active: true },
      expect.anything(),
    ]);
  });

  it("leaves the visible status badge unchanged when activation fails", async () => {
    mockLoad.mockResolvedValue({ ok: true, status: 200, data: SUBJECTS });
    mockUpdate.mockResolvedValue({
      ok: false,
      status: 500,
      fieldErrors: {},
      nonFieldError: null,
    });
    const user = userEvent.setup();
    render(<SubjectsSection />);
    await screen.findByText("Subject One");

    const row = screen.getByText("Subject One").closest("li")!;
    expect(within(row).getByText("Active")).toBeInTheDocument();

    await user.click(within(row).getByRole("button", { name: /deactivate/i }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Deactivate" }));

    await within(dialog).findByText(
      "We could not update this subject. Please try again.",
    );
    expect(mockLoad).toHaveBeenCalledTimes(1);
    expect(within(row).getByText("Active")).toBeInTheDocument();
  });
});
