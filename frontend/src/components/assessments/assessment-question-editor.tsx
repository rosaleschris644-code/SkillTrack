"use client";

import {
  Check,
  CircleAlert,
  CircleCheck,
  LoaderCircle,
  Pencil,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";

import { Badge, badgeVariants } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { questionTypeLabel } from "@/components/assessments/assessment-question-navigator";
import type { SkillRecord } from "@/lib/academics/types";
import {
  QUESTION_LIMITS,
  type AssessmentValidationError,
  type ChoiceInputField,
  type ChoiceRecord,
  type QuestionInputField,
  type QuestionRecord,
  type RubricCriterionInput,
  type QuestionSkillRecord,
  type QuestionType,
} from "@/lib/assessments/types";

export type SkillLoadState = "loading" | "loaded" | "error";

export type ActiveContentEditor =
  | { kind: "new-question" }
  | { kind: "question"; questionId: number }
  | { kind: "new-choice"; questionId: number }
  | { kind: "choice"; questionId: number; choiceId: number }
  | { kind: "remove-question"; questionId: number }
  | { kind: "remove-choice"; questionId: number; choiceId: number }
  | null;

export interface EditorSubmitResult<TField extends string> {
  ok: boolean;
  fieldErrors: Partial<Record<TField, string>>;
  message: string | null;
}

interface QuestionValues {
  questionType: QuestionType;
  prompt: string;
  explanation: string;
  points: string;
  skillIds: number[];
  acceptedAnswersText: string;
  rubricCriteria: Array<{
    id?: number;
    title: string;
    description: string;
    maxPoints: string;
  }>;
}

// Overrides are local to the mounted question or choice. A submission records
// later edits separately so a value changed back during a save still survives.
function useAuthoringDraft<T extends object>(saved: T) {
  const [overrides, setOverrides] = useState<Partial<T>>({});
  const laterEdits = useRef<Set<keyof T> | null>(null);
  const values = { ...saved, ...overrides };

  function edit<K extends keyof T>(field: K, value: T[K]) {
    laterEdits.current?.add(field);
    setOverrides((current) => ({ ...current, [field]: value }));
  }

  function begin() {
    if (laterEdits.current) return false;
    laterEdits.current = new Set();
    return true;
  }

  function settle(confirmed: boolean) {
    const newer = laterEdits.current;
    laterEdits.current = null;
    if (confirmed && newer) {
      setOverrides((current) => {
        const retained: Partial<T> = {};
        for (const field of newer) retained[field] = current[field];
        return retained;
      });
    }
    return confirmed && newer?.size === 0;
  }

  return { values, edit, begin, settle, hasEntries: Object.keys(overrides).length > 0 };
}

interface QuestionFormProps {
  idPrefix: string;
  initialValues: QuestionValues;
  availableSkills: SkillRecord[];
  existingSkills: QuestionSkillRecord[];
  skillLoadState: SkillLoadState;
  emptySkillsMessage: string;
  isPending: boolean;
  isSaveBlocked?: boolean;
  isCancelBlocked?: boolean;
  submitLabel: string;
  pendingLabel: string;
  allowQuestionTypeSelection?: boolean;
  onCancel: () => void;
  onFinished?: () => void;
  onSubmit: (values: {
    questionType: QuestionType;
    prompt: string;
    explanation?: string;
    points: number;
    skillIds: number[];
    acceptedAnswerGroups?: { alternatives: string[] }[];
    rubricCriteria?: RubricCriterionInput[];
  }) => Promise<EditorSubmitResult<QuestionInputField>>;
}

function QuestionForm({
  idPrefix,
  initialValues,
  availableSkills,
  existingSkills,
  skillLoadState,
  emptySkillsMessage,
  isPending,
  isSaveBlocked,
  isCancelBlocked,
  submitLabel,
  pendingLabel,
  allowQuestionTypeSelection = false,
  onCancel,
  onFinished,
  onSubmit,
}: QuestionFormProps) {
  const draft = useAuthoringDraft(initialValues);
  const { values } = draft;
  const inputsLocked = isPending && allowQuestionTypeSelection;
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<QuestionInputField, string>>
  >({});
  const [formError, setFormError] = useState<string | null>(null);
  const summaryRef = useRef<HTMLDivElement>(null);

  function focusSummary() {
    window.requestAnimationFrame(() => summaryRef.current?.focus());
  }

  function clearFieldError(field: QuestionInputField) {
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
    setFormError(null);
  }

  function updateValue(
    field: "prompt" | "points" | "explanation" | "acceptedAnswersText",
    value: string,
  ) {
    draft.edit(field, value);
    clearFieldError(
      field === "acceptedAnswersText" ? "acceptedAnswerGroups" : field,
    );
  }

  function updateQuestionType(questionType: QuestionType) {
    draft.edit("questionType", questionType);
    clearFieldError("questionType");
  }

  function addRubricCriterion() {
    draft.edit("rubricCriteria", [...values.rubricCriteria, { title: "", description: "", maxPoints: "1" }]);
    clearFieldError("rubricCriteria");
  }

  function updateRubricCriterion(
    index: number,
    field: "title" | "description" | "maxPoints",
    value: string,
  ) {
    draft.edit("rubricCriteria", values.rubricCriteria.map((criterion, criterionIndex) =>
        criterionIndex === index ? { ...criterion, [field]: value } : criterion,
      ));
    clearFieldError("rubricCriteria");
  }

  function removeRubricCriterion(index: number) {
    draft.edit("rubricCriteria", values.rubricCriteria.filter(
        (_, criterionIndex) => criterionIndex !== index,
      ));
    clearFieldError("rubricCriteria");
  }

  function toggleSkill(skillId: number) {
    draft.edit("skillIds", values.skillIds.includes(skillId)
      ? values.skillIds.filter((item) => item !== skillId)
      : [...values.skillIds, skillId]);
    clearFieldError("skillIds");
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isPending || isSaveBlocked) return;

    const errors: Partial<Record<QuestionInputField, string>> = {};
    const prompt = values.prompt.trim();
    const pointsText = values.points.trim();
    const points = Number(pointsText);
    let acceptedAnswerGroups: { alternatives: string[] }[] | undefined;
    let rubricCriteria: RubricCriterionInput[] | undefined;
    if (!prompt) errors.prompt = "Enter a question prompt.";
    if (
      !/^\d+$/.test(pointsText) ||
      !Number.isInteger(points) ||
      points < QUESTION_LIMITS.minimum_points ||
      points > QUESTION_LIMITS.maximum_points
    ) {
      errors.points = "Enter a whole number from 1 through 100.";
    }
    if (values.questionType === "SHORT_ANSWER") {
      const alternatives = values.acceptedAnswersText
        .split("\n")
        .map((value) => value.trim())
        .filter(Boolean);
      if (alternatives.length === 0) {
        errors.acceptedAnswerGroups = "Add at least one accepted answer.";
      } else {
        acceptedAnswerGroups = [{ alternatives }];
      }
    } else if (values.questionType === "ENUMERATION") {
      acceptedAnswerGroups = values.acceptedAnswersText
        .split("\n")
        .map((line) => ({
          alternatives: line
            .split("|")
            .map((value) => value.trim())
            .filter(Boolean),
        }))
        .filter((group) => group.alternatives.length > 0);
      if (acceptedAnswerGroups.length === 0) {
        errors.acceptedAnswerGroups = "Add at least one expected item.";
      }
    } else if (values.questionType === "ESSAY") {
      rubricCriteria = values.rubricCriteria.map((criterion) => ({
        ...(criterion.id === undefined ? {} : { id: criterion.id }),
        title: criterion.title.trim(),
        description: criterion.description.trim(),
        max_points: Number(criterion.maxPoints.trim()),
      }));
      const rubricIsComplete = rubricCriteria.every(
        (criterion) =>
          criterion.title.length > 0 &&
          criterion.description.length > 0 &&
          Number.isSafeInteger(criterion.max_points) &&
          criterion.max_points >= QUESTION_LIMITS.minimum_points &&
          criterion.max_points <= QUESTION_LIMITS.maximum_points,
      );
      const rubricTotal = rubricCriteria.reduce(
        (total, criterion) => total + criterion.max_points,
        0,
      );
      if (rubricCriteria.length === 0) {
        errors.rubricCriteria = "Add at least one rubric criterion.";
      } else if (!rubricIsComplete) {
        errors.rubricCriteria =
          "Complete every criterion with a title, description, and whole-number maximum from 1 through 100.";
      } else if (Number.isSafeInteger(points) && rubricTotal !== points) {
        errors.rubricCriteria = `Rubric maximums must total ${points} points.`;
      }
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setFormError("Please correct the highlighted fields.");
      focusSummary();
      return;
    }

    if (!draft.begin()) return;
    const result = await onSubmit({
      questionType: values.questionType,
      prompt,
      points,
      skillIds: values.skillIds,
      ...(values.explanation !== initialValues.explanation ? { explanation: values.explanation.trim() } : {}),
      ...(acceptedAnswerGroups ? { acceptedAnswerGroups } : {}),
      ...(rubricCriteria ? { rubricCriteria } : {}),
    });
    if (draft.settle(result.ok)) onFinished?.();
    if (!result.ok) {
      setFieldErrors(result.fieldErrors);
      setFormError(result.message);
      focusSummary();
    }
  }

  const promptError = fieldErrors.prompt;
  const questionTypeError = fieldErrors.questionType;
  const pointsError = fieldErrors.points;
  const skillsError = fieldErrors.skillIds;
  const acceptedAnswersError = fieldErrors.acceptedAnswerGroups;
  const rubricError = fieldErrors.rubricCriteria;
  const skillOptions = useMemo(() => {
    const availableIds = new Set(availableSkills.map((skill) => skill.id));
    const options = availableSkills.map((skill) => ({
      id: skill.id,
      name: skill.name,
      status: null as string | null,
    }));
    for (const skill of existingSkills) {
      if (availableIds.has(skill.id)) continue;
      options.push({
        id: skill.id,
        name: skill.name,
        status: !skill.is_active
          ? "Inactive — retained"
          : skillLoadState === "error"
            ? "Unavailable — retained"
            : "Not linked to this offering — retained",
      });
    }
    return options;
  }, [availableSkills, existingSkills, skillLoadState]);

  return (
    <form noValidate onSubmit={(event) => void handleSubmit(event)}>
      {formError ? (
        <div
          ref={summaryRef}
          role="alert"
          aria-live="assertive"
          tabIndex={-1}
          className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-900 outline-none focus-visible:ring-3 focus-visible:ring-red-300 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200"
        >
          <p className="font-semibold">We could not save the question.</p>
          <p>{formError}</p>
        </div>
      ) : null}

      {allowQuestionTypeSelection ? (
        <div className="mb-4 max-w-sm">
          <Label htmlFor={`${idPrefix}-question-type`}>Question type</Label>
          <select
            id={`${idPrefix}-question-type`}
            value={values.questionType}
            disabled={inputsLocked}
            aria-invalid={Boolean(questionTypeError)}
            aria-describedby={
              questionTypeError ? `${idPrefix}-question-type-error` : undefined
            }
            onChange={(event) =>
              updateQuestionType(event.target.value as QuestionType)
            }
            className="mt-2 h-11 w-full rounded-xl border border-slate-200 bg-background px-3 text-sm text-foreground outline-none focus-visible:border-sky-500 focus-visible:ring-3 focus-visible:ring-sky-500/20 disabled:cursor-not-allowed disabled:opacity-70 dark:border-input"
          >
            <option value="MCQ">Multiple choice</option>
            <option value="TRUE_FALSE">True / False</option>
            <option value="SHORT_ANSWER">Short Answer</option>
            <option value="ENUMERATION">Enumeration</option>
            <option value="ESSAY">Essay</option>
          </select>
          {questionTypeError ? (
            <p
              id={`${idPrefix}-question-type-error`}
              className="mt-2 text-sm text-red-700"
            >
              {questionTypeError}
            </p>
          ) : null}
        </div>
      ) : null}

      {values.questionType === "ESSAY" ? (
        <fieldset className="mt-4 rounded-xl border border-border p-4">
          <legend className="px-1 text-sm font-semibold text-foreground">
            Rubric criteria
          </legend>
          <p className="text-sm leading-6 text-muted-foreground">
            Add each scoring criterion. Maximum points must total the question
            points.
          </p>
          <div className="mt-4 space-y-4">
            {values.rubricCriteria.map((criterion, index) => (
              <div
                key={criterion.id ?? `new-${index}`}
                className="rounded-xl border border-border bg-muted/30 p-4"
              >
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-semibold text-foreground">
                    Criterion {index + 1}
                  </p>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={inputsLocked}
                    onClick={() => removeRubricCriterion(index)}
                    className="min-h-11 text-red-700 dark:text-red-300"
                  >
                    <Trash2 aria-hidden="true" className="size-4" />
                    Remove
                  </Button>
                </div>
                <div className="mt-3 grid gap-4 sm:grid-cols-[minmax(0,1fr)_8rem]">
                  <div>
                    <Label htmlFor={`${idPrefix}-rubric-${index}-title`}>
                      Title
                    </Label>
                    <Input
                      id={`${idPrefix}-rubric-${index}-title`}
                      value={criterion.title}
                      disabled={inputsLocked}
                      onChange={(event) =>
                        updateRubricCriterion(index, "title", event.target.value)
                      }
                      className="mt-2 h-11"
                    />
                  </div>
                  <div>
                    <Label htmlFor={`${idPrefix}-rubric-${index}-points`}>
                      Maximum
                    </Label>
                    <Input
                      id={`${idPrefix}-rubric-${index}-points`}
                      type="number"
                      min={1}
                      max={100}
                      step={1}
                      inputMode="numeric"
                      value={criterion.maxPoints}
                      disabled={inputsLocked}
                      onChange={(event) =>
                        updateRubricCriterion(
                          index,
                          "maxPoints",
                          event.target.value,
                        )
                      }
                      className="mt-2 h-11"
                    />
                  </div>
                </div>
                <div className="mt-4">
                  <Label htmlFor={`${idPrefix}-rubric-${index}-description`}>
                    Description
                  </Label>
                  <textarea
                    id={`${idPrefix}-rubric-${index}-description`}
                    value={criterion.description}
                    disabled={inputsLocked}
                    onChange={(event) =>
                      updateRubricCriterion(
                        index,
                        "description",
                        event.target.value,
                      )
                    }
                    className="mt-2 min-h-20 w-full resize-y rounded-xl border border-input bg-transparent px-3 py-2.5 text-sm leading-6 outline-none focus-visible:border-sky-500 focus-visible:ring-3 focus-visible:ring-sky-500/20 disabled:opacity-70"
                  />
                </div>
              </div>
            ))}
          </div>
          {rubricError ? (
            <p className="mt-3 text-sm text-red-700" role="alert">
              {rubricError}
            </p>
          ) : null}
          <Button
            type="button"
            variant="outline"
            disabled={inputsLocked}
            onClick={addRubricCriterion}
            className="mt-4 min-h-11"
          >
            <Plus aria-hidden="true" className="size-4" />
            Add criterion
          </Button>
        </fieldset>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_8rem] sm:items-start">
        <div>
          <Label htmlFor={`${idPrefix}-prompt`}>Question prompt</Label>
          <textarea
            id={`${idPrefix}-prompt`}
            value={values.prompt}
            required
            disabled={inputsLocked}
            aria-invalid={Boolean(promptError)}
            aria-describedby={promptError ? `${idPrefix}-prompt-error` : undefined}
            onChange={(event) => updateValue("prompt", event.target.value)}
            className="mt-2 min-h-24 w-full resize-y rounded-xl border border-input bg-transparent px-3 py-2.5 text-sm leading-6 text-foreground outline-none transition placeholder:text-muted-foreground focus-visible:border-sky-500 focus-visible:ring-3 focus-visible:ring-sky-500/20 disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-70 aria-invalid:border-red-400 aria-invalid:ring-red-200 dark:bg-input/30"
          />
          {promptError ? (
            <p id={`${idPrefix}-prompt-error`} className="mt-2 text-sm text-red-700">
              {promptError}
            </p>
          ) : null}
        </div>

        <div>
          <Label htmlFor={`${idPrefix}-points`}>Points</Label>
          <Input
            id={`${idPrefix}-points`}
            type="number"
            inputMode="numeric"
            min={QUESTION_LIMITS.minimum_points}
            max={QUESTION_LIMITS.maximum_points}
            step={1}
            value={values.points}
            required
            disabled={inputsLocked}
            aria-invalid={Boolean(pointsError)}
            aria-describedby={pointsError ? `${idPrefix}-points-error` : undefined}
            onChange={(event) => updateValue("points", event.target.value)}
            className="mt-2 h-11 rounded-xl border-slate-200 px-3 focus-visible:border-sky-500 focus-visible:ring-sky-500/20 dark:border-input"
          />
          {pointsError ? (
            <p id={`${idPrefix}-points-error`} className="mt-2 text-sm text-red-700">
              {pointsError}
            </p>
          ) : null}
        </div>
      </div>

      {values.questionType === "SHORT_ANSWER" ||
      values.questionType === "ENUMERATION" ? (
        <div className="mt-4">
          <Label htmlFor={`${idPrefix}-accepted-answers`}>
            {values.questionType === "SHORT_ANSWER"
              ? "Accepted answers"
              : "Expected items and alternatives"}
          </Label>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            {values.questionType === "SHORT_ANSWER"
              ? "Enter one accepted answer per line."
              : "Enter one expected item per line. Separate accepted alternatives with |."}
          </p>
          <textarea
            id={`${idPrefix}-accepted-answers`}
            value={values.acceptedAnswersText}
            disabled={inputsLocked}
            aria-invalid={Boolean(acceptedAnswersError)}
            aria-describedby={
              acceptedAnswersError
                ? `${idPrefix}-accepted-answers-error`
                : undefined
            }
            onChange={(event) =>
              updateValue("acceptedAnswersText", event.target.value)
            }
            className="mt-2 min-h-28 w-full resize-y rounded-xl border border-input bg-transparent px-3 py-2.5 text-sm leading-6 outline-none focus-visible:border-sky-500 focus-visible:ring-3 focus-visible:ring-sky-500/20 disabled:cursor-not-allowed disabled:opacity-70"
          />
          {acceptedAnswersError ? (
            <p
              id={`${idPrefix}-accepted-answers-error`}
              className="mt-2 text-sm text-red-700"
            >
              {acceptedAnswersError}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="mt-4">
        <Label htmlFor={`${idPrefix}-skills`}>Skills</Label>
        <p
          id={`${idPrefix}-skills-hint`}
          className="mt-1 text-sm leading-6 text-muted-foreground"
        >
          Publishing requires every question to carry at least one active skill.
        </p>
        {skillOptions.length === 0 ? (
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            {emptySkillsMessage}
          </p>
        ) : (
          <div
            id={`${idPrefix}-skills`}
            role="group"
            aria-label="Skills"
            aria-describedby={
              skillsError
                ? `${idPrefix}-skills-hint ${idPrefix}-skills-error`
                : `${idPrefix}-skills-hint`
            }
            className="mt-2 flex flex-wrap gap-2"
          >
            {skillOptions.map((skill) => {
              const selected = values.skillIds.includes(skill.id);
              return (
                <button
                  key={skill.id}
                  type="button"
                  aria-pressed={selected}
                  disabled={inputsLocked}
                  onClick={() => toggleSkill(skill.id)}
                  className={cn(
                    badgeVariants({ variant: "outline" }),
                    "h-8 cursor-pointer px-3 transition disabled:cursor-not-allowed disabled:opacity-70",
                    selected
                      ? "border-sky-900 bg-sky-900 text-white hover:bg-sky-800 dark:border-sky-500 dark:bg-sky-500 dark:text-sky-950 dark:hover:bg-sky-400"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-input dark:bg-input/30 dark:text-foreground dark:hover:bg-input/50",
                  )}
                >
                  {selected ? (
                    <Check aria-hidden="true" className="size-3.5" />
                  ) : null}
                  <span>{skill.name}</span>
                  {skill.status ? (
                    <span className="ml-1 text-xs text-amber-900 dark:text-amber-300">
                      {skill.status}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        )}
        {skillsError ? (
          <p id={`${idPrefix}-skills-error`} className="mt-2 text-sm text-red-700">
            {skillsError}
          </p>
        ) : null}
      </div>

      <div className="mt-4">
        <Label htmlFor={`${idPrefix}-explanation`}>Explanation (optional)</Label>
        <textarea id={`${idPrefix}-explanation`} value={values.explanation} disabled={inputsLocked}
          aria-invalid={Boolean(fieldErrors.explanation)}
          aria-describedby={fieldErrors.explanation ? `${idPrefix}-explanation-error` : undefined}
          onChange={(event) => updateValue("explanation", event.target.value)}
          className="mt-2 min-h-20 w-full resize-y rounded-xl border border-input bg-background px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-ring" />
        {fieldErrors.explanation ? <p id={`${idPrefix}-explanation-error`} className="mt-2 text-sm text-destructive">{fieldErrors.explanation}</p> : null}
      </div>
      {draft.hasEntries && !isPending ? <p className="mt-3 text-sm text-muted-foreground">Unsaved changes</p> : null}

      <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="outline"
          disabled={isPending || isCancelBlocked}
          onClick={onCancel}
          className="h-11 rounded-xl"
        >
          <X aria-hidden="true" className="size-4" />
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={isPending || isSaveBlocked}
          className="h-11 rounded-xl enabled:bg-sky-900 enabled:text-white enabled:hover:bg-sky-800 dark:enabled:bg-sky-500 dark:enabled:text-sky-950 dark:enabled:hover:bg-sky-400"
        >
          {isPending ? (
            <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
          ) : (
            <Save aria-hidden="true" className="size-4" />
          )}
          {isPending ? pendingLabel : submitLabel}
        </Button>
      </div>
    </form>
  );
}

interface ChoiceFormProps {
  idPrefix: string;
  initialText: string;
  allowPendingEdits?: boolean;
  isSaveBlocked?: boolean;
  onFinished?: () => void;
  isPending: boolean;
  submitLabel: string;
  pendingLabel: string;
  onCancel: () => void;
  onSubmit: (
    text: string,
  ) => Promise<EditorSubmitResult<ChoiceInputField>>;
}

function ChoiceForm({
  idPrefix,
  initialText,
  allowPendingEdits = false,
  isSaveBlocked,
  onFinished,
  isPending,
  submitLabel,
  pendingLabel,
  onCancel,
  onSubmit,
}: ChoiceFormProps) {
  const draft = useAuthoringDraft({ text: initialText });
  const { text } = draft.values;
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const summaryRef = useRef<HTMLDivElement>(null);

  function focusSummary() {
    window.requestAnimationFrame(() => summaryRef.current?.focus());
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isPending || isSaveBlocked) return;
    const trimmed = text.trim();
    if (!trimmed) {
      setFieldError("Enter answer-choice text.");
      setFormError("Please correct the highlighted field.");
      focusSummary();
      return;
    }

    if (!draft.begin()) return;
    const result = await onSubmit(trimmed);
    if (draft.settle(result.ok)) onFinished?.();
    if (!result.ok) {
      setFieldError(result.fieldErrors.text ?? null);
      setFormError(result.message);
      focusSummary();
    }
  }

  return (
    <form noValidate onSubmit={(event) => void handleSubmit(event)}>
      {formError ? (
        <div
          ref={summaryRef}
          role="alert"
          aria-live="assertive"
          tabIndex={-1}
          className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm leading-6 text-red-900 outline-none focus-visible:ring-3 focus-visible:ring-red-300 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200"
        >
          <p className="font-semibold">We could not save the choice.</p>
          <p>{formError}</p>
        </div>
      ) : null}
      <Label htmlFor={`${idPrefix}-text`}>Answer-choice text</Label>
      <Input
        id={`${idPrefix}-text`}
        value={text}
        required
        disabled={isPending && !allowPendingEdits}
        aria-invalid={Boolean(fieldError)}
        aria-describedby={fieldError ? `${idPrefix}-text-error` : undefined}
        onChange={(event) => {
          draft.edit("text", event.target.value);
          setFieldError(null);
          setFormError(null);
        }}
        className="mt-2 h-11 rounded-xl border-slate-200 px-3 focus-visible:border-sky-500 focus-visible:ring-sky-500/20 dark:border-input"
      />
      {fieldError ? (
        <p id={`${idPrefix}-text-error`} className="mt-2 text-sm text-red-700">
          {fieldError}
        </p>
      ) : null}
      {draft.hasEntries && !isPending ? <p className="mt-3 text-sm text-muted-foreground">Unsaved changes</p> : null}
      <div className="mt-3 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="outline"
          disabled={isPending}
          onClick={onCancel}
          className="h-11 rounded-xl"
        >
          <X aria-hidden="true" className="size-4" />
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={isPending || isSaveBlocked}
          className="h-11 rounded-xl bg-sky-900 text-white hover:bg-sky-800 dark:bg-sky-500 dark:text-sky-950 dark:hover:bg-sky-400"
        >
          {isPending ? (
            <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
          ) : (
            <Save aria-hidden="true" className="size-4" />
          )}
          {isPending ? pendingLabel : submitLabel}
        </Button>
      </div>
    </form>
  );
}

interface NewQuestionEditorProps {
  availableSkills: SkillRecord[];
  emptySkillsMessage?: string;
  isPending: boolean;
  isSaveBlocked?: boolean;
  isCancelBlocked?: boolean;
  onCancel: () => void;
  onSave: (values: {
    questionType: QuestionType;
    prompt: string;
    explanation?: string;
    points: number;
    skillIds: number[];
    acceptedAnswerGroups?: { alternatives: string[] }[];
    rubricCriteria?: RubricCriterionInput[];
  }) => Promise<EditorSubmitResult<QuestionInputField>>;
}

export function NewQuestionEditor({
  availableSkills,
  emptySkillsMessage =
    "No active skills are available yet. An administrator adds skills in the Django admin.",
  isPending,
  isSaveBlocked,
  isCancelBlocked,
  onCancel,
  onSave,
}: NewQuestionEditorProps) {
  return (
    <section className="rounded-2xl border border-sky-200 bg-card p-5 shadow-sm sm:p-6 dark:border-sky-900/50 dark:shadow-none">
      <h3 id="assessment-new-question-heading" tabIndex={-1} className="text-lg font-semibold text-foreground">Add question</h3>
      <p className="mt-1 text-sm leading-6 text-muted-foreground">
        Choose a question type, then add the prompt, points, and skill tags.
        Multiple-choice answers can be added after saving; True / False uses
        two fixed answers. Short Answer and Enumeration use accepted answers
        configured in this form. Essay questions use a points-based rubric.
      </p>
      <div className="mt-5">
        <QuestionForm
          idPrefix="new-question"
          initialValues={{
            questionType: "MCQ",
            prompt: "",
            explanation: "",
            points: "1",
            skillIds: [],
            acceptedAnswersText: "",
            rubricCriteria: [],
          }}
          availableSkills={availableSkills}
          existingSkills={[]}
          skillLoadState="loaded"
          emptySkillsMessage={emptySkillsMessage}
          isPending={isPending}
          isSaveBlocked={isSaveBlocked}
          isCancelBlocked={isCancelBlocked}
          submitLabel="Save question"
          allowQuestionTypeSelection
          pendingLabel="Saving question…"
          onCancel={onCancel}
          onSubmit={onSave}
        />
      </div>
    </section>
  );
}

interface AssessmentQuestionEditorProps {
  question: QuestionRecord;
  availableSkills: SkillRecord[];
  skillLoadState: SkillLoadState;
  emptySkillsMessage?: string;
  activeEditor: ActiveContentEditor;
  isPending: boolean;
  isContentDisabled: boolean;
  isRemovalDisabled: boolean;
  structureIssues: AssessmentValidationError[];
  onStartEditQuestion: () => void;
  onStartRemoveQuestion: () => void;
  onStartAddChoice: () => void;
  onStartEditChoice: (choiceId: number) => void;
  onStartRemoveChoice: (choiceId: number) => void;
  onCancelEditor: () => void;
  onFinishEdit?: () => void;
  onConfirmRemoveQuestion: () => void;
  onConfirmRemoveChoice: (choice: ChoiceRecord) => void;
  onSaveQuestion: (values: {
    prompt: string;
    explanation?: string;
    points: number;
    skillIds: number[];
    acceptedAnswerGroups?: { alternatives: string[] }[];
    rubricCriteria?: RubricCriterionInput[];
  }) => Promise<EditorSubmitResult<QuestionInputField>>;
  onAddChoice: (
    text: string,
  ) => Promise<EditorSubmitResult<ChoiceInputField>>;
  onSaveChoice: (
    choiceId: number,
    text: string,
  ) => Promise<EditorSubmitResult<ChoiceInputField>>;
  onSetCorrect: (choice: ChoiceRecord) => void;
}

export function AssessmentQuestionEditor({
  question,
  availableSkills,
  skillLoadState,
  emptySkillsMessage =
    "No active skills are available yet. An administrator adds skills in the Django admin.",
  activeEditor,
  isPending,
  isContentDisabled,
  isRemovalDisabled,
  structureIssues,
  onStartEditQuestion,
  onStartRemoveQuestion,
  onStartAddChoice,
  onStartEditChoice,
  onStartRemoveChoice,
  onCancelEditor,
  onFinishEdit,
  onConfirmRemoveQuestion,
  onConfirmRemoveChoice,
  onSaveQuestion,
  onAddChoice,
  onSaveChoice,
  onSetCorrect,
}: AssessmentQuestionEditorProps) {
  const editingQuestion =
    activeEditor?.kind === "question" &&
    activeEditor.questionId === question.id;
  const addingChoice =
    activeEditor?.kind === "new-choice" &&
    activeEditor.questionId === question.id;
  const confirmingQuestionRemoval =
    activeEditor?.kind === "remove-question" &&
    activeEditor.questionId === question.id;
  const hasActiveInteraction = activeEditor !== null;
  const controlsDisabled = isPending || isContentDisabled;
  const isTrueFalse = question.question_type === "TRUE_FALSE";
  const isConstructedResponse =
    question.question_type === "SHORT_ANSWER" ||
    question.question_type === "ENUMERATION";
  const isEssay = question.question_type === "ESSAY";

  return (
    <article id={`assessment-question-${question.id}`} tabIndex={-1} aria-label={`Question ${question.position} editor`} className="@container min-w-0 scroll-mt-24 rounded-2xl border border-slate-200 bg-card p-5 shadow-[0_16px_38px_-34px_rgba(15,23,42,0.45)] outline-none focus-visible:ring-3 focus-visible:ring-sky-300 sm:p-6 dark:border-border dark:shadow-none">
      <div className="flex flex-col gap-4 @xl:flex-row @xl:items-start @xl:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/60 dark:bg-sky-950/40 dark:text-sky-300">
              Question {question.position}
            </Badge>
            <Badge variant="outline">
              {questionTypeLabel[question.question_type]}
            </Badge>
            <span className="text-sm font-semibold text-muted-foreground">
              {question.points} {question.points === 1 ? "point" : "points"}
            </span>
          </div>
          {!editingQuestion ? (
            <h3 className="mt-3 break-words whitespace-pre-wrap text-base font-semibold leading-7 text-foreground">
              {question.prompt}
            </h3>
          ) : null}
          {!editingQuestion ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {question.skills.length === 0 ? (
                <span className="text-sm text-muted-foreground">No skills tagged.</span>
              ) : (
                question.skills.map((skill) => (
                  <Badge
                    key={skill.id}
                    variant="outline"
                    className="max-w-full whitespace-normal [overflow-wrap:anywhere] border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/60 dark:bg-sky-950/40 dark:text-sky-300"
                  >
                    {skill.name}
                  </Badge>
                ))
              )}
            </div>
          ) : null}
        </div>
        {!editingQuestion && !confirmingQuestionRemoval ? (
          <div className="flex flex-col gap-2 sm:shrink-0 sm:flex-row sm:flex-wrap sm:justify-end">
            <Button
              type="button"
              variant="outline"
              disabled={controlsDisabled || hasActiveInteraction}
              onClick={onStartEditQuestion}
              className="h-11 rounded-xl"
            >
              <Pencil aria-hidden="true" className="size-4" />
              Edit question
            </Button>
            <Button
              id={`question-${question.id}-remove`}
              type="button"
              variant="destructive"
              disabled={
                controlsDisabled || hasActiveInteraction || isRemovalDisabled
              }
              onClick={onStartRemoveQuestion}
              className="h-11 rounded-xl"
            >
              <Trash2 aria-hidden="true" className="size-4" />
              Remove question
            </Button>
          </div>
        ) : null}
      </div>

      {confirmingQuestionRemoval ? (
        <div
          id={`question-${question.id}-remove-confirmation`}
          className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-4 text-red-950 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-100"
        >
          <p className="font-semibold">Remove this question?</p>
          <p className="mt-1 text-sm leading-6">
            Its saved answer configuration will also be removed.
          </p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={onCancelEditor}
              className="h-11 rounded-xl border-red-200 bg-white text-red-950 hover:bg-red-100 dark:border-red-900/50 dark:bg-card dark:text-red-200 dark:hover:bg-red-950/40"
            >
              <X aria-hidden="true" className="size-4" />
              Cancel
            </Button>
            <Button
              id={`question-${question.id}-confirm-remove`}
              type="button"
              variant="destructive"
              disabled={controlsDisabled || isRemovalDisabled}
              onClick={onConfirmRemoveQuestion}
              className="h-11 rounded-xl"
            >
              {isPending ? (
                <LoaderCircle
                  aria-hidden="true"
                  className="size-4 animate-spin"
                />
              ) : (
                <Trash2 aria-hidden="true" className="size-4" />
              )}
              {isPending ? "Removing question..." : "Confirm removal"}
            </Button>
          </div>
        </div>
      ) : null}

      {editingQuestion ? (
        <div className="mt-5 rounded-xl border border-sky-100 bg-sky-50/50 p-4 dark:border-sky-900/40 dark:bg-sky-950/20">
          <QuestionForm
            idPrefix={`question-${question.id}`}
            initialValues={{
              questionType: question.question_type,
              prompt: question.prompt,
              explanation: question.explanation,
              points: question.points.toString(),
              skillIds: question.skills.map((skill) => skill.id),
              acceptedAnswersText: question.accepted_answer_groups
                .map((group) =>
                  group.alternatives
                    .map((alternative) => alternative.text)
                    .join(question.question_type === "SHORT_ANSWER" ? "\n" : " | "),
                )
                .join("\n"),
              rubricCriteria: question.rubric_criteria.map((criterion) => ({
                id: criterion.id,
                title: criterion.title,
                description: criterion.description,
                maxPoints: criterion.max_points.toString(),
              })),
            }}
            availableSkills={availableSkills}
            existingSkills={question.skills}
            skillLoadState={skillLoadState}
            emptySkillsMessage={emptySkillsMessage}
            isPending={isPending}
            isSaveBlocked={isContentDisabled}
            onFinished={onFinishEdit}
            submitLabel="Save changes"
            pendingLabel="Saving changes…"
            onCancel={onCancelEditor}
            onSubmit={(values) =>
              onSaveQuestion({
                prompt: values.prompt,
                points: values.points,
                skillIds: values.skillIds,
                ...(values.explanation === undefined ? {} : { explanation: values.explanation }),
                ...(values.acceptedAnswerGroups
                  ? { acceptedAnswerGroups: values.acceptedAnswerGroups }
                  : {}),
                ...(values.rubricCriteria
                  ? { rubricCriteria: values.rubricCriteria }
                  : {}),
              })
            }
          />
        </div>
      ) : null}

      {!editingQuestion && question.explanation ? (
        <div className="mt-4 text-sm">
          <h4 className="font-medium">Explanation</h4>
          <p className="whitespace-pre-wrap [overflow-wrap:anywhere] text-muted-foreground">{question.explanation}</p>
        </div>
      ) : null}

      {structureIssues.length > 0 ? (
        <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100">
          <div className="flex items-start gap-3">
            <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
            <div>
              <p className="text-sm font-semibold">Structure issues</p>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm leading-6">
                {structureIssues.map((issue, index) => (
                  <li key={`${issue.code}-${issue.choice_id ?? index}`}>
                    {issue.message}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      ) : null}

      <section className="mt-6 border-t border-border pt-5" aria-labelledby={`question-${question.id}-choices`}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h4 id={`question-${question.id}-choices`} className="font-semibold text-foreground">
              {isEssay
                ? "Scoring rubric"
                : isConstructedResponse
                  ? "Accepted answers"
                  : "Answer choices"}
            </h4>
            <p className="mt-1 text-sm text-muted-foreground">
              {isEssay
                ? "The rubric defines the points available for manual Teacher grading."
                : isConstructedResponse
                ? "Accepted answers are used for grading and are never shown to students."
                : isTrueFalse
                ? "True and False are fixed. Select the correct answer."
                : question.choices.length === 0
                ? "No choices saved yet."
                : `${question.choices.length} saved ${question.choices.length === 1 ? "choice" : "choices"}.`}
            </p>
          </div>
          {!isTrueFalse && !isConstructedResponse && !isEssay && !addingChoice ? (
            <Button
              type="button"
              variant="outline"
              disabled={controlsDisabled || hasActiveInteraction}
              onClick={onStartAddChoice}
              id={`question-${question.id}-add-choice`}
              className="h-11 rounded-xl border-sky-200 text-sky-900 dark:border-sky-800/60 dark:text-sky-200"
            >
              <Plus aria-hidden="true" className="size-4" />
              Add choice
            </Button>
          ) : null}
        </div>

        {!isTrueFalse && !isConstructedResponse && !isEssay && addingChoice ? (
          <div className="mt-4 rounded-xl border border-sky-100 bg-sky-50/50 p-4 dark:border-sky-900/40 dark:bg-sky-950/20">
            <ChoiceForm
              idPrefix={`question-${question.id}-new-choice`}
              initialText=""
              isPending={isPending}
              isSaveBlocked={isContentDisabled}
              submitLabel="Save choice"
              pendingLabel="Saving choice…"
              onCancel={onCancelEditor}
              onSubmit={onAddChoice}
            />
          </div>
        ) : null}

        {isConstructedResponse ? (
          <ol className="mt-4 grid gap-3">
            {question.accepted_answer_groups.map((group) => (
              <li key={group.id} className="rounded-xl border border-border bg-muted/40 p-4">
                <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  {question.question_type === "ENUMERATION"
                    ? `Expected item ${group.position}`
                    : "Accepted response"}
                </p>
                <p className="mt-2 break-words text-sm leading-6 text-foreground">
                  {group.alternatives
                    .map((alternative) => alternative.text)
                    .join(" or ")}
                </p>
              </li>
            ))}
          </ol>
        ) : null}

        {isEssay ? (
          <ol className="mt-4 grid gap-3">
            {question.rubric_criteria.map((criterion) => (
              <li
                key={criterion.id}
                className="rounded-xl border border-border bg-muted/40 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-foreground">
                    {criterion.position}. {criterion.title}
                  </p>
                  <span className="text-sm font-semibold text-muted-foreground">
                    {criterion.max_points} max
                  </span>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-muted-foreground">
                  {criterion.description}
                </p>
              </li>
            ))}
          </ol>
        ) : null}

        {question.choices.length > 0 ? (
          <ol className="mt-4 grid gap-3">
            {question.choices.map((choice) => {
              const editingChoice =
                activeEditor?.kind === "choice" &&
                activeEditor.questionId === question.id &&
                activeEditor.choiceId === choice.id;
              const confirmingChoiceRemoval =
                activeEditor?.kind === "remove-choice" &&
                activeEditor.questionId === question.id &&
                activeEditor.choiceId === choice.id;
              return (
                <li
                  key={choice.id}
                  className={`rounded-xl border p-4 ${
                    choice.is_correct
                      ? "border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/50 dark:bg-emerald-950/20"
                      : "border-border bg-muted/40"
                  }`}
                >
                  {editingChoice ? (
                    <ChoiceForm
                      idPrefix={`choice-${choice.id}`}
                      initialText={choice.text}
                      allowPendingEdits
                      onFinished={onFinishEdit}
                      isSaveBlocked={isContentDisabled}
                      isPending={isPending}
                      submitLabel="Save changes"
                      pendingLabel="Saving changes…"
                      onCancel={onCancelEditor}
                      onSubmit={(text) => onSaveChoice(choice.id, text)}
                    />
                  ) : (
                    <div className="flex flex-col gap-4 @xl:flex-row @xl:items-start @xl:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                            Choice {choice.position}
                          </span>
                          {choice.is_correct ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-1 text-xs font-semibold text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-200">
                              <CircleCheck aria-hidden="true" className="size-3.5" />
                              Correct answer
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-2 break-words whitespace-pre-wrap text-sm leading-6 text-foreground">
                          {choice.text}
                        </p>
                      </div>
                      {!confirmingChoiceRemoval ? (
                        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap lg:shrink-0 lg:justify-end">
                          {!choice.is_correct ? (
                            <Button
                              type="button"
                              variant="outline"
                              disabled={controlsDisabled || hasActiveInteraction}
                              onClick={() => onSetCorrect(choice)}
                              className="h-11 rounded-xl border-emerald-200 text-emerald-900 hover:bg-emerald-100 dark:border-emerald-900/50 dark:text-emerald-200 dark:hover:bg-emerald-950/40"
                            >
                              <Check aria-hidden="true" className="size-4" />
                              Set as correct
                            </Button>
                          ) : null}
                          {!isTrueFalse ? (
                            <>
                              <Button
                                type="button"
                                variant="outline"
                                disabled={controlsDisabled || hasActiveInteraction}
                                onClick={() => onStartEditChoice(choice.id)}
                                className="h-11 rounded-xl"
                              >
                                <Pencil aria-hidden="true" className="size-4" />
                                Edit choice
                              </Button>
                              <Button
                                id={`choice-${choice.id}-remove`}
                                type="button"
                                variant="destructive"
                                disabled={
                                  controlsDisabled ||
                                  hasActiveInteraction ||
                                  isRemovalDisabled
                                }
                                onClick={() => onStartRemoveChoice(choice.id)}
                                className="h-11 rounded-xl"
                              >
                                <Trash2 aria-hidden="true" className="size-4" />
                                Remove choice
                              </Button>
                            </>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  )}
                  {confirmingChoiceRemoval ? (
                    <div
                      id={`choice-${choice.id}-remove-confirmation`}
                      className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-4 text-red-950 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-100"
                    >
                      <p className="font-semibold">
                        Remove this answer choice?
                      </p>
                      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
                        <Button
                          type="button"
                          variant="outline"
                          disabled={isPending}
                          onClick={onCancelEditor}
                          className="h-11 rounded-xl border-red-200 bg-white text-red-950 hover:bg-red-100 dark:border-red-900/50 dark:bg-card dark:text-red-200 dark:hover:bg-red-950/40"
                        >
                          <X aria-hidden="true" className="size-4" />
                          Cancel
                        </Button>
                        <Button
                          id={`choice-${choice.id}-confirm-remove`}
                          type="button"
                          variant="destructive"
                          disabled={controlsDisabled || isRemovalDisabled}
                          onClick={() => onConfirmRemoveChoice(choice)}
                          className="h-11 rounded-xl"
                        >
                          {isPending ? (
                            <LoaderCircle
                              aria-hidden="true"
                              className="size-4 animate-spin"
                            />
                          ) : (
                            <Trash2 aria-hidden="true" className="size-4" />
                          )}
                          {isPending ? "Removing choice..." : "Confirm removal"}
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ol>
        ) : null}
      </section>
    </article>
  );
}
