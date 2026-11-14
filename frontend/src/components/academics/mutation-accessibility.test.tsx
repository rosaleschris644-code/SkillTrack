import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/lib/academics/client", () => ({
  createGradeLevel: vi.fn(),
  updateGradeLevel: vi.fn(),
  createCurriculumFramework: vi.fn(),
  updateCurriculumFramework: vi.fn(),
  loadSubjectList: vi.fn(),
  createSubject: vi.fn(),
  updateSubject: vi.fn(),
  loadCurriculumFrameworkList: vi.fn(),
  loadGradeLevelList: vi.fn(),
  createCurriculumSubject: vi.fn(),
  updateCurriculumSubject: vi.fn(),
}));

import { CurriculumOfferingFormDialog } from "@/components/academics/curriculum-offering-form-dialog";
import { CurriculumStatusConfirmDialog } from "@/components/academics/curriculum-status-confirm-dialog";
import { FrameworkFormDialog } from "@/components/academics/framework-form-dialog";
import { GradeLevelFormDialog } from "@/components/academics/grade-level-form-dialog";
import { SubjectFormDialog } from "@/components/academics/subject-form-dialog";
import {
  createCurriculumFramework,
  createGradeLevel,
  loadCurriculumFrameworkList,
  loadGradeLevelList,
  loadSubjectList,
} from "@/lib/academics/client";
import type {
  CurriculumFrameworkRecord,
  CurriculumSubjectRecord,
  GradeLevelRecord,
  SubjectRecord,
} from "@/lib/academics/types";

const mockCreate = vi.mocked(createGradeLevel);
const mockCreateFramework = vi.mocked(createCurriculumFramework);
const mockLoadSubjectList = vi.mocked(loadSubjectList);
const mockLoadFrameworkList = vi.mocked(loadCurriculumFrameworkList);
const mockLoadGradeLevelList = vi.mocked(loadGradeLevelList);

type CreateGradeLevelResult = Awaited<ReturnType<typeof createGradeLevel>>;

const SAMPLE_GRADE_LEVEL: GradeLevelRecord = {
  id: 1,
  name: "Level Alpha",
  position: 1,
  is_active: true,
};

const SAMPLE_FRAMEWORK: CurriculumFrameworkRecord = {
  id: 1,
  code: "FW-A",
  name: "Framework Alpha",
  is_active: true,
};

const SAMPLE_SUBJECT: SubjectRecord = {
  id: 1,
  name: "Science",
  parent_subject: null,
  parent_subject_name: null,
  is_active: true,
};

const SAMPLE_OFFERING: CurriculumSubjectRecord = {
  id: 1,
  framework: { id: 10, code: "FW-A", name: "Framework Alpha" },
  subject: { id: 20, name: "Science" },
  grade_level: { id: 30, name: "Level A", position: 1 },
  course_type: "CORE",
  track: null,
  cluster: "",
  is_active: true,
};

mockLoadSubjectList.mockResolvedValue({ ok: true, status: 200, data: [] });
mockLoadFrameworkList.mockResolvedValue({ ok: true, status: 200, data: [] });
mockLoadGradeLevelList.mockResolvedValue({ ok: true, status: 200, data: [] });

describe("mutation form accessibility", () => {
  it("submits optional curriculum version and effectivity without a School Year binding", async () => {
    const user = userEvent.setup();
    mockCreateFramework.mockResolvedValueOnce({ ok: true, status: 201, data: { ...SAMPLE_FRAMEWORK, version: "2024", effective_from: "2024-06-01" } });
    render(<FrameworkFormDialog mode="create" open onOpenChange={() => {}} onSaved={() => {}} />);
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/^code/i), "FW-A");
    await user.type(within(dialog).getByLabelText(/^name/i), "Framework Alpha");
    await user.type(within(dialog).getByLabelText("Version (optional)"), "2024");
    fireEvent.change(within(dialog).getByLabelText("Effective from (optional)"), { target: { value: "2024-06-01" } });
    await user.click(within(dialog).getByRole("button", { name: /create curriculum program/i }));
    expect(mockCreateFramework).toHaveBeenCalledWith({ code: "FW-A", name: "Framework Alpha", is_active: true,
      version: "2024", effective_from: "2024-06-01" }, expect.any(AbortSignal));
    mockCreateFramework.mockClear();
  });
  it("associates every form field with an accessible label", async () => {
    render(
      <GradeLevelFormDialog
        mode="create"
        open
        onOpenChange={() => {}}
        onSaved={() => {}}
      />,
    );

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText(/^name/i)).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^position/i)).toBeInTheDocument();
    expect(
      within(dialog).getByRole("checkbox", { name: "Active" }),
    ).toBeInTheDocument();
  });

  it("associates every Subject field with an accessible label", async () => {
    render(
      <SubjectFormDialog
        mode="create"
        open
        onOpenChange={() => {}}
        onSaved={() => {}}
      />,
    );

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText(/^name/i)).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/parent subject/i)).toBeInTheDocument();
    expect(
      within(dialog).getByRole("checkbox", { name: "Active" }),
    ).toBeInTheDocument();
  });

  it("associates every Subject by Grade field with an accessible label", async () => {
    render(
      <CurriculumOfferingFormDialog
        mode="create"
        open
        onOpenChange={() => {}}
        onSaved={() => {}}
      />,
    );

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText(/^curriculum program/i)).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^grade level/i)).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^subject/i)).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^course type/i)).toBeInTheDocument();
    expect(
      within(dialog).getByRole("checkbox", { name: "Active" }),
    ).toBeInTheDocument();
  });

  it("can be dismissed via the Close control while idle", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <GradeLevelFormDialog
        mode="create"
        open
        onOpenChange={onOpenChange}
        onSaved={() => {}}
      />,
    );

    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: /close/i }));

    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("announces submission status via a visible, readable button state", async () => {
    let resolveCreate: (
      value: CreateGradeLevelResult | PromiseLike<CreateGradeLevelResult>,
    ) => void = () => {};
    mockCreate.mockReturnValue(
      new Promise<CreateGradeLevelResult>((resolve) => {
        resolveCreate = resolve;
      }),
    );
    const user = userEvent.setup();
    render(
      <GradeLevelFormDialog
        mode="create"
        open
        onOpenChange={() => {}}
        onSaved={() => {}}
      />,
    );

    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/^name/i), "Level Gamma");
    await user.type(within(dialog).getByLabelText(/^position/i), "3");
    await user.click(
      within(dialog).getByRole("button", { name: /create grade level/i }),
    );

    expect(
      within(dialog).getByRole("button", { name: /creating…/i }),
    ).toBeInTheDocument();

    resolveCreate({
      ok: true,
      status: 201,
      data: { id: 3, name: "Level Gamma", position: 3, is_active: true },
    });
    await waitFor(() =>
      expect(mockCreate).toHaveBeenCalledTimes(1),
    );
  });

  it("keeps the Close control disabled while a submission is pending", async () => {
    mockCreate.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    render(
      <GradeLevelFormDialog
        mode="create"
        open
        onOpenChange={() => {}}
        onSaved={() => {}}
      />,
    );

    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/^name/i), "Level Gamma");
    await user.type(within(dialog).getByLabelText(/^position/i), "3");
    await user.click(
      within(dialog).getByRole("button", { name: /create grade level/i }),
    );

    expect(within(dialog).getByRole("button", { name: /close/i })).toBeDisabled();
  });
});

describe("confirmation dialog accessibility", () => {
  it("supports keyboard activation of the confirm action", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn().mockResolvedValue({ ok: true, errorMessage: null });

    render(
      <CurriculumStatusConfirmDialog
        open
        onOpenChange={() => {}}
        resourceLabel="grade level"
        recordName="Level Alpha"
        isCurrentlyActive
        onConfirm={onConfirm}
      />,
    );

    const dialog = await screen.findByRole("dialog");
    const confirmButton = within(dialog).getByRole("button", {
      name: "Deactivate",
    });
    confirmButton.focus();
    await user.keyboard("{Enter}");

    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1));
  });

  it("renders an accessible Activate action when the record is inactive", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn().mockResolvedValue({ ok: true, errorMessage: null });

    render(
      <CurriculumStatusConfirmDialog
        open
        onOpenChange={() => {}}
        resourceLabel="grade level"
        recordName="Level Alpha"
        isCurrentlyActive={false}
        onConfirm={onConfirm}
      />,
    );

    const dialog = await screen.findByRole("dialog");
    const confirmButton = within(dialog).getByRole("button", {
      name: "Activate",
    });
    await user.click(confirmButton);

    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1));
  });

  it("supports dismissing the confirmation via Cancel while idle", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const onConfirm = vi.fn().mockResolvedValue({ ok: true, errorMessage: null });

    render(
      <CurriculumStatusConfirmDialog
        open
        onOpenChange={onOpenChange}
        resourceLabel="grade level"
        recordName="Level Alpha"
        isCurrentlyActive
        onConfirm={onConfirm}
      />,
    );

    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});

describe("visible Cancel action", () => {
  it("renders a Cancel action in the grade level create dialog", async () => {
    render(
      <GradeLevelFormDialog
        mode="create"
        open
        onOpenChange={() => {}}
        onSaved={() => {}}
      />,
    );

    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByRole("button", { name: "Cancel" }),
    ).toBeInTheDocument();
  });

  it("renders a Cancel action in the grade level edit dialog", async () => {
    render(
      <GradeLevelFormDialog
        mode="edit"
        open
        gradeLevel={SAMPLE_GRADE_LEVEL}
        onOpenChange={() => {}}
        onSaved={() => {}}
      />,
    );

    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByRole("button", { name: "Cancel" }),
    ).toBeInTheDocument();
  });

  it("renders a Cancel action in the framework create dialog", async () => {
    render(
      <FrameworkFormDialog
        mode="create"
        open
        onOpenChange={() => {}}
        onSaved={() => {}}
      />,
    );

    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByRole("button", { name: "Cancel" }),
    ).toBeInTheDocument();
  });

  it("renders a Cancel action in the framework edit dialog", async () => {
    render(
      <FrameworkFormDialog
        mode="edit"
        open
        framework={SAMPLE_FRAMEWORK}
        onOpenChange={() => {}}
        onSaved={() => {}}
      />,
    );

    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByRole("button", { name: "Cancel" }),
    ).toBeInTheDocument();
  });

  it("renders a Cancel action in the subject create dialog", async () => {
    render(
      <SubjectFormDialog
        mode="create"
        open
        onOpenChange={() => {}}
        onSaved={() => {}}
      />,
    );

    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByRole("button", { name: "Cancel" }),
    ).toBeInTheDocument();
  });

  it("renders a Cancel action in the subject edit dialog", async () => {
    render(
      <SubjectFormDialog
        mode="edit"
        open
        subject={SAMPLE_SUBJECT}
        onOpenChange={() => {}}
        onSaved={() => {}}
      />,
    );

    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByRole("button", { name: "Cancel" }),
    ).toBeInTheDocument();
  });

  it("renders a Cancel action in the subject by grade create dialog", async () => {
    render(
      <CurriculumOfferingFormDialog
        mode="create"
        open
        onOpenChange={() => {}}
        onSaved={() => {}}
      />,
    );

    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByRole("button", { name: "Cancel" }),
    ).toBeInTheDocument();
  });

  it("renders a Cancel action in the subject by grade edit dialog", async () => {
    render(
      <CurriculumOfferingFormDialog
        mode="edit"
        open
        offering={SAMPLE_OFFERING}
        onOpenChange={() => {}}
        onSaved={() => {}}
      />,
    );

    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByRole("button", { name: "Cancel" }),
    ).toBeInTheDocument();
  });

  it("closes the dialog via Cancel while idle", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <GradeLevelFormDialog
        mode="create"
        open
        onOpenChange={onOpenChange}
        onSaved={() => {}}
      />,
    );

    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("blocks Cancel while a submission is pending", async () => {
    mockCreate.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    render(
      <GradeLevelFormDialog
        mode="create"
        open
        onOpenChange={() => {}}
        onSaved={() => {}}
      />,
    );

    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/^name/i), "Level Gamma");
    await user.type(within(dialog).getByLabelText(/^position/i), "3");
    await user.click(
      within(dialog).getByRole("button", { name: /create grade level/i }),
    );

    expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeDisabled();
  });

  it("still submits correctly with the new footer layout", async () => {
    mockCreateFramework.mockResolvedValue({
      ok: true,
      status: 201,
      data: SAMPLE_FRAMEWORK,
    });
    const user = userEvent.setup();
    const onSaved = vi.fn();
    render(
      <FrameworkFormDialog
        mode="create"
        open
        onOpenChange={() => {}}
        onSaved={onSaved}
      />,
    );

    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/^code/i), "FW-A");
    await user.type(within(dialog).getByLabelText(/^name/i), "Framework Alpha");
    await user.click(
      within(dialog).getByRole("button", { name: /create curriculum program/i }),
    );

    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(SAMPLE_FRAMEWORK, "create"));
    expect(mockCreateFramework).toHaveBeenCalledTimes(1);
  });

  it("renders a Plus icon (not the Save icon) on the create-mode primary action", async () => {
    render(
      <GradeLevelFormDialog
        mode="create"
        open
        onOpenChange={() => {}}
        onSaved={() => {}}
      />,
    );

    await screen.findByRole("dialog");
    const submit = screen.getByRole("button", { name: /create grade level/i });
    expect(submit.querySelector("svg.lucide-plus")).not.toBeNull();
    expect(submit.querySelector("svg.lucide-save")).toBeNull();
  });

  it("renders \"Save changes\" with a Save icon on the edit-mode primary action", async () => {
    render(
      <GradeLevelFormDialog
        mode="edit"
        open
        gradeLevel={SAMPLE_GRADE_LEVEL}
        onOpenChange={() => {}}
        onSaved={() => {}}
      />,
    );

    await screen.findByRole("dialog");
    const submit = screen.getByRole("button", { name: "Save changes" });
    expect(submit.querySelector("svg.lucide-save")).not.toBeNull();
  });

  it("renders a Plus icon (not the Save icon) on the subject create-mode primary action", async () => {
    render(
      <SubjectFormDialog
        mode="create"
        open
        onOpenChange={() => {}}
        onSaved={() => {}}
      />,
    );

    await screen.findByRole("dialog");
    const submit = screen.getByRole("button", { name: /create subject/i });
    expect(submit.querySelector("svg.lucide-plus")).not.toBeNull();
    expect(submit.querySelector("svg.lucide-save")).toBeNull();
  });

  it("renders \"Save changes\" with a Save icon on the subject edit-mode primary action", async () => {
    render(
      <SubjectFormDialog
        mode="edit"
        open
        subject={SAMPLE_SUBJECT}
        onOpenChange={() => {}}
        onSaved={() => {}}
      />,
    );

    await screen.findByRole("dialog");
    const submit = screen.getByRole("button", { name: "Save changes" });
    expect(submit.querySelector("svg.lucide-save")).not.toBeNull();
  });

  it("renders a Plus icon (not the Save icon) on the subject by grade create-mode primary action", async () => {
    render(
      <CurriculumOfferingFormDialog
        mode="create"
        open
        onOpenChange={() => {}}
        onSaved={() => {}}
      />,
    );

    await screen.findByRole("dialog");
    const submit = screen.getByRole("button", { name: /create subject by grade/i });
    expect(submit.querySelector("svg.lucide-plus")).not.toBeNull();
    expect(submit.querySelector("svg.lucide-save")).toBeNull();
  });

  it("renders \"Save changes\" with a Save icon on the subject by grade edit-mode primary action", async () => {
    render(
      <CurriculumOfferingFormDialog
        mode="edit"
        open
        offering={SAMPLE_OFFERING}
        onOpenChange={() => {}}
        onSaved={() => {}}
      />,
    );

    await screen.findByRole("dialog");
    const submit = screen.getByRole("button", { name: "Save changes" });
    expect(submit.querySelector("svg.lucide-save")).not.toBeNull();
  });

  it("disables the primary submit action while a submission is pending", async () => {
    mockCreate.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    render(
      <GradeLevelFormDialog
        mode="create"
        open
        onOpenChange={() => {}}
        onSaved={() => {}}
      />,
    );

    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/^name/i), "Level Gamma");
    await user.type(within(dialog).getByLabelText(/^position/i), "3");
    await user.click(
      within(dialog).getByRole("button", { name: /create grade level/i }),
    );

    expect(
      within(dialog).getByRole("button", { name: /creating…/i }),
    ).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: /close/i })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeDisabled();
  });

  it("renders no Delete control in any form dialog", async () => {
    const { unmount: unmountGradeLevel } = render(
      <GradeLevelFormDialog
        mode="edit"
        open
        gradeLevel={SAMPLE_GRADE_LEVEL}
        onOpenChange={() => {}}
        onSaved={() => {}}
      />,
    );
    let dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).queryByRole("button", { name: /delete/i }),
    ).not.toBeInTheDocument();
    unmountGradeLevel();

    const { unmount: unmountFramework } = render(
      <FrameworkFormDialog
        mode="edit"
        open
        framework={SAMPLE_FRAMEWORK}
        onOpenChange={() => {}}
        onSaved={() => {}}
      />,
    );
    dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).queryByRole("button", { name: /delete/i }),
    ).not.toBeInTheDocument();
    unmountFramework();

    const { unmount: unmountSubject } = render(
      <SubjectFormDialog
        mode="edit"
        open
        subject={SAMPLE_SUBJECT}
        onOpenChange={() => {}}
        onSaved={() => {}}
      />,
    );
    dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).queryByRole("button", { name: /delete/i }),
    ).not.toBeInTheDocument();
    unmountSubject();

    render(
      <CurriculumOfferingFormDialog
        mode="edit"
        open
        offering={SAMPLE_OFFERING}
        onOpenChange={() => {}}
        onSaved={() => {}}
      />,
    );
    dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).queryByRole("button", { name: /delete/i }),
    ).not.toBeInTheDocument();
  });
});
