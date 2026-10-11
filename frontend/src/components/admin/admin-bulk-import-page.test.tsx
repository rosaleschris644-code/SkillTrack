import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockPreviewAdminBulkImport = vi.fn();
const mockConfirmAdminBulkImport = vi.fn();
const mockLoadSections = vi.fn();

vi.mock("@/lib/accounts/client", () => ({
  previewAdminBulkImport: (...args: unknown[]) =>
    mockPreviewAdminBulkImport(...args),
  confirmAdminBulkImport: (...args: unknown[]) =>
    mockConfirmAdminBulkImport(...args),
}));

vi.mock("@/lib/academics/client", () => ({
  loadSections: (...args: unknown[]) => mockLoadSections(...args),
}));

import { AdminBulkImportPage } from "@/components/admin/admin-bulk-import-page";

const SECTION = {
  id: 12,
  name: "Sampaguita",
  academic_year: {
    id: 3,
    name: "2026–2027",
    starts_on: "2026-06-08",
    ends_on: "2027-03-26",
    is_active: true,
  },
  grade_level: { id: 5, name: "Grade 7", position: 7, is_active: true },
};

const READY_PREVIEW = {
  kind: "STUDENT_ROSTER" as const,
  summary: {
    total_rows: 1,
    valid_rows: 1,
    invalid_rows: 0,
    can_confirm: true,
  },
  context: {
    section: { id: 12, name: "Sampaguita" },
    academic_year: {
      id: 3,
      name: "2026–2027",
      starts_on: "2026-06-08",
      ends_on: "2027-03-26",
    },
    grade_level: { id: 5, name: "Grade 7" },
    start_date: "2026-06-08",
    end_date: null,
  },
  rows: [
    {
      row_number: 2,
      data: {
        username: "ana.student",
        first_name: "Ana",
        last_name: "Santos",
        email: "ana@example.com",
      },
      errors: {},
      user_action: "CREATE" as const,
      matched_user: null,
      enrollment_action: "CREATE" as const,
      student: null,
      relationship_action: null,
    },
  ],
  errors: {},
};

const BLOCKED_PREVIEW = {
  ...READY_PREVIEW,
  summary: {
    total_rows: 1,
    valid_rows: 0,
    invalid_rows: 1,
    can_confirm: false,
  },
  rows: [
    {
      ...READY_PREVIEW.rows[0],
      row_number: 7,
      errors: { username: ["This username already exists."] },
    },
  ],
};

const RESULT = {
  kind: "STUDENT_ROSTER" as const,
  summary: { created_users: 1, matched_users: 0, created_enrollments: 1, existing_enrollments: 0, verified_relationships: 0, already_verified_relationships: 0 },
  context: READY_PREVIEW.context,
  rows: [
    {
      row_number: 2,
      user: {
        id: 44,
        username: "ana.student",
        first_name: "Ana",
        last_name: "Santos",
        email: "ana@example.com",
        role: "STUDENT" as const,
      },
      student_enrollment: {
        id: 51,
        section_id: 12,
        start_date: "2026-06-08",
        end_date: null,
      },
      user_action: "CREATED" as const,
      enrollment_action: "ENROLLED" as const,
      student: null,
      relationship: null,
      relationship_action: null,
    },
  ],
};

beforeEach(() => {
  mockPreviewAdminBulkImport.mockReset();
  mockConfirmAdminBulkImport.mockReset();
  mockLoadSections.mockReset();
  mockLoadSections.mockResolvedValue({ ok: true, status: 200, data: [SECTION] });
});

async function configureStudentFile(file = new File(["csv"], "students.csv")) {
  const user = userEvent.setup();
  render(<AdminBulkImportPage />);
  await screen.findByRole("option", { name: /sampaguita/i });
  await user.selectOptions(screen.getByLabelText("Section"), "12");
  await user.upload(screen.getByLabelText("CSV or XLSX file"), file);
  return { user, file };
}

describe("AdminBulkImportPage", () => {
  it("shows the guided import contract and student context by default", async () => {
    render(<AdminBulkImportPage />);

    expect(screen.getByRole("heading", { name: "Import users" })).toBeInTheDocument();
    expect(screen.getByLabelText("Import type")).toHaveValue("STUDENT_ROSTER");
    expect(await screen.findByLabelText("Section")).toBeInTheDocument();
    expect(screen.getByLabelText("Start date")).toBeInTheDocument();
    expect(screen.getByLabelText("End date (optional)")).toBeInTheDocument();
    expect(screen.getByText(/required columns: username, first_name, last_name, email/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/password/i)).not.toBeInTheDocument();
  });

  it("hides student context for Teacher and Parent imports", async () => {
    const user = userEvent.setup();
    render(<AdminBulkImportPage />);
    await screen.findByLabelText("Section");

    await user.selectOptions(screen.getByLabelText("Import type"), "TEACHER");
    expect(screen.queryByLabelText("Section")).not.toBeInTheDocument();
    expect(screen.getByText(/teaching classes are not assigned/i)).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Import type"), "PARENT_GUARDIAN");
    expect(screen.queryByLabelText("Section")).not.toBeInTheDocument();
    expect(screen.getByText(/verifies explicitly identified learner relationships/i)).toBeInTheDocument();
  });

  it("keeps Validate disabled until required file and student context exist", async () => {
    const user = userEvent.setup();
    render(<AdminBulkImportPage />);
    const validate = screen.getByRole("button", { name: "Validate file" });
    expect(validate).toBeDisabled();

    await screen.findByRole("option", { name: /sampaguita/i });
    await user.selectOptions(screen.getByLabelText("Section"), "12");
    expect(screen.getByLabelText("Start date")).toHaveValue("2026-06-08");
    expect(validate).toBeDisabled();

    await user.upload(
      screen.getByLabelText("CSV or XLSX file"),
      new File(["csv"], "students.csv"),
    );
    expect(validate).toBeEnabled();
  });

  it("shows Section loading, error retry, and empty states", async () => {
    mockLoadSections.mockReturnValueOnce(new Promise(() => {}));
    const { unmount } = render(<AdminBulkImportPage />);
    expect(screen.getByRole("option", { name: "Loading Sections…" })).toBeInTheDocument();
    unmount();

    mockLoadSections.mockResolvedValueOnce({ ok: false, status: 503 });
    mockLoadSections.mockResolvedValueOnce({ ok: true, status: 200, data: [] });
    const user = userEvent.setup();
    render(<AdminBulkImportPage />);
    expect(await screen.findByText(/temporarily unavailable/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText(/no operational Sections are available/i)).toBeInTheDocument();
  });

  it("validates with the original File and student context and renders a preview", async () => {
    mockPreviewAdminBulkImport.mockResolvedValue({ ok: true, status: 200, data: READY_PREVIEW });
    const { user, file } = await configureStudentFile();

    await user.click(screen.getByRole("button", { name: "Validate file" }));

    await screen.findByRole("heading", { name: "Validation preview" });
    expect(mockPreviewAdminBulkImport).toHaveBeenCalledWith(
      {
        kind: "STUDENT_ROSTER",
        file,
        section_id: 12,
        start_date: "2026-06-08",
        end_date: null,
      },
      expect.any(AbortSignal),
    );
    const row = screen.getByText("ana.student").closest("tr")!;
    expect(within(row).getByText(/User created; Student enrolled/)).toBeInTheDocument();
  });

  it("prevents duplicate validation while the request is pending", async () => {
    let resolvePreview!: (value: { ok: true; status: 200; data: typeof READY_PREVIEW }) => void;
    mockPreviewAdminBulkImport.mockReturnValue(
      new Promise((resolve) => {
        resolvePreview = resolve;
      }),
    );
    const { user } = await configureStudentFile();
    const validate = screen.getByRole("button", { name: "Validate file" });

    await user.click(validate);
    expect(screen.getByRole("button", { name: "Validating…" })).toBeDisabled();
    expect(mockPreviewAdminBulkImport).toHaveBeenCalledTimes(1);
    resolvePreview({ ok: true, status: 200, data: READY_PREVIEW });
    await screen.findByRole("heading", { name: "Validation preview" });
  });

  it("renders structured request errors near their controls", async () => {
    mockPreviewAdminBulkImport.mockResolvedValue({
      ok: false,
      kind: "validation",
      status: 400,
      errors: {
        file: ["Upload a supported file."],
        non_field_errors: ["The import could not be validated."],
      },
    });
    const { user } = await configureStudentFile();
    await user.click(screen.getByRole("button", { name: "Validate file" }));

    expect(await screen.findByText("Upload a supported file.")).toBeInTheDocument();
    expect(screen.getByText("The import could not be validated.")).toBeInTheDocument();
  });

  it("shows row numbers and field errors and blocks an invalid preview", async () => {
    mockPreviewAdminBulkImport.mockResolvedValue({ ok: true, status: 200, data: BLOCKED_PREVIEW });
    const { user } = await configureStudentFile();
    await user.click(screen.getByRole("button", { name: "Validate file" }));

    const rowErrors = await screen.findByLabelText("Errors for row 7");
    expect(within(rowErrors).getByText("username: This username already exists.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Review and confirm" })).toBeDisabled();
  });

  it("changing configuration after preview invalidates the preview", async () => {
    mockPreviewAdminBulkImport.mockResolvedValue({ ok: true, status: 200, data: READY_PREVIEW });
    const { user } = await configureStudentFile();
    await user.click(screen.getByRole("button", { name: "Validate file" }));
    await screen.findByRole("heading", { name: "Validation preview" });

    await user.click(screen.getByRole("button", { name: "Choose another file" }));
    await user.selectOptions(screen.getByLabelText("Import type"), "TEACHER");

    expect(screen.queryByRole("heading", { name: "Validation preview" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Validate file" })).toBeEnabled();
  });

  it("confirms with the same File and prevents duplicate confirmation", async () => {
    mockPreviewAdminBulkImport.mockResolvedValue({ ok: true, status: 200, data: READY_PREVIEW });
    let resolveConfirm!: (value: { ok: true; status: 201; data: typeof RESULT }) => void;
    mockConfirmAdminBulkImport.mockReturnValue(
      new Promise((resolve) => {
        resolveConfirm = resolve;
      }),
    );
    const { user, file } = await configureStudentFile();
    await user.click(screen.getByRole("button", { name: "Validate file" }));
    const advance = await screen.findByRole("button", { name: "Review and confirm" });
    expect(screen.queryByRole("button", { name: "Confirm import" })).not.toBeInTheDocument();
    await user.click(advance);
    expect(screen.getByRole("button", { name: "Confirm import" })).toBeInTheDocument();
    expect(screen.getByText("Sampaguita", { selector: "dd" })).toBeInTheDocument();
    expect(screen.getByText("2026-06-08", { selector: "dd" })).toBeInTheDocument();
    expect(screen.getByText("Not set", { selector: "dd" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Confirm import" }));

    expect(screen.getByRole("button", { name: "Confirming import…" })).toBeDisabled();
    expect(mockConfirmAdminBulkImport).toHaveBeenCalledTimes(1);
    expect(mockConfirmAdminBulkImport).toHaveBeenCalledWith(
      expect.objectContaining({ file, section_id: 12 }),
      expect.any(AbortSignal),
    );
    resolveConfirm({ ok: true, status: 201, data: RESULT });
    expect(await screen.findByRole("heading", { name: "Import complete" })).toBeInTheDocument();
  });

  it("replaces stale preview data after a 409 conflict", async () => {
    mockPreviewAdminBulkImport.mockResolvedValue({ ok: true, status: 200, data: READY_PREVIEW });
    mockConfirmAdminBulkImport.mockResolvedValue({
      ok: false,
      kind: "conflict",
      status: 409,
      data: { detail: "stale", preview: BLOCKED_PREVIEW },
    });
    const { user } = await configureStudentFile();
    await user.click(screen.getByRole("button", { name: "Validate file" }));
    await user.click(await screen.findByRole("button", { name: "Review and confirm" }));
    await user.click(screen.getByRole("button", { name: "Confirm import" }));

    expect(await screen.findByText(/import changed since validation/i)).toBeInTheDocument();
    expect(screen.getByLabelText("Errors for row 7")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Review and confirm" })).toBeDisabled();
  });

  it("renders safe results and resets the workflow for another file", async () => {
    mockPreviewAdminBulkImport.mockResolvedValue({ ok: true, status: 200, data: READY_PREVIEW });
    mockConfirmAdminBulkImport.mockResolvedValue({ ok: true, status: 201, data: RESULT });
    const { user } = await configureStudentFile();
    await user.click(screen.getByRole("button", { name: "Validate file" }));
    await user.click(await screen.findByRole("button", { name: "Review and confirm" }));
    await user.click(screen.getByRole("button", { name: "Confirm import" }));

    expect(await screen.findByText(/Created 1 account; matched 0 existing accounts/)).toBeInTheDocument();
    expect(screen.getByText("ana.student")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Back to user administration" })).toHaveLength(2);
    for (const link of screen.getAllByRole("link", { name: "Back to user administration" })) {
      expect(link).toHaveAttribute("href", "/workspace/users");
    }
    expect(screen.queryByText(/setup token|setup url|password hash/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Import another file" }));
    expect(screen.getByLabelText("CSV or XLSX file")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Validate file" })).toBeDisabled();
  });

  it("keeps Teacher results free of enrollment details", async () => {
    const user = userEvent.setup();
    const teacherPreview = {
      ...READY_PREVIEW,
      kind: "TEACHER" as const,
      context: null,
    };
    const teacherResult = {
      kind: "TEACHER" as const,
      summary: { created_users: 1, matched_users: 0, created_enrollments: 0, existing_enrollments: 0, verified_relationships: 0, already_verified_relationships: 0 },
      context: null,
      rows: [{
        ...RESULT.rows[0],
        user: { ...RESULT.rows[0].user, role: "TEACHER" as const },
        student_enrollment: null,
        enrollment_action: null,
      }],
    };
    mockPreviewAdminBulkImport.mockResolvedValue({ ok: true, status: 200, data: teacherPreview });
    mockConfirmAdminBulkImport.mockResolvedValue({ ok: true, status: 201, data: teacherResult });
    render(<AdminBulkImportPage />);
    await user.selectOptions(screen.getByLabelText("Import type"), "TEACHER");
    await user.upload(screen.getByLabelText("CSV or XLSX file"), new File(["csv"], "teachers.csv"));
    await user.click(screen.getByRole("button", { name: "Validate file" }));
    await user.click(await screen.findByRole("button", { name: "Review and confirm" }));
    await user.click(screen.getByRole("button", { name: "Confirm import" }));

    expect(await screen.findByRole("heading", { name: "Import complete" })).toBeInTheDocument();
    expect(screen.queryByText(/enrollment/i)).not.toBeInTheDocument();
  });

  it("requires an initially unchecked Parent relationship attestation before confirmation", async () => {
    const user = userEvent.setup();
    const parentPreview = {
      ...READY_PREVIEW,
      kind: "PARENT_GUARDIAN" as const,
      context: null,
      rows: [{
        ...READY_PREVIEW.rows[0],
        data: { ...READY_PREVIEW.rows[0].data, student_username: "learner-one" },
        enrollment_action: null,
        student: { id: 70, username: "learner-one", first_name: "Learner", last_name: "One", email: "", role: "STUDENT" as const },
        relationship_action: "CREATE_AND_VERIFY" as const,
      }],
    };
    mockPreviewAdminBulkImport.mockResolvedValue({ ok: true, status: 200, data: parentPreview });
    render(<AdminBulkImportPage />);
    await user.selectOptions(screen.getByLabelText("Import type"), "PARENT_GUARDIAN");
    await user.upload(screen.getByLabelText("CSV or XLSX file"), new File(["csv"], "parents.csv"));
    await user.click(screen.getByRole("button", { name: "Validate file" }));
    expect(await screen.findByText(/learner-one \(Learner One\)/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Review and confirm" }));
    const checkbox = screen.getByRole("checkbox", { name: /verified the Parent\/Guardian and learner relationships/i });
    const confirm = screen.getByRole("button", { name: "Confirm import" });
    expect(checkbox).not.toBeChecked();
    expect(confirm).toBeDisabled();
    await user.click(checkbox);
    expect(confirm).toBeEnabled();
    mockConfirmAdminBulkImport.mockReturnValue(new Promise(() => {}));
    await user.click(confirm);
    expect(mockConfirmAdminBulkImport).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "PARENT_GUARDIAN", verify_relationships: true }),
      expect.any(AbortSignal),
    );
  });

  it("uses an accessible file input and accepts only CSV or XLSX metadata", async () => {
    render(<AdminBulkImportPage />);
    const input = screen.getByLabelText("CSV or XLSX file");
    expect(input).toHaveAttribute("accept", ".csv,.xlsx");
    fireEvent.change(input, { target: { files: [new File(["data"], "users.xlsx")] } });
    expect(screen.getByText(/users\.xlsx/i)).toBeInTheDocument();
  });
});
