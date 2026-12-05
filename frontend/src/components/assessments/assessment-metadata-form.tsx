"use client";

import { LoaderCircle, Save } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { TeacherIntegritySetting } from "@/components/assessments/assessment-integrity";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createAssessment,
  updateAssessment,
} from "@/lib/assessments/client";
import {
  ASSESSMENT_METADATA_LIMITS,
  type AssessmentCurriculumSubject,
  type AssessmentDetail,
  type AssessmentCreateMetadataInput,
  type AssessmentFieldErrors,
  type AssessmentMetadataField,
  type AssessmentUpdateMetadataInput,
} from "@/lib/assessments/types";
import {
  loadCurriculumSubjectOfferingList,
} from "@/lib/academics/client";
import type { CurriculumSubjectRecord } from "@/lib/academics/types";
import {
  describeCurriculumListError,
  useCurriculumList,
} from "@/components/academics/use-curriculum-list";

interface FormValues {
  answer_review_policy: "IMMEDIATE" | "AFTER_CLOSE" | "HIDDEN";
  title: string;
  description: string;
  instructions: string;
  subject: string;
  grade_level: string;
  duration_minutes: string;
  curriculum_subject: string;
  result_release_mode: "IMMEDIATE" | "MANUAL";
  randomize_delivery_order: boolean;
}

type FormField = keyof FormValues;
type UnresolvedSubmission = {
  submitted: FormValues;
  editedFields: ReadonlySet<FormField>;
  unconfirmedReceipt?: true;
};

type OfferingOption = CurriculumSubjectRecord | AssessmentCurriculumSubject;
type EditSaveOutcome =
  | { kind: "confirmed"; draft: AssessmentDetail }
  | { kind: "reconciling" };

interface AssessmentMetadataFormProps {
  mode: "create" | "edit";
  assessmentId?: number;
  creationOwnerId?: number;
  initialAssessment?: AssessmentDetail;
  onSaved: (assessment: AssessmentDetail) => EditSaveOutcome | void;
  onEditAccessLost?: (status: number) => void;
  onEditPendingChange?: (pending: boolean) => void;
  onEditSaveUnconfirmed?: () => void;
  onSavedTrackingChange?: (enabled: boolean | null) => void;
  editSaveBlocked?: boolean;
}

const UNCERTAIN_CREATION =
  "We could not confirm whether the draft was created. Check Assessments before trying again.";

const UNCERTAIN_UPDATE =
  "We could not confirm the save. Your edits are still here. Check the saved details before trying again.";

const EDIT_INPUT_CLASS = "mt-2 max-sm:min-h-touch pointer-coarse:min-h-touch";

const CREATE_CONTROL_CLASS =
  "mt-2 min-h-control w-full min-w-0 rounded-control border border-input bg-control px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:bg-disabled-surface disabled:text-disabled-foreground aria-invalid:border-destructive max-sm:min-h-touch pointer-coarse:min-h-touch";

const EMPTY_VALUES: FormValues = {
  title: "",
  description: "",
  instructions: "",
  subject: "",
  grade_level: "",
  duration_minutes: "",
  curriculum_subject: "",
  result_release_mode: "IMMEDIATE",
  randomize_delivery_order: false,
  answer_review_policy: "AFTER_CLOSE",
};

function valuesFromAssessment(assessment?: AssessmentDetail): FormValues {
  if (!assessment) return EMPTY_VALUES;
  return {
    title: assessment.title,
    description: assessment.description,
    instructions: assessment.instructions,
    subject: assessment.subject,
    grade_level: assessment.grade_level,
    duration_minutes: assessment.duration_minutes?.toString() ?? "",
    curriculum_subject: assessment.curriculum_subject?.id.toString() ?? "",
    result_release_mode: assessment.result_release_mode,
    randomize_delivery_order: assessment.randomize_delivery_order,
    answer_review_policy: assessment.answer_review_policy ?? "AFTER_CLOSE",
  };
}

function sameValues(left: FormValues, right: FormValues) {
  return (Object.keys(left) as (keyof FormValues)[]).every((field) => left[field] === right[field]);
}

const legacyFields = ["subject", "grade_level"] as const;
type LegacyField = (typeof legacyFields)[number];
type LegacyValues = Pick<FormValues, LegacyField>;
const curriculumFields = ["curriculum_subject", ...legacyFields] as const;
const editFieldLabels: Record<keyof FormValues, string> = {
  title: "Title", description: "Description", instructions: "Instructions", subject: "Subject",
  grade_level: "Grade level", curriculum_subject: "Subject by grade", duration_minutes: "Duration",
  result_release_mode: "Result release", answer_review_policy: "Correct-answer review",
  randomize_delivery_order: "Randomization",
};

function sameCurriculum(left: FormValues, right: FormValues) {
  return curriculumFields.every((field) => left[field] === right[field]);
}

function isLegacyField(field: keyof FormValues): field is LegacyField {
  return field === "subject" || field === "grade_level";
}

function rebaseFields<Field extends FormField>(
  fields: readonly Field[],
  previous: Pick<FormValues, Field>,
  entered: Pick<FormValues, Field>,
  saved: Pick<FormValues, Field>,
  recovery?: {
    normalized: Pick<FormValues, Field>;
    submitted?: Pick<FormValues, Field>;
    editedFields: ReadonlySet<FormField>;
  },
) {
  const values = { ...entered };
  const conflicts: FormField[] = [];
  for (const field of fields) {
    const editedAfterSubmit = recovery?.editedFields.has(field);
    if (recovery?.normalized[field] === saved[field] ||
        (!editedAfterSubmit && entered[field] === previous[field])) {
      values[field] = saved[field];
    } else if (saved[field] !== previous[field] && entered[field] !== saved[field] &&
        (!editedAfterSubmit || recovery?.submitted?.[field] !== saved[field])) {
      conflicts.push(field);
    }
  }
  return { values, conflicts };
}

function rebaseEditValues(
  previous: FormValues,
  entered: FormValues,
  saved: FormValues,
  recovery?: UnresolvedSubmission & { normalized: FormValues },
) {
  const offeringChanged = previous.curriculum_subject !== entered.curriculum_subject ||
    previous.curriculum_subject !== saved.curriculum_subject;
  const fields = (Object.keys(entered) as FormField[]).filter((field) =>
    !offeringChanged || !curriculumFields.some((curriculumField) => field === curriculumField),
  );
  const { values, conflicts } = rebaseFields(fields, previous, entered, saved, recovery);
  if (offeringChanged && (previous.curriculum_subject || saved.curriculum_subject)) {
    const editedAfterSubmit = curriculumFields.some((field) => recovery?.editedFields.has(field));
    const confirmedSubmission = recovery && sameCurriculum(recovery.submitted, saved);
    if (sameCurriculum(recovery?.normalized ?? entered, saved) ||
        (!editedAfterSubmit && sameCurriculum(previous, entered))) {
      for (const field of curriculumFields) values[field] = saved[field];
    } else if (!sameCurriculum(previous, saved) && (!editedAfterSubmit || !confirmedSubmission)) {
      conflicts.push("curriculum_subject");
    }
  }
  return { values, conflicts };
}

function normalizeEditValues(values: FormValues): FormValues {
  const duration = values.duration_minutes.trim();
  return {
    ...values,
    title: values.title.trim(),
    description: values.description.trim(),
    instructions: values.instructions.trim(),
    subject: values.curriculum_subject ? values.subject : values.subject.trim(),
    grade_level: values.curriculum_subject ? values.grade_level : values.grade_level.trim(),
    duration_minutes: duration ? Number(duration).toString() : "",
  };
}

function unresolvedConflicts(
  conflicts: FormField[], entered: FormValues, legacyFallback: LegacyValues, saved: FormValues,
  confirmedSubmission?: FormValues,
) {
  const hasLegacyFallback = Boolean(entered.curriculum_subject) && !saved.curriculum_subject;
  return conflicts.filter((field) => {
    if (field === "curriculum_subject") {
      return !sameCurriculum(entered, saved) && !(confirmedSubmission && sameCurriculum(confirmedSubmission, saved));
    }
    const hiddenLegacy = hasLegacyFallback && isLegacyField(field);
    const value = hiddenLegacy ? legacyFallback[field] : entered[field];
    const submitted = hiddenLegacy && confirmedSubmission?.curriculum_subject ? undefined : confirmedSubmission?.[field];
    return value !== saved[field] && submitted !== saved[field];
  });
}

function validateMetadata(
  values: FormValues,
  mode: "create" | "edit",
): AssessmentFieldErrors {
  const errors: AssessmentFieldErrors = {};
  const title = values.title.trim();
  const subject = values.subject.trim();
  const gradeLevel = values.grade_level.trim();
  const duration = values.duration_minutes.trim();

  if (!title) errors.title = "Enter an assessment title.";
  else if (title.length > ASSESSMENT_METADATA_LIMITS.title) {
    errors.title = `Use ${ASSESSMENT_METADATA_LIMITS.title} characters or fewer.`;
  }

  if (!values.curriculum_subject && !subject) errors.subject = "Enter a subject.";
  else if (!values.curriculum_subject && subject.length > ASSESSMENT_METADATA_LIMITS.subject) {
    errors.subject = `Use ${ASSESSMENT_METADATA_LIMITS.subject} characters or fewer.`;
  }

  if (!values.curriculum_subject && gradeLevel.length > ASSESSMENT_METADATA_LIMITS.grade_level) {
    errors.grade_level = `Use ${ASSESSMENT_METADATA_LIMITS.grade_level} characters or fewer.`;
  }

  if (duration) {
    const parsed = Number(duration);
    if (
      !/^\d+$/.test(duration) ||
      !Number.isInteger(parsed) ||
      parsed < 1 ||
      parsed > ASSESSMENT_METADATA_LIMITS.duration_minutes
    ) {
      errors.duration_minutes = "Enter a whole number from 1 through 600.";
    }
  }

  if (mode === "create" && !values.curriculum_subject) {
    errors.subject = "Enter a subject.";
  }
  return errors;
}

function updateMetadataFromValues(
  entered: FormValues,
  initialAssessment?: AssessmentDetail,
): AssessmentUpdateMetadataInput {
  const values = normalizeEditValues(entered);
  const base = {
    ...(values.answer_review_policy !== (initialAssessment?.answer_review_policy ?? "AFTER_CLOSE")
      ? { answer_review_policy: values.answer_review_policy } : {}),
    title: values.title,
    description: values.description,
    instructions: values.instructions,
    duration_minutes: values.duration_minutes ? Number(values.duration_minutes) : null,
    result_release_mode: values.result_release_mode,
    randomize_delivery_order: values.randomize_delivery_order,
  };
  if (values.curriculum_subject) {
    if (
      initialAssessment?.curriculum_subject &&
      Number(values.curriculum_subject) === initialAssessment.curriculum_subject.id
    ) {
      return base;
    }
    return { ...base, curriculum_subject: Number(values.curriculum_subject) };
  }
  if (initialAssessment?.curriculum_subject) {
    return base;
  }
  return {
    ...base,
    subject: values.subject,
    grade_level: values.grade_level,
  };
}

function createMetadataFromValues(values: FormValues): AssessmentCreateMetadataInput {
  const duration = values.duration_minutes.trim();
  return {
    ...(values.answer_review_policy !== "AFTER_CLOSE" ? { answer_review_policy: values.answer_review_policy } : {}),
    title: values.title.trim(),
    description: values.description.trim(),
    instructions: values.instructions.trim(),
    duration_minutes: duration ? Number(duration) : null,
    result_release_mode: values.result_release_mode,
    randomize_delivery_order: values.randomize_delivery_order,
    curriculum_subject: Number(values.curriculum_subject),
  };
}

function offeringLabel(offering: OfferingOption): string {
  return `${offering.framework.code} — ${offering.grade_level.name} — ${offering.subject.name}${offering.is_active ? "" : " — Inactive"}`;
}

function formErrorForStatus(status: number, mode: "create" | "edit") {
  if (status === 400) return "Please correct the highlighted fields.";
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "Assessment authoring is available only to teachers and administrators.";
  }
  if (status === 404) {
    return "This draft assessment is unavailable or no longer editable.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return mode === "create"
    ? "We could not create the assessment draft. Please try again."
    : "We could not save the assessment details. Please try again.";
}

export function AssessmentMetadataForm({
  mode,
  assessmentId,
  creationOwnerId,
  initialAssessment,
  onSaved,
  onEditAccessLost,
  onEditPendingChange,
  onEditSaveUnconfirmed,
  onSavedTrackingChange,
  editSaveBlocked = false,
}: AssessmentMetadataFormProps) {
  const [values, setValues] = useState<FormValues>(() =>
    valuesFromAssessment(initialAssessment),
  );
  const [editBaseline, setEditBaseline] = useState(() => ({
    observed: values,
    confirmed: values,
  }));
  const [editConfirmation, setEditConfirmation] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<FormField[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [unresolvedSubmission, setUnresolvedSubmission] = useState<UnresolvedSubmission | null>(null);
  const [legacyFallback, setLegacyFallback] = useState<LegacyValues>(() => ({
    subject: values.subject, grade_level: values.grade_level,
  }));
  const savedValues = valuesFromAssessment(initialAssessment);
  const isDirty = mode === "edit" && !sameValues(values, editBaseline.confirmed);
  const hasLegacyFallback = Boolean(values.curriculum_subject) && !savedValues.curriculum_subject;
  const currentConflicts = unresolvedConflicts(conflicts, values, legacyFallback, savedValues).filter((field) =>
    !values.curriculum_subject || !isLegacyField(field),
  );

  // Keep the pre-submit baseline until the save is ordered or a fresh read
  // resolves it, so an incidental snapshot cannot erase submitted intent.
  if (mode === "edit" && !isPending && (!unresolvedSubmission || !editSaveBlocked) &&
      (unresolvedSubmission || !sameValues(savedValues, editBaseline.observed))) {
    const recovery = unresolvedSubmission ? {
      submitted: normalizeEditValues(unresolvedSubmission.submitted),
      normalized: normalizeEditValues(values),
      editedFields: unresolvedSubmission.editedFields,
    } : undefined;
    const rebased = rebaseEditValues(editBaseline.confirmed, values, savedValues, recovery);
    const legacy = hasLegacyFallback && !editBaseline.confirmed.curriculum_subject
      ? rebaseFields(legacyFields, editBaseline.confirmed, legacyFallback, savedValues, recovery && {
        normalized: { subject: legacyFallback.subject.trim(), grade_level: legacyFallback.grade_level.trim() },
        submitted: recovery.submitted.curriculum_subject ? undefined : recovery.submitted,
        editedFields: recovery.editedFields,
      }) : null;
    const remainingConflicts = unresolvedConflicts(
      conflicts, rebased.values, legacy?.values ?? legacyFallback, savedValues, recovery?.submitted,
    );
    setEditBaseline({ observed: savedValues, confirmed: savedValues });
    setValues(rebased.values);
    if (legacy) setLegacyFallback(legacy.values);
    setConflicts([...new Set([...remainingConflicts, ...rebased.conflicts, ...(legacy?.conflicts ?? [])])]);
    if (unresolvedSubmission) {
      setUnresolvedSubmission(null);
      setEditConfirmation(sameValues(rebased.values, savedValues) ? "Saved details verified." : null);
    }
    if (formError === UNCERTAIN_UPDATE && (unresolvedSubmission || sameValues(rebased.values, savedValues))) {
      setFormError(null);
    }
  }
  const offerings = useCurriculumList(
    `${mode}-curriculum-offerings`,
    async (signal) => {
      const result = await loadCurriculumSubjectOfferingList(signal);
      if (mode === "edit" && !signal.aborted && !result.ok && result.status === 401) {
        onEditAccessLost?.(401);
      }
      return result;
    },
    (status) => mode === "create" && status === 403
      ? "You do not have permission to load subjects by grade."
      : describeCurriculumListError(status),
  );
  const [fieldErrors, setFieldErrors] = useState<AssessmentFieldErrors>({});
  const [creationDenied, setCreationDenied] = useState(false);
  const mountedRef = useRef(true);
  const pendingRef = useRef(false);
  const controllerRef = useRef<AbortController | null>(null);
  const requestGenerationRef = useRef(0);
  const summaryRef = useRef<HTMLDivElement>(null);
  const summaryFocusRequestedRef = useRef(false);
  const currentOffering = initialAssessment?.curriculum_subject ?? null;
  const offeringOptions: OfferingOption[] = (() => {
    const active = offerings.state.status === "loaded" ? offerings.state.data : [];
    if (!currentOffering) return active;
    return [
      currentOffering,
      ...active.filter((offering) => offering.id !== currentOffering.id),
    ];
  })();
  const hasQuestions = (initialAssessment?.questions.length ?? 0) > 0;
  const offeringMutationLocked = mode === "edit" && hasQuestions;
  const hasOfferingChange = mode === "edit" && values.curriculum_subject !== savedValues.curriculum_subject;
  const invalidOfferingChange = hasOfferingChange && (
    offeringMutationLocked || (!values.curriculum_subject && Boolean(currentOffering)) ||
    (Boolean(values.curriculum_subject) && (offerings.state.status !== "loaded" ||
      !offeringOptions.some((option) => option.is_active && String(option.id) === values.curriculum_subject)))
  );

  useLayoutEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
    };
  }, []);

  useLayoutEffect(() => {
    if (!formError || !summaryFocusRequestedRef.current) return;
    summaryFocusRequestedRef.current = false;
    summaryRef.current?.focus();
  }, [formError, fieldErrors]);

  function focusSummary() {
    summaryFocusRequestedRef.current = true;
  }

  function recordRecoveryEdit(field: FormField, value: FormValues[FormField]) {
    if (!unresolvedSubmission || values[field] === value) return;
    setUnresolvedSubmission((current) => current && !current.editedFields.has(field)
      ? { ...current, editedFields: new Set([...current.editedFields, field]) }
      : current);
  }

  function updateField(field: AssessmentMetadataField, value: string) {
    if (mode === "edit") setEditConfirmation(null);
    recordRecoveryEdit(field, value);
    setValues((current) => ({ ...current, [field]: value }));
    if (mode === "edit" && !unresolvedSubmission && field !== "curriculum_subject" && value === savedValues[field]) {
      setConflicts((current) => current.filter((conflict) => conflict !== field));
    }
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
    setFormError(null);
  }

  function updateOffering(value: string) {
    if (mode === "edit") setEditConfirmation(null);
    recordRecoveryEdit("curriculum_subject", value);
    if (!values.curriculum_subject) {
      setLegacyFallback({ subject: values.subject, grade_level: values.grade_level });
    }
    const selected = offeringOptions.find((offering) => String(offering.id) === value);
    setValues((current) => ({
      ...current,
      curriculum_subject: value,
      subject: value
        ? selected?.subject.name ?? ""
        : legacyFallback.subject,
      grade_level: value
        ? selected?.grade_level.name ?? ""
        : legacyFallback.grade_level,
    }));
    setFieldErrors((current) => {
      const next = { ...current };
      delete next.curriculum_subject;
      delete next.subject;
      delete next.grade_level;
      return next;
    });
    setFormError(null);
  }

  function keepSavedCurriculum() {
    setEditConfirmation(null);
    setValues((current) => ({
      ...current, curriculum_subject: savedValues.curriculum_subject,
      subject: savedValues.subject, grade_level: savedValues.grade_level,
    }));
    setConflicts((current) => current.filter((field) => !curriculumFields.some((item) => item === field)));
    setFieldErrors((current) => {
      const next = { ...current };
      for (const field of curriculumFields) delete next[field];
      return next;
    });
    setFormError(null);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingRef.current || creationDenied || editSaveBlocked || (mode === "create" && offerings.state.status !== "loaded")) return;
    if (mode === "edit") setEditConfirmation(null);

    const validationErrors = validateMetadata(values, mode);
    if (mode === "create" && !offeringOptions.some((offering) => String(offering.id) === values.curriculum_subject)) {
      delete validationErrors.subject;
      validationErrors.curriculum_subject = "Select a subject by grade.";
    }
    if (invalidOfferingChange) {
      validationErrors.curriculum_subject = offeringMutationLocked
        ? "The draft has saved questions. Keep the saved curriculum to save your other edits."
        : "Select an available Subject by grade or keep the saved curriculum.";
    }
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      setFormError("Please correct the highlighted fields.");
      focusSummary();
      return;
    }

    if (mode === "edit" && (!assessmentId || initialAssessment?.status !== "DRAFT")) {
      setFormError("This draft assessment is unavailable or no longer editable.");
      focusSummary();
      return;
    }

    pendingRef.current = true;
    setIsPending(true);
    if (mode === "edit") onEditPendingChange?.(true);
    setFieldErrors({});
    setFormError(null);
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const generation = requestGenerationRef.current + 1;
    requestGenerationRef.current = generation;

    let creationConfirmed = false;
    function retainUnconfirmedEdit() {
      if (mode !== "edit" || !onEditSaveUnconfirmed) return;
      setUnresolvedSubmission({ submitted: values, editedFields: new Set(), unconfirmedReceipt: true });
      onEditSaveUnconfirmed();
    }
    try {
      const result =
        mode === "create"
          ? await createAssessment(
              createMetadataFromValues(values),
              controller.signal,
            )
          : await updateAssessment(
              assessmentId as number,
              updateMetadataFromValues(values, initialAssessment),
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
      if (result.ok && result.status === expectedStatus &&
        result.data.status === "DRAFT" &&
        (mode === "create"
          ? Number.isSafeInteger(result.data.id) && result.data.id > 0 &&
            (creationOwnerId === undefined || result.data.created_by === creationOwnerId)
          : result.data.id === assessmentId && result.data.created_by === initialAssessment?.created_by)
      ) {
        creationConfirmed = mode === "create";
        if (mode === "edit") {
          const responseValues = valuesFromAssessment(result.data);
          const outcome = onSaved(result.data);
          if (outcome?.kind === "reconciling") {
            setUnresolvedSubmission({ submitted: values, editedFields: new Set() });
            return;
          }
          const confirmed = outcome?.kind === "confirmed" ? valuesFromAssessment(outcome.draft) : responseValues;
          setValues(confirmed);
          setEditBaseline((current) => ({ ...current, confirmed }));
          setConflicts([]);
          setEditConfirmation(sameValues(confirmed, responseValues)
            ? "Assessment details saved." : "A newer saved version was loaded.");
        } else {
          setValues(valuesFromAssessment(result.data));
          onSaved(result.data);
        }
        return;
      }

      const status = result.ok ? 502 : result.status;
      setFieldErrors(result.ok ? {} : result.fieldErrors);
      if (mode === "create" && (status === 401 || status === 403)) setCreationDenied(true);
      if (mode === "edit" && (status === 401 || status === 403 || status === 404) && onEditAccessLost) {
        onEditAccessLost(status);
        return;
      }
      const unconfirmed = status === 0 || status === 408 || status >= 500;
      if (unconfirmed) retainUnconfirmedEdit();
      setFormError(
        unconfirmed
          ? mode === "create" ? UNCERTAIN_CREATION : UNCERTAIN_UPDATE
          : status !== 401 && status !== 403 && !result.ok && result.nonFieldError
            ? result.nonFieldError
            : mode === "edit" && status === 400 && (result.ok || Object.keys(result.fieldErrors).length === 0)
              ? "The server rejected these details. Check your entries and try again."
            : formErrorForStatus(status, mode),
      );
      focusSummary();
    } catch (reason: unknown) {
      if (mode === "create" && reason instanceof DOMException && reason.name === "AbortError") return;
      if (!controller.signal.aborted && mountedRef.current && requestGenerationRef.current === generation) {
        retainUnconfirmedEdit();
        setFormError(mode === "create" ? UNCERTAIN_CREATION : UNCERTAIN_UPDATE);
        focusSummary();
      }
    } finally {
      if (!creationConfirmed && requestGenerationRef.current === generation) {
        pendingRef.current = false;
        if (mountedRef.current) {
          setIsPending(false);
          if (mode === "edit") onEditPendingChange?.(false);
        }
      }
    }
  }

  const fieldError = (field: AssessmentMetadataField) => fieldErrors[field];
  const isOfferingLoading = offerings.state.status === "loading";
  const noOfferings = mode === "create" && offerings.state.status === "loaded" && offerings.state.data.length === 0;
  const offeringLoadError = offerings.state.status === "error";
  const descriptionClass = `${CREATE_CONTROL_CLASS} min-h-28 resize-y`;
  const fieldErrorClass = "mt-2 text-sm text-destructive [overflow-wrap:anywhere]";
  const optionClass = mode === "create"
    ? "flex min-w-0 cursor-pointer items-start gap-2 rounded-control border border-input px-3 py-2 text-sm [overflow-wrap:anywhere]"
    : "flex min-h-11 min-w-0 cursor-pointer items-start gap-2 rounded-control border border-input px-3 py-2 text-sm [overflow-wrap:anywhere]";
  const choiceClass = "mt-0.5 size-4 shrink-0 accent-primary focus-visible:ring-2 focus-visible:ring-ring";

  function updateReleaseMode(value: FormValues["result_release_mode"]) {
    updateField("result_release_mode", value);
  }

  function updateRandomization(value: boolean) {
    recordRecoveryEdit("randomize_delivery_order", value);
    setValues((current) => ({ ...current, randomize_delivery_order: value }));
    if (mode === "edit") setEditConfirmation(null);
    if (mode === "edit" && !unresolvedSubmission && value === savedValues.randomize_delivery_order) {
      setConflicts((current) => current.filter((field) => field !== "randomize_delivery_order"));
    }
    if (fieldErrors.randomize_delivery_order) {
      const next = { ...fieldErrors };
      delete next.randomize_delivery_order;
      setFieldErrors(next);
      setFormError(null);
    }
  }

  const details = (
    <>
      <div>
        <Label htmlFor="assessment-title">Title</Label>
        <Input
          id="assessment-title"
          name="title"
          value={values.title}
          maxLength={ASSESSMENT_METADATA_LIMITS.title}
          required
          disabled={isPending}
          aria-invalid={Boolean(fieldError("title"))}
          aria-describedby={fieldError("title") ? "title-error" : undefined}
          onChange={(event) => updateField("title", event.target.value)}
          className={mode === "create" ? "mt-2 max-sm:min-h-touch" : EDIT_INPUT_CLASS}
        />
        {fieldError("title") ? (
          <p id="title-error" className={fieldErrorClass}>
            {fieldError("title")}
          </p>
        ) : null}
      </div>

      {mode === "create" || mode === "edit" ? (
        <div>
          <Label htmlFor="assessment-curriculum-offering">Subject by grade</Label>
          <select
            id="assessment-curriculum-offering"
            aria-required={mode === "create" || Boolean(currentOffering)}
            value={values.curriculum_subject}
            disabled={isPending || isOfferingLoading || noOfferings || offeringLoadError || offeringMutationLocked}
            aria-invalid={Boolean(fieldError("curriculum_subject") || ((mode === "create" || values.curriculum_subject) && (fieldError("subject") || fieldError("grade_level"))))}
            aria-describedby={[
              (offeringLoadError || noOfferings || isOfferingLoading) && "curriculum-offering-state",
              offeringMutationLocked && "curriculum-offering-lock",
              fieldError("curriculum_subject") && "curriculum-offering-error",
              (mode === "create" || values.curriculum_subject) && fieldError("subject") && "curriculum-derived-subject-error",
              (mode === "create" || values.curriculum_subject) && fieldError("grade_level") && "curriculum-derived-grade-error",
            ].filter(Boolean).join(" ") || undefined}
            onChange={(event) => updateOffering(event.target.value)}
            className={CREATE_CONTROL_CLASS}
          >
            <option value="" disabled={Boolean(currentOffering)}>
              {isOfferingLoading
                ? "Loading subjects by grade…"
                : mode === "edit" && !currentOffering
                  ? "Keep legacy Subject and Grade Level"
                  : "Select a subject by grade"}
            </option>
            {offeringOptions.map((offering) => (
                  <option
                    key={offering.id}
                    value={offering.id}
                    disabled={mode === "edit" && !offering.is_active}
                  >
                    {offeringLabel(offering)}
                  </option>
                ))}
          </select>
          {isOfferingLoading ? (
            <p id="curriculum-offering-state" role="status" className="mt-2 text-sm text-muted-foreground">Loading subjects by grade…</p>
          ) : null}
          {noOfferings ? (
            <p id="curriculum-offering-state" className="mt-2 text-sm text-muted-foreground">An administrator must configure an active Subject by grade before a new Assessment can be created.</p>
          ) : null}
          {offeringLoadError ? (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-destructive [overflow-wrap:anywhere]">
              <span id="curriculum-offering-state" role="alert">{offerings.state.status === "error" ? offerings.state.message : "We could not load subjects by grade."}</span>
              <Button type="button" variant="outline" size="sm" className="max-sm:min-h-touch" onClick={offerings.reload}>Retry</Button>
            </div>
          ) : null}
          {offeringMutationLocked ? (
            <p id="curriculum-offering-lock" className="mt-2 text-sm text-muted-foreground">
              Curriculum context cannot be linked or changed after questions have been added.
            </p>
          ) : null}
          {invalidOfferingChange ? (
            <Button type="button" variant="outline" className="mt-2 max-sm:min-h-touch pointer-coarse:min-h-touch"
              disabled={isPending || unresolvedSubmission !== null} onClick={keepSavedCurriculum}>
              Keep saved curriculum
            </Button>
          ) : null}
          {fieldError("curriculum_subject") ? (
            <p id="curriculum-offering-error" className={fieldErrorClass}>{fieldError("curriculum_subject")}</p>
          ) : null}
          <p className="mt-2 text-xs text-muted-foreground">Subject and grade level come from the selected subject by grade.</p>
          {mode === "create" ? (
            <div aria-live="polite" className="mt-2 text-sm text-foreground [overflow-wrap:anywhere]">
              {values.curriculum_subject ? `${values.subject} — ${values.grade_level}` : null}
            </div>
          ) : currentOffering && !currentOffering.is_active ? (
            <p className="mt-2 text-sm text-muted-foreground">The inactive offering remains linked to the draft until you choose an eligible replacement.</p>
          ) : !currentOffering ? (
            <p className="mt-2 text-sm text-muted-foreground">This legacy assessment is not linked to a configured Subject by grade.</p>
          ) : null}
          {(mode === "create" || values.curriculum_subject) && fieldError("subject") ? <p id="curriculum-derived-subject-error" className={fieldErrorClass}>{fieldError("subject")}</p> : null}
          {(mode === "create" || values.curriculum_subject) && fieldError("grade_level") ? <p id="curriculum-derived-grade-error" className={fieldErrorClass}>{fieldError("grade_level")}</p> : null}
        </div>
      ) : null}
    </>
  );

  const textFields = (
    <>
      <div>
        <Label htmlFor="assessment-description">Description</Label>
        <textarea
          id="assessment-description"
          name="description"
          aria-invalid={Boolean(fieldError("description"))}
          aria-describedby={fieldError("description") ? "description-error" : undefined}
          value={values.description}
          disabled={isPending}
          onChange={(event) =>
            updateField("description", event.target.value)
          }
          className={descriptionClass}
        />
        {fieldError("description") ? (
          <p id="description-error" className={fieldErrorClass}>{fieldError("description")}</p>
        ) : null}
      </div>

      <div>
        <Label htmlFor="assessment-instructions">Instructions</Label>
        <textarea
          id="assessment-instructions"
          name="instructions"
          aria-invalid={Boolean(fieldError("instructions"))}
          aria-describedby={fieldError("instructions") ? "instructions-error" : undefined}
          value={values.instructions}
          disabled={isPending}
          onChange={(event) =>
            updateField("instructions", event.target.value)
          }
          className={descriptionClass}
        />
        {fieldError("instructions") ? (
          <p id="instructions-error" className={fieldErrorClass}>{fieldError("instructions")}</p>
        ) : null}
      </div>
    </>
  );

  const durationField = (
    <div>
      <Label htmlFor="assessment-duration">Duration in minutes</Label>
      <Input
        id="assessment-duration"
        name="duration_minutes"
        type="number"
        inputMode="numeric"
        min={1}
        max={ASSESSMENT_METADATA_LIMITS.duration_minutes}
        step={1}
        value={values.duration_minutes}
        disabled={isPending}
        aria-invalid={Boolean(fieldError("duration_minutes"))}
        aria-describedby={`duration-help${
          fieldError("duration_minutes") ? " duration-error" : ""
        }`}
        onChange={(event) =>
          updateField("duration_minutes", event.target.value)
        }
        className={mode === "create" ? "mt-2 max-w-40 max-sm:min-h-touch" : `${EDIT_INPUT_CLASS} max-w-40`}
      />
      <p id="duration-help" className="mt-2 text-xs text-muted-foreground">
        Leave blank for an untimed assessment, or enter 1 to 600 minutes.
      </p>
      {fieldError("duration_minutes") ? (
        <p id="duration-error" className={fieldErrorClass}>
          {fieldError("duration_minutes")}
        </p>
      ) : null}
    </div>
  );

  const answerReview = (
    <div>
      <Label htmlFor="answer-review-policy">Correct-answer review</Label>
      <select id="answer-review-policy" disabled={isPending} value={values.answer_review_policy}
        aria-invalid={Boolean(fieldError("answer_review_policy"))}
        aria-describedby={`answer-review-policy-help${fieldError("answer_review_policy") ? " answer-review-policy-error" : ""}`}
        onChange={(event) => updateField("answer_review_policy", event.target.value)}
        className={CREATE_CONTROL_CLASS}>
        <option value="IMMEDIATE">Immediate after submission</option>
        <option value="AFTER_CLOSE">After assessment closes</option>
        <option value="HIDDEN">Hidden</option>
      </select>
      {fieldError("answer_review_policy") ? <p id="answer-review-policy-error" className={fieldErrorClass}>{fieldError("answer_review_policy")}</p> : null}
      <p id="answer-review-policy-help" className="mt-2 text-sm text-muted-foreground">Review also requires a released, finalized result and no remaining usable retake.</p>
    </div>
  );

  const resultRelease = (
    <fieldset className="min-w-0" disabled={isPending}
      aria-invalid={Boolean(fieldError("result_release_mode"))}
      aria-describedby={fieldError("result_release_mode") ? "result-release-error" : undefined}>
      <legend className="text-sm font-medium text-foreground">
        Result release
      </legend>
      <div className="mt-3 grid gap-3">
        <label className={optionClass}>
          <input
            type="radio"
            name="result_release_mode"
            value="IMMEDIATE"
            checked={values.result_release_mode === "IMMEDIATE"}
            onChange={() => updateReleaseMode("IMMEDIATE")}
            className={choiceClass}
          />
          <span>
            <span className="block font-medium">Show results immediately</span>
            <span className="mt-1 block text-muted-foreground">
              Students can view their result after submitting.
            </span>
          </span>
        </label>
        <label className={optionClass}>
          <input
            type="radio"
            name="result_release_mode"
            value="MANUAL"
            checked={values.result_release_mode === "MANUAL"}
            onChange={() => updateReleaseMode("MANUAL")}
            className={choiceClass}
          />
          <span>
            <span className="block font-medium">Release results after closing</span>
            <span className="mt-1 block text-muted-foreground">
              Students and parents will not see results until you close the assessment and release them.
            </span>
          </span>
        </label>
      </div>
      {fieldError("result_release_mode") ? (
        <p id="result-release-error" className={fieldErrorClass}>{fieldError("result_release_mode")}</p>
      ) : null}
    </fieldset>
  );

  const randomization = (
    <fieldset className="min-w-0" disabled={isPending}>
      <legend className="text-sm font-medium text-foreground">
        Student delivery
      </legend>
      <label className={`mt-3 ${optionClass}`}>
        <input
          type="checkbox"
          name="randomize_delivery_order"
          checked={values.randomize_delivery_order}
          aria-labelledby="randomize-delivery-label"
          aria-describedby={`randomize-delivery-help${fieldError("randomize_delivery_order") ? " randomize-delivery-error" : ""}`}
          aria-invalid={Boolean(fieldError("randomize_delivery_order"))}
          onChange={(event) => updateRandomization(event.target.checked)}
          className={choiceClass}
        />
        <span>
          <span
            id="randomize-delivery-label"
            className="block font-medium"
          >
            Randomize question and choice order
          </span>
          <span
            id="randomize-delivery-help"
            className="mt-1 block text-muted-foreground"
          >
            Students keep the same order for an attempt. Retakes may use
            a different order.
          </span>
        </span>
      </label>
      {fieldError("randomize_delivery_order") ? (
        <p id="randomize-delivery-error" className={fieldErrorClass}>{fieldError("randomize_delivery_order")}</p>
      ) : null}
    </fieldset>
  );

  const legacyGrade = (
    <div hidden={mode === "create" || Boolean(values.curriculum_subject)}>
      <Label htmlFor="assessment-grade-level">Grade level</Label>
      <Input
        id="assessment-grade-level"
        name="grade_level"
        value={values.grade_level}
        maxLength={ASSESSMENT_METADATA_LIMITS.grade_level}
        disabled={isPending || mode === "create" || Boolean(values.curriculum_subject)}
        aria-invalid={Boolean(fieldError("grade_level"))}
        aria-describedby={
          fieldError("grade_level") ? "grade-level-error" : undefined
        }
        onChange={(event) =>
          updateField("grade_level", event.target.value)
        }
        className={EDIT_INPUT_CLASS}
      />
      {fieldError("grade_level") ? (
        <p id="grade-level-error" className={fieldErrorClass}>
          {fieldError("grade_level")}
        </p>
      ) : null}
    </div>
  );

  const showDraftSettings = mode === "create" || initialAssessment?.status === "DRAFT";

  return (
    <form noValidate onSubmit={(event) => void handleSubmit(event)}>
      {mode === "edit" && currentConflicts.length ? (
        <div role="status" className="op-surface mb-4 px-4 py-3 text-sm [overflow-wrap:anywhere]">
          <p>The saved draft changed while you were editing. Review these fields before saving your entries.</p>
          <p>{currentConflicts.map((field) => editFieldLabels[field]).join(", ")}</p>
          <Button type="button" variant="outline" className="mt-2 max-sm:min-h-touch pointer-coarse:min-h-touch"
            disabled={isPending || unresolvedSubmission !== null} onClick={() => {
              const fields = currentConflicts.includes("curriculum_subject")
                ? [...currentConflicts, ...curriculumFields] : currentConflicts;
              setValues((current) => ({ ...current, ...Object.fromEntries(fields.map((field) => [field, savedValues[field]])) }));
              setConflicts((current) => current.filter((field) => !fields.includes(field)));
              setFieldErrors({});
              setFormError(null);
            }}>Use saved values for these fields</Button>
        </div>
      ) : null}
      {formError ? (
        <div
          ref={summaryRef}
          role="alert"
          tabIndex={-1}
          className="op-surface mb-4 border-destructive/30 px-4 py-3 text-sm leading-6 outline-none focus-visible:ring-2 focus-visible:ring-ring [overflow-wrap:anywhere]"
        >
          <p>{formError}</p>
        </div>
      ) : null}
      {creationDenied ? null : (
        <>
          {mode === "create" ? (
            <div className="space-y-4">
              <section aria-labelledby="create-assessment-details" className="op-surface">
                <h2 id="create-assessment-details" className="border-b border-border px-4 py-3 text-base font-semibold">
                  Assessment details
                </h2>
                <div className="grid min-w-0 gap-x-6 gap-y-4 px-4 py-4 md:grid-cols-2">
                  <p className="text-sm text-muted-foreground md:col-span-2">Title and Subject by grade are required.</p>
                  {details}
                  {legacyGrade}
                  {textFields}
                </div>
              </section>
              <section aria-labelledby="create-assessment-settings" className="op-surface">
                <h2 id="create-assessment-settings" className="border-b border-border px-4 py-3 text-base font-semibold">
                  Assessment settings
                </h2>
                <div className="grid min-w-0 gap-x-6 gap-y-4 px-4 py-4 md:grid-cols-2">
                  <div className="grid min-w-0 content-start gap-4">
                    {durationField}
                    {answerReview}
                  </div>
                  <div className="grid min-w-0 content-start gap-4">
                    {resultRelease}
                    {randomization}
                    <p className="text-sm text-muted-foreground">
                      Page-leave tracking is off by default. You can change it after creating the draft.
                    </p>
                  </div>
                </div>
              </section>
            </div>
          ) : (
            <div className="space-y-4">
              <section aria-labelledby="edit-assessment-details" className="op-surface">
                <h2 id="edit-assessment-details" className="border-b border-border px-4 py-3 text-base font-semibold">
                  Assessment details
                </h2>
                <div className="grid min-w-0 gap-x-6 gap-y-4 px-4 py-4 md:grid-cols-[repeat(2,minmax(0,1fr))]">
                  {details}
                  {!values.curriculum_subject ? (
                    <div>
                      <Label htmlFor="assessment-subject">Subject</Label>
                      <Input
                        id="assessment-subject"
                        name="subject"
                        value={values.subject}
                        maxLength={ASSESSMENT_METADATA_LIMITS.subject}
                        required
                        disabled={isPending}
                        aria-invalid={Boolean(fieldError("subject"))}
                        aria-describedby={fieldError("subject") ? "subject-error" : undefined}
                        onChange={(event) => updateField("subject", event.target.value)}
                        className={EDIT_INPUT_CLASS}
                      />
                      {fieldError("subject") ? (
                        <p id="subject-error" className={fieldErrorClass}>{fieldError("subject")}</p>
                      ) : null}
                    </div>
                  ) : null}
                  {legacyGrade}
                  {textFields}
                </div>
              </section>
              <section aria-labelledby="edit-assessment-settings" className="op-surface">
                <h2 id="edit-assessment-settings" className="border-b border-border px-4 py-3 text-base font-semibold">
                  Assessment settings
                </h2>
                <div className="grid min-w-0 gap-x-6 gap-y-4 px-4 py-4 md:grid-cols-[repeat(2,minmax(0,1fr))]">
                  <div className="grid min-w-0 content-start gap-4">
                    {durationField}
                    {showDraftSettings ? answerReview : null}
                    <TeacherIntegritySetting assessmentId={assessmentId} ownerId={initialAssessment?.created_by}
                      status={initialAssessment?.status} disabled={isPending} onSavedTrackingChange={onSavedTrackingChange} />
                  </div>
                  {showDraftSettings ? (
                    <div className="grid min-w-0 content-start gap-4">
                      {resultRelease}
                      {randomization}
                    </div>
                  ) : null}
                </div>
              </section>
            </div>
          )}
          <div className="op-actions mt-4 justify-end border-t border-border pt-4">
            {mode === "create" && isPending ? <span role="status" className="sr-only">Creating assessment draft.</span> : null}
            {mode === "edit" ? (
              <span role="status" className="min-w-0 flex-1 text-sm text-muted-foreground">
                {isPending ? "Saving assessment details…" : unresolvedSubmission
                  ? unresolvedSubmission.unconfirmedReceipt
                    ? "The saved details still need to be verified."
                    : "Save received. The saved details still need to be verified."
                  : formError
                  ? isDirty ? "Unsaved changes" : null
                  : editConfirmation ?? (isDirty ? "Unsaved changes" : "Saved details")}
              </span>
            ) : null}
            <Button
              type="submit"
              disabled={
                isPending || editSaveBlocked ||
                (mode === "edit" && !showDraftSettings) ||
                (mode === "create" &&
                  (isOfferingLoading || noOfferings || offeringLoadError))
              }
              className={mode === "create" ? "max-sm:min-h-touch" : "max-sm:min-h-touch pointer-coarse:min-h-touch"}
            >
              {isPending ? (
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <Save aria-hidden="true" className="size-4" />
              )}
              {isPending
                ? mode === "create"
                  ? "Creating draft…"
                  : "Saving details…"
                : mode === "create"
                  ? "Create draft"
                  : "Save details"}
            </Button>
          </div>
        </>
      )}
    </form>
  );
}
