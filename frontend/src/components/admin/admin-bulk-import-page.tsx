"use client";

import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  RotateCcw,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  CurriculumPrimaryButton,
  CurriculumSecondaryButton,
} from "@/components/academics/mutation-form-helpers";
import { AssessmentPageShell } from "@/components/assessments/assessment-page-shell";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  confirmAdminBulkImport,
  previewAdminBulkImport,
} from "@/lib/accounts/client";
import type {
  BulkImportConfirmResult,
  BulkImportInput,
  BulkImportKind,
  BulkImportPreview,
  BulkImportRequestErrors,
} from "@/lib/accounts/types";
import { loadSections } from "@/lib/academics/client";
import type { SectionRecord } from "@/lib/academics/types";
import { cn } from "@/lib/utils";

type Workflow =
  | { kind: "configure" }
  | { kind: "validating" }
  | { kind: "preview"; preview: BulkImportPreview; notice?: string }
  | { kind: "confirmation"; preview: BulkImportPreview }
  | { kind: "confirming"; preview: BulkImportPreview }
  | { kind: "results"; result: BulkImportConfirmResult };

type SectionsState =
  | { kind: "idle" | "loading" }
  | { kind: "error"; message: string }
  | { kind: "loaded"; sections: SectionRecord[] };

const KIND_LABELS: Record<BulkImportKind, string> = {
  STUDENT_ROSTER: "Student roster",
  TEACHER: "Teacher",
  PARENT_GUARDIAN: "Parent / Guardian",
};

const KIND_DESCRIPTIONS: Record<BulkImportKind, string> = {
  STUDENT_ROSTER:
    "Creates or matches Student accounts and enrolls them into the selected section.",
  TEACHER: "Creates or matches Teacher accounts. Teaching classes are not assigned.",
  PARENT_GUARDIAN:
    "Creates or matches Parent accounts and verifies explicitly identified learner relationships after your attestation.",
};

const STEPS = ["Upload", "Validate", "Preview", "Confirm", "Results"] as const;

function currentStep(workflow: Workflow): number {
  if (workflow.kind === "validating") return 1;
  if (workflow.kind === "preview") return 2;
  if (workflow.kind === "confirmation" || workflow.kind === "confirming") {
    return 3;
  }
  if (workflow.kind === "results") return 4;
  return 0;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(bytes < 1024 * 100 ? 1 : 0)} KiB`;
}

function displayName(firstName: string, lastName: string): string {
  return [firstName, lastName].filter(Boolean).join(" ") || "—";
}

function fieldMessage(
  errors: BulkImportRequestErrors,
  field: keyof BulkImportRequestErrors,
): string | null {
  const value = errors[field];
  return Array.isArray(value) ? (value[0] ?? null) : null;
}

function generalError(errors: BulkImportRequestErrors): string | null {
  return (
    errors.detail ??
    errors.non_field_errors?.[0] ??
    null
  );
}

function requestFailureMessage(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "Bulk import is available only to administrators.";
  if (status === 503) return "SkillTrack is temporarily unavailable. Please try again.";
  return "We could not process this import. Please try again.";
}

function sectionsFailureMessage(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "Sections are available only to administrators.";
  if (status === 503) return "SkillTrack is temporarily unavailable. Please try again.";
  return "We could not load Sections. Please try again.";
}

export function AdminBulkImportPage() {
  const [kind, setKind] = useState<BulkImportKind>("STUDENT_ROSTER");
  const [file, setFile] = useState<File | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [sectionId, setSectionId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [workflow, setWorkflow] = useState<Workflow>({ kind: "configure" });
  const [errors, setErrors] = useState<BulkImportRequestErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [attested, setAttested] = useState(false);
  const [sectionsState, setSectionsState] = useState<SectionsState>({
    kind: "loading",
  });
  const [sectionsAttempt, setSectionsAttempt] = useState(0);
  const mutationController = useRef<AbortController | null>(null);
  const sectionsKey = `${kind}::${sectionsAttempt}`;
  const [committedSectionsKey, setCommittedSectionsKey] = useState(sectionsKey);

  if (committedSectionsKey !== sectionsKey) {
    setCommittedSectionsKey(sectionsKey);
    setSectionsState({ kind: kind === "STUDENT_ROSTER" ? "loading" : "idle" });
  }

  useEffect(() => {
    return () => mutationController.current?.abort();
  }, []);

  useEffect(() => {
    if (kind !== "STUDENT_ROSTER") return;
    const controller = new AbortController();
    void loadSections(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setSectionsState(
          result.ok
            ? {
                kind: "loaded",
                sections: result.data.filter(
                  (section) =>
                    section.academic_year.is_active &&
                    section.grade_level.is_active,
                ),
              }
            : {
                kind: "error",
                message: sectionsFailureMessage(result.status),
              },
        );
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setSectionsState({
            kind: "error",
            message: sectionsFailureMessage(0),
          });
        }
      });
    return () => controller.abort();
  }, [kind, sectionsAttempt]);

  const sections = useMemo(
    () => (sectionsState.kind === "loaded" ? sectionsState.sections : []),
    [sectionsState],
  );
  const selectedSection = useMemo(
    () => sections.find((section) => section.id === Number(sectionId)) ?? null,
    [sectionId, sections],
  );
  const busy = workflow.kind === "validating" || workflow.kind === "confirming";
  const canValidate =
    !busy &&
    file !== null &&
    (kind !== "STUDENT_ROSTER" ||
      (sectionsState.kind === "loaded" &&
        selectedSection !== null &&
        startDate !== ""));

  function invalidatePreview(): void {
    mutationController.current?.abort();
    setWorkflow({ kind: "configure" });
    setErrors({});
    setMessage(null);
    setAttested(false);
  }

  function buildInput(): BulkImportInput | null {
    if (!file) return null;
    if (kind === "STUDENT_ROSTER") {
      const parsedSectionId = Number(sectionId);
      if (!Number.isInteger(parsedSectionId) || parsedSectionId < 1 || !startDate) {
        return null;
      }
      return {
        kind,
        file,
        section_id: parsedSectionId,
        start_date: startDate,
        end_date: endDate || null,
      };
    }
    return { kind, file };
  }

  async function validateFile(): Promise<void> {
    const input = buildInput();
    if (!input || busy) return;
    mutationController.current?.abort();
    const controller = new AbortController();
    mutationController.current = controller;
    setErrors({});
    setMessage(null);
    setWorkflow({ kind: "validating" });
    try {
      const result = await previewAdminBulkImport(input, controller.signal);
      if (controller.signal.aborted) return;
      if (result.ok) {
        setWorkflow({ kind: "preview", preview: result.data });
      } else if (result.kind === "validation") {
        setErrors(result.errors);
        setMessage(generalError(result.errors));
        setWorkflow({ kind: "configure" });
      } else {
        setMessage(requestFailureMessage(result.status));
        setWorkflow({ kind: "configure" });
      }
    } catch {
      if (!controller.signal.aborted) {
        setMessage(requestFailureMessage(0));
        setWorkflow({ kind: "configure" });
      }
    }
  }

  async function confirmImport(): Promise<void> {
    if (workflow.kind !== "confirmation" || busy) return;
    if (kind === "PARENT_GUARDIAN" && !attested) {
      setErrors({ verify_relationships: ["Confirm that you verified the Parent and learner relationships."] });
      return;
    }
    const input = buildInput();
    if (!input) return;
    const preview = workflow.preview;
    const controller = new AbortController();
    mutationController.current = controller;
    setMessage(null);
    setWorkflow({ kind: "confirming", preview });
    try {
      const result = await confirmAdminBulkImport(
        input.kind === "PARENT_GUARDIAN" ? { ...input, verify_relationships: true } : input,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (result.ok) {
        setWorkflow({ kind: "results", result: result.data });
      } else if (result.kind === "conflict") {
        setAttested(false);
        setWorkflow({
          kind: "preview",
          preview: result.data.preview,
          notice:
            "The import changed since validation. Review the latest validation results before trying again.",
        });
      } else if (result.kind === "validation") {
        setErrors(result.errors);
        setMessage(generalError(result.errors));
        setWorkflow({ kind: "configure" });
      } else {
        setMessage(requestFailureMessage(result.status));
        setWorkflow({ kind: "confirmation", preview });
      }
    } catch {
      if (!controller.signal.aborted) {
        setMessage(requestFailureMessage(0));
        setWorkflow({ kind: "confirmation", preview });
      }
    }
  }

  function resetImport(): void {
    mutationController.current?.abort();
    setKind("STUDENT_ROSTER");
    setFile(null);
    setFileInputKey((value) => value + 1);
    setSectionId("");
    setStartDate("");
    setEndDate("");
    setErrors({});
    setMessage(null);
    setAttested(false);
    setWorkflow({ kind: "configure" });
  }

  const preview =
    workflow.kind === "preview" ||
    workflow.kind === "confirmation" ||
    workflow.kind === "confirming"
      ? workflow.preview
      : null;

  return (
    <AssessmentPageShell
      eyebrow="User administration"
      title="Import users"
      description="Import student rosters, teachers, or parents/guardians from a CSV or XLSX file."
      backHref="/workspace/users"
      backLabel="Back to user administration"
    >
      <ol aria-label="Import progress" className="grid grid-cols-5 gap-1 sm:gap-2">
        {STEPS.map((step, index) => (
          <li
            key={step}
            aria-current={index === currentStep(workflow) ? "step" : undefined}
            className={cn(
              "rounded-lg border px-1 py-2 text-center text-xs font-medium sm:px-3 sm:text-sm",
              index === currentStep(workflow)
                ? "border-sky-500 bg-sky-50 text-sky-900 dark:bg-sky-950/50 dark:text-sky-200"
                : "border-border bg-card text-muted-foreground",
            )}
          >
            <span className="hidden sm:inline">{index + 1}. </span>{step}
          </li>
        ))}
      </ol>

      <div aria-live="polite" className="sr-only">
        {workflow.kind === "validating"
          ? "Validating file."
          : workflow.kind === "confirming"
            ? "Confirming import."
            : ""}
      </div>

      {message ? (
        <Alert variant="destructive" className="mt-5">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{message}</AlertDescription>
        </Alert>
      ) : null}

      {workflow.kind === "configure" || workflow.kind === "validating" ? (
        <Card className="mt-5">
      <CardHeader>
        <CardTitle><h2>Choose what to import</h2></CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-5">
              <div>
                <Label htmlFor="bulk-import-kind">Import type</Label>
                <Select
                  id="bulk-import-kind"
                  value={kind}
                  disabled={busy}
                  className="mt-1.5 h-11"
                  onChange={(event) => {
                    invalidatePreview();
                    setKind(event.target.value as BulkImportKind);
                  }}
                >
                  <option value="STUDENT_ROSTER">Student roster</option>
                  <option value="TEACHER">Teacher</option>
                  <option value="PARENT_GUARDIAN">Parent / Guardian</option>
                </Select>
                <p className="mt-2 text-sm text-muted-foreground">
                  {KIND_DESCRIPTIONS[kind]}
                </p>
                {fieldMessage(errors, "kind") ? (
                  <p className="mt-1 text-sm text-destructive">{fieldMessage(errors, "kind")}</p>
                ) : null}
              </div>

              {kind === "STUDENT_ROSTER" ? (
                <fieldset className="grid gap-4 rounded-xl border border-border p-4 sm:grid-cols-2">
                  <legend className="px-1 text-sm font-semibold">Student roster context</legend>
                  <div className="sm:col-span-2">
                    <Label htmlFor="bulk-import-section">Section</Label>
                    {sectionsState.kind === "error" ? (
                      <Alert variant="destructive" className="mt-1.5">
                        <AlertCircle aria-hidden="true" />
                        <AlertDescription>
                          {sectionsState.message}
                          <Button
                            type="button"
                            variant="link"
                            className="h-auto px-2"
                            onClick={() => setSectionsAttempt((value) => value + 1)}
                          >
                            Retry
                          </Button>
                        </AlertDescription>
                      </Alert>
                    ) : (
                      <Select
                        id="bulk-import-section"
                        value={sectionId}
                        disabled={busy || sectionsState.kind !== "loaded" || sections.length === 0}
                        className="mt-1.5 h-11"
                        onChange={(event) => {
                          invalidatePreview();
                          const nextId = event.target.value;
                          setSectionId(nextId);
                          const nextSection = sections.find(
                            (section) => section.id === Number(nextId),
                          );
                          setStartDate(nextSection?.academic_year.starts_on ?? "");
                        }}
                        aria-describedby={fieldMessage(errors, "section_id") ? "section-error" : undefined}
                      >
                        <option value="">
                          {sectionsState.kind === "loading"
                            ? "Loading Sections…"
                            : sections.length === 0
                              ? "No operational Sections available"
                              : "Select a Section"}
                        </option>
                        {sections.map((section) => (
                          <option key={section.id} value={section.id}>
                            {section.academic_year.name} — {section.grade_level.name} — {section.name}
                          </option>
                        ))}
                      </Select>
                    )}
                    {sectionsState.kind === "loaded" && sections.length === 0 ? (
                      <p className="mt-2 text-sm text-muted-foreground">
                        No operational Sections are available. Configure an active School Year and Grade Level first.
                      </p>
                    ) : null}
                    {fieldMessage(errors, "section_id") ? (
                      <p id="section-error" className="mt-1 text-sm text-destructive">
                        {fieldMessage(errors, "section_id")}
                      </p>
                    ) : null}
                  </div>
                  <div>
                    <Label htmlFor="bulk-import-start-date">Start date</Label>
                    <Input
                      id="bulk-import-start-date"
                      type="date"
                      value={startDate}
                      disabled={busy}
                      className="mt-1.5"
                      onChange={(event) => {
                        invalidatePreview();
                        setStartDate(event.target.value);
                      }}
                    />
                    {fieldMessage(errors, "start_date") ? (
                      <p className="mt-1 text-sm text-destructive">{fieldMessage(errors, "start_date")}</p>
                    ) : null}
                  </div>
                  <div>
                    <Label htmlFor="bulk-import-end-date">End date (optional)</Label>
                    <Input
                      id="bulk-import-end-date"
                      type="date"
                      value={endDate}
                      disabled={busy}
                      className="mt-1.5"
                      onChange={(event) => {
                        invalidatePreview();
                        setEndDate(event.target.value);
                      }}
                    />
                    {fieldMessage(errors, "end_date") ? (
                      <p className="mt-1 text-sm text-destructive">{fieldMessage(errors, "end_date")}</p>
                    ) : null}
                  </div>
                </fieldset>
              ) : null}

              <div>
                <Label htmlFor="bulk-import-file">CSV or XLSX file</Label>
                <Input
                  key={fileInputKey}
                  id="bulk-import-file"
                  type="file"
                  accept=".csv,.xlsx"
                  disabled={busy}
                  className="mt-1.5 h-auto py-2"
                  onChange={(event) => {
                    invalidatePreview();
                    setFile(event.target.files?.[0] ?? null);
                  }}
                />
                {file ? (
                  <p className="mt-2 text-sm text-foreground">
                    {file.name} · {formatBytes(file.size)}
                  </p>
                ) : null}
                {fieldMessage(errors, "file") ? (
                  <p className="mt-1 text-sm text-destructive">{fieldMessage(errors, "file")}</p>
                ) : null}
              </div>

              <Alert>
                <FileSpreadsheet aria-hidden="true" />
                <AlertTitle>File requirements</AlertTitle>
                <AlertDescription>
                  <p>Required columns: username, first_name, last_name, email{kind === "PARENT_GUARDIAN" ? ", student_username" : ""}.</p>
                  <p>Maximum 1,000 nonblank rows and 2 MiB. Passwords must not be included.</p>
                  <p>Existing users are matched only by username and never silently updated. Parent learner usernames must identify existing active Students.</p>
                </AlertDescription>
              </Alert>

              <div>
                <CurriculumPrimaryButton
                  type="button"
                  disabled={!canValidate}
                  onClick={() => void validateFile()}
                >
                  {workflow.kind === "validating" ? "Validating…" : "Validate file"}
                </CurriculumPrimaryButton>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {workflow.kind === "preview" && preview ? (
        <PreviewPanel
          preview={preview}
          notice={workflow.notice}
          onEdit={() => setWorkflow({ kind: "configure" })}
          onContinue={() => { setAttested(false); setWorkflow({ kind: "confirmation", preview }); }}
        />
      ) : null}

      {(workflow.kind === "confirmation" || workflow.kind === "confirming") && preview ? (
        <ConfirmationPanel
          preview={preview}
          pending={workflow.kind === "confirming"}
          attested={attested}
          onAttestedChange={(value) => { setAttested(value); setErrors({}); }}
          attestationError={fieldMessage(errors, "verify_relationships")}
          onBack={() => { setAttested(false); setWorkflow({ kind: "preview", preview }); }}
          onConfirm={() => void confirmImport()}
        />
      ) : null}

      {workflow.kind === "results" ? (
        <ResultsPanel result={workflow.result} onReset={resetImport} />
      ) : null}
    </AssessmentPageShell>
  );
}

function PreviewPanel({
  preview,
  notice,
  onEdit,
  onContinue,
}: {
  preview: BulkImportPreview;
  notice?: string;
  onEdit: () => void;
  onContinue: () => void;
}) {
  return (
    <Card className="mt-5">
      <CardHeader>
        <CardTitle><h2>Validation preview</h2></CardTitle>
      </CardHeader>
      <CardContent>
        {notice ? (
          <Alert variant="destructive" className="mb-4">
            <AlertCircle aria-hidden="true" />
            <AlertDescription>{notice}</AlertDescription>
          </Alert>
        ) : null}
        <dl className="grid gap-3 sm:grid-cols-3">
          <SummaryValue label="Total rows" value={preview.summary.total_rows} />
          <SummaryValue label="Valid" value={preview.summary.valid_rows} />
          <SummaryValue label="Needs attention" value={preview.summary.invalid_rows} />
        </dl>
        <Alert variant={preview.summary.can_confirm ? "success" : "destructive"} className="mt-4">
          {preview.summary.can_confirm ? <CheckCircle2 aria-hidden="true" /> : <AlertCircle aria-hidden="true" />}
          <AlertDescription>
            {preview.summary.can_confirm
              ? "The file is ready to confirm."
              : "Correct the file and upload it again before creating accounts."}
          </AlertDescription>
        </Alert>
        <ImportRowsTable preview={preview} />
        <div className="mt-5 flex flex-wrap gap-3">
          <CurriculumSecondaryButton type="button" onClick={onEdit}>
            Choose another file
          </CurriculumSecondaryButton>
          <CurriculumPrimaryButton
            type="button"
            disabled={!preview.summary.can_confirm}
            onClick={onContinue}
          >
            Review and confirm
          </CurriculumPrimaryButton>
        </div>
      </CardContent>
    </Card>
  );
}

function ConfirmationPanel({
  preview,
  pending,
  attested,
  onAttestedChange,
  attestationError,
  onBack,
  onConfirm,
}: {
  preview: BulkImportPreview;
  pending: boolean;
  attested: boolean;
  onAttestedChange: (value: boolean) => void;
  attestationError: string | null;
  onBack: () => void;
  onConfirm: () => void;
}) {
  return (
    <Card className="mt-5">
      <CardHeader><CardTitle><h2>Confirm import</h2></CardTitle></CardHeader>
      <CardContent>
        <p className="text-sm leading-6 text-muted-foreground">
          Confirm {preview.summary.valid_rows} {KIND_LABELS[preview.kind].toLowerCase()} row{preview.summary.valid_rows === 1 ? "" : "s"}
          {preview.context ? ` for ${preview.context.section.name}` : ""}.
        </p>
        {preview.context ? (
          <dl className="mt-4 grid gap-3 rounded-xl border border-border bg-muted/30 p-4 text-sm sm:grid-cols-3">
            <div>
              <dt className="font-medium text-muted-foreground">Section</dt>
              <dd className="mt-1 font-semibold text-foreground">
                {preview.context.section.name}
              </dd>
            </div>
            <div>
              <dt className="font-medium text-muted-foreground">Start date</dt>
              <dd className="mt-1 font-semibold text-foreground">
                {preview.context.start_date}
              </dd>
            </div>
            <div>
              <dt className="font-medium text-muted-foreground">End date</dt>
              <dd className="mt-1 font-semibold text-foreground">
                {preview.context.end_date ?? "Not set"}
              </dd>
            </div>
          </dl>
        ) : null}
        <Alert className="mt-4">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>
            New accounts are created without passwords. Use the existing account-setup process afterward. This action does not automatically send setup invitations.
          </AlertDescription>
        </Alert>
        {preview.kind === "PARENT_GUARDIAN" ? (
          <div className="mt-4 rounded-xl border border-border p-4">
            <label htmlFor="bulk-import-verify-relationships" className="flex items-start gap-3 text-sm leading-6">
              <input id="bulk-import-verify-relationships" type="checkbox" checked={attested} disabled={pending}
                aria-invalid={Boolean(attestationError)} aria-describedby={attestationError ? "bulk-import-attestation-error" : undefined}
                onChange={(event) => onAttestedChange(event.target.checked)} className="mt-1 size-4 accent-sky-700" />
              I confirm that I have verified the Parent/Guardian and learner relationships shown in this import.
            </label>
            {attestationError ? <p id="bulk-import-attestation-error" role="alert" className="mt-2 text-sm text-destructive">{attestationError}</p> : null}
          </div>
        ) : null}
        <div className="mt-5 flex flex-wrap gap-3">
          <CurriculumSecondaryButton type="button" disabled={pending} onClick={onBack}>Back to preview</CurriculumSecondaryButton>
          <CurriculumPrimaryButton type="button" disabled={pending || (preview.kind === "PARENT_GUARDIAN" && !attested)} onClick={onConfirm}>
            {pending ? "Confirming import…" : "Confirm import"}
          </CurriculumPrimaryButton>
        </div>
      </CardContent>
    </Card>
  );
}

function ResultsPanel({ result, onReset }: { result: BulkImportConfirmResult; onReset: () => void }) {
  return (
    <Card className="mt-5">
      <CardHeader><CardTitle><h2>Import complete</h2></CardTitle></CardHeader>
      <CardContent>
        <Alert variant="success">
          <CheckCircle2 aria-hidden="true" />
          <AlertDescription>
            Created {result.summary.created_users} account{result.summary.created_users === 1 ? "" : "s"}; matched {result.summary.matched_users} existing account{result.summary.matched_users === 1 ? "" : "s"}.
            {result.kind === "STUDENT_ROSTER" ? ` ${result.summary.created_enrollments} enrolled; ${result.summary.existing_enrollments} enrollment${result.summary.existing_enrollments === 1 ? "" : "s"} already existed.` : ""}
            {result.kind === "PARENT_GUARDIAN" ? ` ${result.summary.verified_relationships} relationship${result.summary.verified_relationships === 1 ? "" : "s"} verified; ${result.summary.already_verified_relationships} already verified.` : ""}
          </AlertDescription>
        </Alert>
        <p className="mt-4 text-sm text-muted-foreground">
          Import type: {KIND_LABELS[result.kind]}
          {result.context ? ` · ${result.context.section.name}` : ""}
        </p>
        <div className="mt-4 overflow-x-auto rounded-xl border">
          <table className="w-full min-w-160 text-left text-sm">
            <thead className="bg-muted/60"><tr><th className="p-3">Row</th><th className="p-3">Username</th><th className="p-3">Name</th><th className="p-3">Account</th>{result.kind === "STUDENT_ROSTER" ? <th className="p-3">Enrollment</th> : null}{result.kind === "PARENT_GUARDIAN" ? <><th className="p-3">Learner</th><th className="p-3">Relationship</th></> : null}</tr></thead>
            <tbody>{result.rows.map((row) => <tr key={row.row_number} className="border-t"><td className="p-3">{row.row_number}</td><td className="p-3">{row.user.username}</td><td className="p-3">{displayName(row.user.first_name, row.user.last_name)}</td><td className="p-3">{row.user_action === "CREATED" ? "User created" : row.user_action === "MATCHED" ? "Existing user matched" : "User reused from this file"}</td>{result.kind === "STUDENT_ROSTER" ? <td className="p-3">{row.enrollment_action === "ENROLLED" ? "Student enrolled" : "Enrollment already exists"}</td> : null}{result.kind === "PARENT_GUARDIAN" ? <><td className="p-3">{row.student?.username}</td><td className="p-3">{row.relationship_action === "VERIFIED" ? "Relationship verified" : "Relationship already verified"}</td></> : null}</tr>)}</tbody>
          </table>
        </div>
        <p className="mt-4 text-sm text-muted-foreground">Account setup can be sent or generated from User Administration.</p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link href="/workspace/users" className="inline-flex h-11 items-center justify-center rounded-xl border border-sky-200 bg-white px-5 text-sm font-semibold text-sky-900 outline-none transition hover:bg-sky-50 focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:border-sky-800/60 dark:bg-card dark:text-sky-200">Back to user administration</Link>
          <CurriculumPrimaryButton type="button" onClick={onReset}><RotateCcw aria-hidden="true" className="size-4" />Import another file</CurriculumPrimaryButton>
        </div>
      </CardContent>
    </Card>
  );
}

function SummaryValue({ label, value }: { label: string; value: number }) {
  return <div className="rounded-xl border bg-muted/30 p-4"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="mt-1 text-2xl font-semibold text-foreground">{value}</dd></div>;
}

function ImportRowsTable({ preview }: { preview: BulkImportPreview }) {
  return (
    <div className="mt-4 overflow-x-auto rounded-xl border">
      <table className="w-full min-w-180 text-left text-sm">
        <thead className="bg-muted/60"><tr><th className="p-3">Row</th><th className="p-3">Username</th><th className="p-3">Name</th>{preview.kind === "PARENT_GUARDIAN" ? <th className="p-3">Exact learner</th> : null}<th className="p-3">Planned action / validation</th></tr></thead>
        <tbody>
          {preview.rows.map((row) => {
            const messages = Object.entries(row.errors).flatMap(([field, values]) => (values ?? []).map((value) => `${field}: ${value}`));
            const userAction = row.user_action === "MATCH" ? `Existing user matched: ${row.matched_user?.username}` : row.user_action === "REUSE_IN_FILE" ? "Parent account reused from this file" : "User created";
            const domainAction = preview.kind === "STUDENT_ROSTER" ? (row.enrollment_action === "EXISTS" ? "Enrollment already exists" : "Student enrolled") : preview.kind === "PARENT_GUARDIAN" ? (row.relationship_action === "ALREADY_VERIFIED" ? "Relationship already verified" : row.relationship_action === "VERIFY_EXISTING" ? "Existing relationship awaiting verification" : "New relationship to verify") : null;
            return <tr key={row.row_number} className={cn("border-t align-top", messages.length > 0 && "bg-rose-50/70 dark:bg-rose-950/20")}><td className="p-3">{row.row_number}</td><td className="p-3">{row.data.username}</td><td className="p-3">{displayName(row.data.first_name, row.data.last_name)}</td>{preview.kind === "PARENT_GUARDIAN" ? <td className="p-3">{row.student ? `${row.student.username} (${displayName(row.student.first_name, row.student.last_name)})` : row.data.student_username}</td> : null}<td className="p-3">{messages.length === 0 ? <span className="font-medium text-emerald-700 dark:text-emerald-300">{userAction}{domainAction ? `; ${domainAction}` : ""}</span> : <ul aria-label={`Errors for row ${row.row_number}`} className="list-disc space-y-1 pl-4 text-destructive">{messages.map((item) => <li key={item}>{item}</li>)}</ul>}</td></tr>;
          })}
        </tbody>
      </table>
    </div>
  );
}
