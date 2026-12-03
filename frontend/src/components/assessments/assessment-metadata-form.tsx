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

type OfferingOption = CurriculumSubjectRecord | AssessmentCurriculumSubject;

interface AssessmentMetadataFormProps {
  mode: "create" | "edit";
  assessmentId?: number;
  creationOwnerId?: number;
  initialAssessment?: AssessmentDetail;
  onSaved: (assessment: AssessmentDetail) => void;
}

const UNCERTAIN_CREATION =
  "We could not confirm whether the draft was created. Check Assessments before trying again.";

const EDIT_INPUT_CLASS =
  "mt-2 h-11 rounded-xl border-slate-200 px-3 focus-visible:border-sky-500 focus-visible:ring-sky-500/20 dark:border-input";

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
  values: FormValues,
  initialAssessment?: AssessmentDetail,
): AssessmentUpdateMetadataInput {
  const duration = values.duration_minutes.trim();
  const base = {
    ...(values.answer_review_policy !== (initialAssessment?.answer_review_policy ?? "AFTER_CLOSE")
      ? { answer_review_policy: values.answer_review_policy } : {}),
    title: values.title.trim(),
    description: values.description.trim(),
    instructions: values.instructions.trim(),
    duration_minutes: duration ? Number(duration) : null,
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
    subject: values.subject.trim(),
    grade_level: values.grade_level.trim(),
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
}: AssessmentMetadataFormProps) {
  const [values, setValues] = useState<FormValues>(() =>
    valuesFromAssessment(initialAssessment),
  );
  const legacyValuesRef = useRef({
    subject: initialAssessment?.subject ?? "",
    grade_level: initialAssessment?.grade_level ?? "",
  });
  const offerings = useCurriculumList(
    `${mode}-curriculum-offerings`,
    (signal) => loadCurriculumSubjectOfferingList(signal),
    (status) => mode === "create" && status === 403
      ? "You do not have permission to load subjects by grade."
      : describeCurriculumListError(status),
  );
  const [fieldErrors, setFieldErrors] = useState<AssessmentFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [creationDenied, setCreationDenied] = useState(false);
  const mountedRef = useRef(true);
  const pendingRef = useRef(false);
  const controllerRef = useRef<AbortController | null>(null);
  const requestGenerationRef = useRef(0);
  const summaryRef = useRef<HTMLDivElement>(null);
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

  useLayoutEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
    };
  }, []);

  function focusSummary() {
    window.requestAnimationFrame(() => summaryRef.current?.focus());
  }

  function updateField(field: AssessmentMetadataField, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    if (
      !values.curriculum_subject &&
      (field === "subject" || field === "grade_level")
    ) {
      legacyValuesRef.current[field] = value;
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
    const selected = offeringOptions.find((offering) => String(offering.id) === value);
    setValues((current) => ({
      ...current,
      curriculum_subject: value,
      subject: value
        ? selected?.subject.name ?? ""
        : legacyValuesRef.current.subject,
      grade_level: value
        ? selected?.grade_level.name ?? ""
        : legacyValuesRef.current.grade_level,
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

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingRef.current || creationDenied || (mode === "create" && offerings.state.status !== "loaded")) return;

    const validationErrors = validateMetadata(values, mode);
    if (mode === "create" && !offeringOptions.some((offering) => String(offering.id) === values.curriculum_subject)) {
      delete validationErrors.subject;
      validationErrors.curriculum_subject = "Select a subject by grade.";
    }
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      setFormError("Please correct the highlighted fields.");
      focusSummary();
      return;
    }

    if (mode === "edit" && !assessmentId) {
      setFormError("This draft assessment is unavailable or no longer editable.");
      focusSummary();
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

    let creationConfirmed = false;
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
      if (result.ok && result.status === expectedStatus && (mode === "edit" || (
        result.data.status === "DRAFT" &&
        Number.isSafeInteger(result.data.id) && result.data.id > 0 &&
        (creationOwnerId === undefined || result.data.created_by === creationOwnerId)
      ))) {
        creationConfirmed = mode === "create";
        setValues(valuesFromAssessment(result.data));
        onSaved(result.data);
        return;
      }

      const status = result.ok ? 502 : result.status;
      setFieldErrors(result.ok ? {} : result.fieldErrors);
      if (mode === "create" && (status === 401 || status === 403)) setCreationDenied(true);
      setFormError(
        mode === "create" && (status >= 500 || status === 408)
          ? UNCERTAIN_CREATION
          : mode === "create" && status !== 401 && status !== 403 && !result.ok && result.nonFieldError
            ? result.nonFieldError
            : formErrorForStatus(status, mode),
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
        setFormError(mode === "create" ? UNCERTAIN_CREATION : formErrorForStatus(0, mode));
        focusSummary();
      }
    } finally {
      if (!creationConfirmed && requestGenerationRef.current === generation) {
        pendingRef.current = false;
        if (mountedRef.current) setIsPending(false);
      }
    }
  }

  const fieldError = (field: AssessmentMetadataField) => fieldErrors[field];
  const isOfferingLoading = offerings.state.status === "loading";
  const noOfferings = mode === "create" && offerings.state.status === "loaded" && offerings.state.data.length === 0;
  const offeringLoadError = offerings.state.status === "error";
  const descriptionClass = mode === "create"
    ? `${CREATE_CONTROL_CLASS} min-h-28 resize-y`
    : "min-h-28 w-full resize-y rounded-xl border border-input bg-transparent px-3 py-2.5 text-sm leading-6 text-foreground outline-none transition placeholder:text-muted-foreground focus-visible:border-sky-500 focus-visible:ring-3 focus-visible:ring-sky-500/20 disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-70 aria-invalid:border-red-400 aria-invalid:ring-red-200 dark:bg-input/30";

  const fieldErrorClass = mode === "create" ? "mt-2 text-sm text-destructive [overflow-wrap:anywhere]" : "mt-2 text-sm text-red-700";
  const optionClass = mode === "create"
    ? "flex min-w-0 cursor-pointer items-start gap-2 rounded-control border border-input px-3 py-2 text-sm [overflow-wrap:anywhere]"
    : "flex cursor-pointer items-start gap-3 rounded-xl border border-input p-3 text-sm";
  const choiceClass = mode === "create"
    ? "mt-0.5 size-4 shrink-0 accent-primary focus-visible:ring-2 focus-visible:ring-ring"
    : "mt-0.5 size-4 accent-sky-700";

  function updateReleaseMode(value: FormValues["result_release_mode"]) {
    if (mode === "create") updateField("result_release_mode", value);
    else setValues((current) => ({ ...current, result_release_mode: value }));
  }

  function updateRandomization(value: boolean) {
    setValues((current) => ({ ...current, randomize_delivery_order: value }));
    if (mode === "create" && fieldErrors.randomize_delivery_order) {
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
            aria-invalid={Boolean(fieldError("curriculum_subject") || (mode === "create" && (fieldError("subject") || fieldError("grade_level"))))}
            aria-describedby={mode === "create"
              ? [
                  (offeringLoadError || noOfferings || isOfferingLoading) && "curriculum-offering-state",
                  fieldError("curriculum_subject") && "curriculum-offering-error",
                  fieldError("subject") && "curriculum-derived-subject-error",
                  fieldError("grade_level") && "curriculum-derived-grade-error",
                ].filter(Boolean).join(" ") || undefined
              : fieldError("curriculum_subject") ? "curriculum-offering-error" : undefined}
            onChange={(event) => updateOffering(event.target.value)}
            className={mode === "create" ? CREATE_CONTROL_CLASS : "mt-2 h-11 w-full rounded-xl border border-input bg-transparent px-3 text-sm text-foreground outline-none focus-visible:border-sky-500 focus-visible:ring-3 focus-visible:ring-sky-500/20 disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-70 aria-invalid:border-red-400 dark:bg-input/30"}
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
          {mode === "create" && isOfferingLoading ? (
            <p id="curriculum-offering-state" role="status" className="mt-2 text-sm text-muted-foreground">Loading subjects by grade…</p>
          ) : null}
          {noOfferings ? (
            <p id="curriculum-offering-state" className="mt-2 text-sm text-muted-foreground">An administrator must configure an active Subject by grade before a new Assessment can be created.</p>
          ) : null}
          {offeringLoadError ? (
            <div className={mode === "create" ? "mt-2 flex flex-wrap items-center gap-2 text-sm text-destructive" : "mt-2 flex items-center gap-3 text-sm text-red-700"}>
              <span id="curriculum-offering-state" role={mode === "create" ? "alert" : undefined}>{offerings.state.status === "error" ? offerings.state.message : "We could not load subjects by grade."}</span>
              <Button type="button" variant="outline" size="sm" className={mode === "create" ? "max-sm:min-h-touch" : undefined} onClick={offerings.reload}>Retry</Button>
            </div>
          ) : null}
          {offeringMutationLocked ? (
            <p className="mt-2 text-sm text-amber-900 dark:text-amber-200">
              Curriculum context cannot be linked or changed after questions have been added.
            </p>
          ) : null}
          {fieldError("curriculum_subject") ? (
            <p id="curriculum-offering-error" className={fieldErrorClass}>{fieldError("curriculum_subject")}</p>
          ) : null}
          <p className="mt-2 text-xs text-muted-foreground">Subject and grade level come from the selected subject by grade.</p>
          <div aria-live="polite" className="mt-2 text-sm text-foreground [overflow-wrap:anywhere]">
            {values.curriculum_subject ? `${values.subject} — ${values.grade_level}` : mode === "edit" ? "Select a subject by grade to see its subject and grade level." : null}
          </div>
          {fieldError("subject") ? <p id="curriculum-derived-subject-error" className={fieldErrorClass}>{fieldError("subject")}</p> : null}
          {fieldError("grade_level") ? <p id="curriculum-derived-grade-error" className={fieldErrorClass}>{fieldError("grade_level")}</p> : null}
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
          aria-invalid={mode === "create" ? Boolean(fieldError("description")) : undefined}
          aria-describedby={mode === "create" && fieldError("description") ? "description-error" : undefined}
          value={values.description}
          disabled={isPending}
          onChange={(event) =>
            updateField("description", event.target.value)
          }
          className={descriptionClass}
        />
        {mode === "create" && fieldError("description") ? (
          <p id="description-error" className={fieldErrorClass}>{fieldError("description")}</p>
        ) : null}
      </div>

      <div>
        <Label htmlFor="assessment-instructions">Instructions</Label>
        <textarea
          id="assessment-instructions"
          name="instructions"
          aria-invalid={mode === "create" ? Boolean(fieldError("instructions")) : undefined}
          aria-describedby={mode === "create" && fieldError("instructions") ? "instructions-error" : undefined}
          value={values.instructions}
          disabled={isPending}
          onChange={(event) =>
            updateField("instructions", event.target.value)
          }
          className={descriptionClass}
        />
        {mode === "create" && fieldError("instructions") ? (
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
        className={mode === "create" ? "mt-2 max-w-40 max-sm:min-h-touch" : EDIT_INPUT_CLASS}
      />
      <p id="duration-help" className="mt-2 text-xs text-muted-foreground">
        {mode === "create" ? "Leave blank for an untimed assessment, or enter 1 to 600 minutes." : "Optional. Enter a whole number from 1 through 600."}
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
        aria-describedby={mode === "create" ? `answer-review-policy-help${fieldError("answer_review_policy") ? " answer-review-policy-error" : ""}` : fieldError("answer_review_policy") ? "answer-review-policy-error" : undefined}
        onChange={(event) => setValues((current) => ({ ...current, answer_review_policy: event.target.value as FormValues["answer_review_policy"] }))}
        className={mode === "create" ? CREATE_CONTROL_CLASS : "mt-2 min-h-11 w-full rounded-xl border border-input bg-background px-3 focus-visible:outline-2 focus-visible:outline-sky-500"}>
        <option value="IMMEDIATE">Immediate after submission</option>
        <option value="AFTER_CLOSE">After assessment closes</option>
        <option value="HIDDEN">Hidden</option>
      </select>
      {fieldError("answer_review_policy") ? <p id="answer-review-policy-error" className={fieldErrorClass}>{fieldError("answer_review_policy")}</p> : null}
      <p id={mode === "create" ? "answer-review-policy-help" : undefined} className="mt-2 text-sm text-muted-foreground">Review also requires a released, finalized result and no remaining usable retake.</p>
    </div>
  );

  const resultRelease = (
    <fieldset className="min-w-0" disabled={isPending} aria-describedby={mode === "create" && fieldError("result_release_mode") ? "result-release-error" : undefined}>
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
            aria-invalid={mode === "create" ? Boolean(fieldError("result_release_mode")) : undefined}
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
            aria-invalid={mode === "create" ? Boolean(fieldError("result_release_mode")) : undefined}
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
      {mode === "create" && fieldError("result_release_mode") ? (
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
          aria-describedby={`randomize-delivery-help${mode === "create" && fieldError("randomize_delivery_order") ? " randomize-delivery-error" : ""}`}
          aria-invalid={mode === "create" ? Boolean(fieldError("randomize_delivery_order")) : undefined}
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
      {mode === "create" && fieldError("randomize_delivery_order") ? (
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
        className="mt-2 h-11 rounded-xl border-slate-200 px-3 focus-visible:border-sky-500 focus-visible:ring-sky-500/20 dark:border-input"
      />
      {fieldError("grade_level") ? (
        <p id="grade-level-error" className="mt-2 text-sm text-red-700">
          {fieldError("grade_level")}
        </p>
      ) : null}
    </div>
  );

  const showDraftSettings = mode === "create" || initialAssessment?.status === "DRAFT";

  return (
    <form noValidate onSubmit={(event) => void handleSubmit(event)}>
      {formError ? (
        <div
          ref={summaryRef}
          role="alert"
          aria-live={mode === "edit" ? "assertive" : undefined}
          tabIndex={-1}
          className={mode === "create"
            ? "op-surface mb-4 border-destructive/30 px-4 py-3 text-sm leading-6 outline-none focus-visible:ring-2 focus-visible:ring-ring [overflow-wrap:anywhere]"
            : "mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-900 outline-none focus-visible:ring-3 focus-visible:ring-red-300 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200"}
        >
          {mode === "edit" ? <p className="font-semibold">We could not submit the form.</p> : null}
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
            <div className="grid gap-6">
              {details}
              {mode === "edit" && !values.curriculum_subject ? (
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
                    className="mt-2 h-11 rounded-xl border-slate-200 px-3 focus-visible:border-sky-500 focus-visible:ring-sky-500/20 dark:border-input"
                  />
                  {fieldError("subject") ? (
                    <p id="subject-error" className="mt-2 text-sm text-red-700">
                      {fieldError("subject")}
                    </p>
                  ) : null}
                </div>
              ) : null}
              {showDraftSettings ? answerReview : null}
              {showDraftSettings ? resultRelease : null}
              {showDraftSettings ? randomization : null}
              <TeacherIntegritySetting assessmentId={assessmentId} ownerId={initialAssessment?.created_by}
                status={initialAssessment?.status} disabled={isPending} />
              <div className="grid gap-6 sm:grid-cols-2">
                  {legacyGrade}
                {durationField}
              </div>
              {textFields}
            </div>
          )}
          <div className={mode === "create"
            ? "op-actions mt-4 justify-end border-t border-border pt-4"
            : "mt-8 flex flex-col-reverse gap-3 border-t border-border pt-6 sm:flex-row sm:items-center sm:justify-end"}>
            {mode === "create" && isPending ? <span role="status" className="sr-only">Creating assessment draft.</span> : null}
            <Button
              type="submit"
              size={mode === "create" ? "default" : "lg"}
              disabled={
                isPending ||
                (mode === "create" &&
                  (isOfferingLoading || noOfferings || offeringLoadError))
              }
              className={mode === "create" ? "max-sm:min-h-touch" : "h-11 rounded-xl bg-sky-900 px-5 text-white hover:bg-sky-800 focus-visible:ring-sky-500/30 dark:bg-sky-500 dark:text-sky-950 dark:hover:bg-sky-400"}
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
