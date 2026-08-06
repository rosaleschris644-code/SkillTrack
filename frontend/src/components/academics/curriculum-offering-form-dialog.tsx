"use client";

import { LoaderCircle, Plus, RotateCw, Save } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import {
  COURSE_TYPE_LABELS,
  TRACK_LABELS,
} from "@/components/academics/course-metadata-labels";
import {
  CurriculumPrimaryButton,
  CurriculumSecondaryButton,
  RequiredMark,
} from "@/components/academics/mutation-form-helpers";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  createCurriculumSubject,
  loadCurriculumFrameworkList,
  loadGradeLevelList,
  loadSubjectList,
  updateCurriculumSubject,
} from "@/lib/academics/client";
import type {
  CurriculumFrameworkRecord,
  CurriculumSubjectField,
  CurriculumSubjectPatchInput,
  CurriculumSubjectRecord,
  GradeLevelRecord,
  SubjectRecord,
} from "@/lib/academics/types";

const ELECTIVE_COURSE_TYPES = new Set(["ACADEMIC_ELECTIVE", "TECH_PRO_ELECTIVE"]);
const COURSE_TYPE_TRACK: Record<string, string> = {
  ACADEMIC_ELECTIVE: "ACADEMIC",
  TECH_PRO_ELECTIVE: "TECH_PRO",
};

interface FormValues {
  frameworkId: string;
  gradeLevelId: string;
  subjectId: string;
  courseType: string;
  track: string;
  cluster: string;
  is_active: boolean;
}

function valuesFromOffering(offering?: CurriculumSubjectRecord): FormValues {
  if (!offering) {
    return {
      frameworkId: "",
      gradeLevelId: "",
      subjectId: "",
      courseType: "",
      track: "",
      cluster: "",
      is_active: true,
    };
  }
  return {
    frameworkId: String(offering.framework.id),
    gradeLevelId: String(offering.grade_level.id),
    subjectId: String(offering.subject.id),
    courseType: offering.course_type ?? "",
    track: offering.track ?? "",
    cluster: offering.cluster,
    is_active: offering.is_active,
  };
}

function isElectiveCourseType(courseType: string): boolean {
  return ELECTIVE_COURSE_TYPES.has(courseType);
}

/** Deterministic course-type -> track/cluster transition (backend's four-state model). */
function applyCourseTypeChange(current: FormValues, courseType: string): FormValues {
  if (!isElectiveCourseType(courseType)) {
    return { ...current, courseType, track: "", cluster: "" };
  }
  return { ...current, courseType, track: COURSE_TYPE_TRACK[courseType] };
}

interface NormalizedValues {
  framework: number;
  subject: number;
  grade_level: number;
  course_type: string | null;
  track: string | null;
  cluster: string;
  is_active: boolean;
}

function normalize(values: FormValues): NormalizedValues {
  return {
    framework: Number(values.frameworkId),
    subject: Number(values.subjectId),
    grade_level: Number(values.gradeLevelId),
    course_type: values.courseType === "" ? null : values.courseType,
    track: values.track === "" ? null : values.track,
    cluster: values.cluster.trim(),
    is_active: values.is_active,
  };
}

function buildPatch(
  original: CurriculumSubjectRecord,
  values: FormValues,
): CurriculumSubjectPatchInput {
  const next = normalize(values);
  const patch: CurriculumSubjectPatchInput = {};
  if (next.framework !== original.framework.id) patch.framework = next.framework;
  if (next.subject !== original.subject.id) patch.subject = next.subject;
  if (next.grade_level !== original.grade_level.id) {
    patch.grade_level = next.grade_level;
  }
  if (next.course_type !== original.course_type) {
    patch.course_type = next.course_type;
  }
  if (next.track !== original.track) patch.track = next.track;
  if (next.cluster !== original.cluster) patch.cluster = next.cluster;
  if (next.is_active !== original.is_active) patch.is_active = next.is_active;
  return patch;
}

function validate(values: FormValues): Partial<Record<CurriculumSubjectField, string>> {
  const errors: Partial<Record<CurriculumSubjectField, string>> = {};
  if (!values.frameworkId) errors.framework = "Select a framework.";
  if (!values.gradeLevelId) errors.grade_level = "Select a grade level.";
  if (!values.subjectId) errors.subject = "Select a subject.";
  if (isElectiveCourseType(values.courseType) && !values.cluster.trim()) {
    errors.cluster = "Enter a cluster for this elective.";
  }
  return errors;
}

function mutationErrorMessage(status: number, mode: "create" | "edit"): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "Curriculum configuration is available only to administrators.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return mode === "create"
    ? "We could not create the curriculum offering. Please try again."
    : "We could not save the curriculum offering. Please try again.";
}

type LookupStatus = "loading" | "error" | "ready";

interface LookupState<T> {
  status: LookupStatus;
  data: T[];
}

const LOOKUP_LOADING: LookupState<never> = { status: "loading", data: [] };

interface CurriculumOfferingFormDialogProps {
  mode: "create" | "edit";
  open: boolean;
  onOpenChange: (open: boolean) => void;
  offering?: CurriculumSubjectRecord;
  onSaved: (record: CurriculumSubjectRecord, mode: "create" | "edit") => void;
}

export function CurriculumOfferingFormDialog({
  mode,
  open,
  onOpenChange,
  offering,
  onSaved,
}: CurriculumOfferingFormDialogProps) {
  const [values, setValues] = useState<FormValues>(() =>
    valuesFromOffering(offering),
  );
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<CurriculumSubjectField, string>>
  >({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [frameworks, setFrameworks] =
    useState<LookupState<CurriculumFrameworkRecord>>(LOOKUP_LOADING);
  const [gradeLevels, setGradeLevels] =
    useState<LookupState<GradeLevelRecord>>(LOOKUP_LOADING);
  const [subjects, setSubjects] = useState<LookupState<SubjectRecord>>(
    LOOKUP_LOADING,
  );
  const [lookupAttempt, setLookupAttempt] = useState(0);
  const pendingRef = useRef(false);
  const mountedRef = useRef(true);
  const controllerRef = useRef<AbortController | null>(null);
  const requestGenerationRef = useRef(0);
  const summaryRef = useRef<HTMLDivElement>(null);

  // Reset the form whenever the dialog opens for a (possibly new) record —
  // computed during render (React's documented pattern for adjusting state
  // from a changed derived value) rather than in an effect, since
  // unconditionally calling setState in an effect body causes cascading
  // renders.
  const resetKey = open ? `open:${offering?.id ?? "create"}` : "closed";
  const [committedResetKey, setCommittedResetKey] = useState(resetKey);
  if (open && committedResetKey !== resetKey) {
    setCommittedResetKey(resetKey);
    setValues(valuesFromOffering(offering));
    setFieldErrors({});
    setFormError(null);
  }

  // Framework/grade-level/subject lookup state is reset back to "loading"
  // during render (same documented pattern as resetKey above) whenever the
  // dialog opens or a failed load is retried, rather than via a synchronous
  // setState call inside the effect below — the effect itself only ever
  // calls setState from its async .then()/.catch() callbacks.
  const lookupResetKey = open ? `open:${lookupAttempt}` : "closed";
  const [committedLookupResetKey, setCommittedLookupResetKey] =
    useState(lookupResetKey);
  if (open && committedLookupResetKey !== lookupResetKey) {
    setCommittedLookupResetKey(lookupResetKey);
    setFrameworks(LOOKUP_LOADING);
    setGradeLevels(LOOKUP_LOADING);
    setSubjects(LOOKUP_LOADING);
  }

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
    };
  }, []);

  // Framework/grade-level/subject options must always include inactive
  // records and are independent of the section list's own include-inactive
  // toggle, so this dialog loads its own copies every time it opens (or a
  // failed load is retried) rather than reusing the section's already
  // filtered list state.
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();

    loadCurriculumFrameworkList({ includeInactive: true }, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setFrameworks(
          result.ok
            ? { status: "ready", data: result.data }
            : { status: "error", data: [] },
        );
      })
      .catch(() => {
        if (!controller.signal.aborted) setFrameworks({ status: "error", data: [] });
      });

    loadGradeLevelList({ includeInactive: true }, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setGradeLevels(
          result.ok
            ? { status: "ready", data: result.data }
            : { status: "error", data: [] },
        );
      })
      .catch(() => {
        if (!controller.signal.aborted) setGradeLevels({ status: "error", data: [] });
      });

    loadSubjectList({ includeInactive: true }, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setSubjects(
          result.ok
            ? { status: "ready", data: result.data }
            : { status: "error", data: [] },
        );
      })
      .catch(() => {
        if (!controller.signal.aborted) setSubjects({ status: "error", data: [] });
      });

    return () => controller.abort();
  }, [open, lookupAttempt]);

  function focusSummary() {
    window.requestAnimationFrame(() => summaryRef.current?.focus());
  }

  function clearFieldError(field: CurriculumSubjectField) {
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  function updateField<K extends keyof FormValues>(
    field: K,
    value: FormValues[K],
  ) {
    setValues((current) => ({ ...current, [field]: value }));
    if (field === "frameworkId") clearFieldError("framework");
    if (field === "gradeLevelId") clearFieldError("grade_level");
    if (field === "subjectId") clearFieldError("subject");
    if (field === "cluster") clearFieldError("cluster");
    setFormError(null);
  }

  function updateCourseType(courseType: string) {
    setValues((current) => applyCourseTypeChange(current, courseType));
    clearFieldError("course_type");
    clearFieldError("track");
    clearFieldError("cluster");
    setFormError(null);
  }

  const lookupsReady =
    frameworks.status === "ready" &&
    gradeLevels.status === "ready" &&
    subjects.status === "ready";
  const lookupsFailed =
    frameworks.status === "error" ||
    gradeLevels.status === "error" ||
    subjects.status === "error";

  const isElective = isElectiveCourseType(values.courseType);
  const patch = offering ? buildPatch(offering, values) : null;
  const hasChanges = mode === "create" || Object.keys(patch ?? {}).length > 0;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingRef.current || !lookupsReady) return;

    const validationErrors = validate(values);
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      setFormError("Please correct the highlighted fields.");
      focusSummary();
      return;
    }

    if (mode === "edit" && !hasChanges) {
      return;
    }

    pendingRef.current = true;
    setIsPending(true);
    setFieldErrors({});
    setFormError(null);
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const generation = requestGenerationRef.current + 1;
    requestGenerationRef.current = generation;

    try {
      const result =
        mode === "create"
          ? await createCurriculumSubject(normalize(values), controller.signal)
          : await updateCurriculumSubject(
              (offering as CurriculumSubjectRecord).id,
              patch ?? {},
              controller.signal,
            );

      if (
        !mountedRef.current ||
        controller.signal.aborted ||
        requestGenerationRef.current !== generation
      ) {
        return;
      }

      const expectedStatus = mode === "create" ? 201 : 200;
      if (result.ok && result.status === expectedStatus) {
        onSaved(result.data, mode);
        onOpenChange(false);
        return;
      }

      const status = result.ok ? 502 : result.status;
      setFieldErrors(result.ok ? {} : result.fieldErrors);
      setFormError(
        (!result.ok && result.nonFieldError) ||
          mutationErrorMessage(status, mode),
      );
      focusSummary();
    } catch (reason: unknown) {
      if (
        controller.signal.aborted ||
        (reason instanceof DOMException && reason.name === "AbortError")
      ) {
        return;
      }
      if (mountedRef.current && requestGenerationRef.current === generation) {
        setFormError(mutationErrorMessage(0, mode));
        focusSummary();
      }
    } finally {
      if (requestGenerationRef.current === generation) {
        pendingRef.current = false;
        if (mountedRef.current) setIsPending(false);
      }
    }
  }

  const title = mode === "create" ? "Add curriculum offering" : "Edit curriculum offering";
  const fieldsDisabled = isPending || !lookupsReady;

  return (
    <Dialog
      open={open}
      onOpenChange={(next, eventDetails) => {
        if (!next && isPending) {
          eventDetails.cancel();
          return;
        }
        onOpenChange(next);
      }}
    >
      <DialogContent closeDisabled={isPending}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {mode === "create"
              ? "Define a new curriculum offering across framework, subject, and grade level."
              : "Update the details for this curriculum offering."}
          </DialogDescription>
        </DialogHeader>

        <form noValidate onSubmit={(event) => void handleSubmit(event)}>
          <DialogBody className="grid gap-5">
            {formError ? (
              <Alert
                ref={summaryRef}
                variant="destructive"
                role="alert"
                aria-live="assertive"
                tabIndex={-1}
                className="outline-none focus-visible:ring-3 focus-visible:ring-destructive/30"
              >
                <AlertTitle>We could not submit the form.</AlertTitle>
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            ) : null}

            {lookupsFailed ? (
              <Alert variant="destructive" aria-live="assertive">
                <AlertTitle>
                  We could not load framework, grade level, or subject options.
                </AlertTitle>
                <AlertDescription>
                  <p>Please try again.</p>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setLookupAttempt((attempt) => attempt + 1)}
                    className="mt-1"
                  >
                    <RotateCw aria-hidden="true" />
                    Try again
                  </Button>
                </AlertDescription>
              </Alert>
            ) : !lookupsReady ? (
              <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
                Loading framework, grade level, and subject options…
              </p>
            ) : null}

            <div>
              <Label htmlFor="offering-framework" className="text-slate-700">
                Framework
                <RequiredMark />
              </Label>
              <Select
                id="offering-framework"
                value={values.frameworkId}
                disabled={fieldsDisabled}
                aria-invalid={Boolean(fieldErrors.framework)}
                aria-describedby={
                  fieldErrors.framework ? "offering-framework-error" : undefined
                }
                onChange={(event) =>
                  updateField("frameworkId", event.target.value)
                }
                className="mt-1.5 h-10 rounded-xl border-slate-200 bg-white px-3 focus-visible:border-sky-500 focus-visible:ring-sky-500/20"
              >
                <option value="">Select framework</option>
                {frameworks.data.map((framework) => (
                  <option key={framework.id} value={framework.id}>
                    {framework.code} — {framework.name}
                    {framework.is_active ? "" : " — Inactive"}
                  </option>
                ))}
              </Select>
              {fieldErrors.framework ? (
                <p
                  id="offering-framework-error"
                  className="mt-1.5 text-sm text-destructive"
                >
                  {fieldErrors.framework}
                </p>
              ) : null}
            </div>

            <div>
              <Label htmlFor="offering-grade-level" className="text-slate-700">
                Grade level
                <RequiredMark />
              </Label>
              <Select
                id="offering-grade-level"
                value={values.gradeLevelId}
                disabled={fieldsDisabled}
                aria-invalid={Boolean(fieldErrors.grade_level)}
                aria-describedby={
                  fieldErrors.grade_level ? "offering-grade-level-error" : undefined
                }
                onChange={(event) =>
                  updateField("gradeLevelId", event.target.value)
                }
                className="mt-1.5 h-10 rounded-xl border-slate-200 bg-white px-3 focus-visible:border-sky-500 focus-visible:ring-sky-500/20"
              >
                <option value="">Select grade level</option>
                {gradeLevels.data.map((gradeLevel) => (
                  <option key={gradeLevel.id} value={gradeLevel.id}>
                    {gradeLevel.name}
                    {gradeLevel.is_active ? "" : " — Inactive"}
                  </option>
                ))}
              </Select>
              {fieldErrors.grade_level ? (
                <p
                  id="offering-grade-level-error"
                  className="mt-1.5 text-sm text-destructive"
                >
                  {fieldErrors.grade_level}
                </p>
              ) : null}
            </div>

            <div>
              <Label htmlFor="offering-subject" className="text-slate-700">
                Subject
                <RequiredMark />
              </Label>
              <Select
                id="offering-subject"
                value={values.subjectId}
                disabled={fieldsDisabled}
                aria-invalid={Boolean(fieldErrors.subject)}
                aria-describedby={
                  fieldErrors.subject ? "offering-subject-error" : undefined
                }
                onChange={(event) =>
                  updateField("subjectId", event.target.value)
                }
                className="mt-1.5 h-10 rounded-xl border-slate-200 bg-white px-3 focus-visible:border-sky-500 focus-visible:ring-sky-500/20"
              >
                <option value="">Select subject</option>
                {subjects.data.map((subject) => (
                  <option key={subject.id} value={subject.id}>
                    {subject.name}
                    {subject.is_active ? "" : " — Inactive"}
                  </option>
                ))}
              </Select>
              {fieldErrors.subject ? (
                <p
                  id="offering-subject-error"
                  className="mt-1.5 text-sm text-destructive"
                >
                  {fieldErrors.subject}
                </p>
              ) : null}
            </div>

            <div>
              <Label htmlFor="offering-course-type" className="text-slate-700">
                Course type
              </Label>
              <Select
                id="offering-course-type"
                value={values.courseType}
                disabled={fieldsDisabled}
                onChange={(event) => updateCourseType(event.target.value)}
                className="mt-1.5 h-10 rounded-xl border-slate-200 bg-white px-3 focus-visible:border-sky-500 focus-visible:ring-sky-500/20"
              >
                <option value="">Unclassified</option>
                {Object.entries(COURSE_TYPE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>

            {isElective ? (
              <div>
                <Label htmlFor="offering-track" className="text-slate-700">
                  Track
                </Label>
                <Select
                  id="offering-track"
                  value={values.track}
                  disabled
                  aria-describedby="offering-track-help"
                  className="mt-1.5 h-10 rounded-xl border-slate-200 bg-white px-3"
                >
                  <option value={values.track}>
                    {TRACK_LABELS[values.track] ?? values.track}
                  </option>
                </Select>
                <p
                  id="offering-track-help"
                  className="mt-1.5 text-sm text-muted-foreground"
                >
                  Track is determined by Course type.
                </p>
              </div>
            ) : null}

            {isElective ? (
              <div>
                <Label htmlFor="offering-cluster" className="text-slate-700">
                  Cluster
                  <RequiredMark />
                </Label>
                <Input
                  id="offering-cluster"
                  value={values.cluster}
                  required
                  maxLength={150}
                  disabled={fieldsDisabled}
                  aria-invalid={Boolean(fieldErrors.cluster)}
                  aria-describedby={
                    fieldErrors.cluster
                      ? "offering-cluster-error"
                      : "offering-cluster-help"
                  }
                  onChange={(event) =>
                    updateField("cluster", event.target.value)
                  }
                  className="mt-1.5 h-10 rounded-xl border-slate-200 bg-white px-3 focus-visible:border-sky-500 focus-visible:ring-sky-500/20"
                />
                <p
                  id="offering-cluster-help"
                  className="mt-1.5 text-sm text-muted-foreground"
                >
                  Identifies the elective cluster or specialization grouping
                  for this offering.
                </p>
                {fieldErrors.cluster ? (
                  <p
                    id="offering-cluster-error"
                    className="mt-1.5 text-sm text-destructive"
                  >
                    {fieldErrors.cluster}
                  </p>
                ) : null}
              </div>
            ) : null}

            <label
              htmlFor="offering-is-active"
              className="flex h-8 items-center gap-2 text-sm font-medium text-slate-700 select-none"
            >
              <Checkbox
                id="offering-is-active"
                checked={values.is_active}
                disabled={fieldsDisabled}
                onCheckedChange={(checked) =>
                  updateField("is_active", checked)
                }
                className="border-slate-300 focus-visible:border-sky-500 focus-visible:ring-sky-500/20 data-[checked]:border-sky-700 data-[checked]:bg-sky-700"
              />
              Active
            </label>
          </DialogBody>

          <DialogFooter>
            <DialogClose
              render={<CurriculumSecondaryButton type="button" disabled={isPending} />}
            >
              Cancel
            </DialogClose>
            <CurriculumPrimaryButton
              type="submit"
              disabled={
                isPending || !lookupsReady || (mode === "edit" && !hasChanges)
              }
            >
              {isPending ? (
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              ) : mode === "create" ? (
                <Plus aria-hidden="true" className="size-4" />
              ) : (
                <Save aria-hidden="true" className="size-4" />
              )}
              {isPending
                ? mode === "create"
                  ? "Creating…"
                  : "Saving…"
                : mode === "create"
                  ? "Create offering"
                  : "Save changes"}
            </CurriculumPrimaryButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
