"use client";

import { Check, LoaderCircle, Plus, Trash2 } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { loadSkillList } from "@/lib/academics/client";
import type { CurriculumSubjectRecord, SkillRecord } from "@/lib/academics/types";
import {
  createQuestionBankItem,
  updateQuestionBankItem,
} from "@/lib/assessments/question-bank-client";
import type {
  QuestionBankChoice,
  QuestionBankDetail,
  QuestionBankDifficulty,
  QuestionBankMutableInput,
} from "@/lib/assessments/question-bank";
import { cn } from "@/lib/utils";

interface FormValues {
  curriculumSubjectId: string;
  difficulty: QuestionBankDifficulty | "";
  prompt: string;
  explanation: string;
  points: string;
  choices: { text: string; isCorrect: boolean }[];
  skillIds: number[];
}

interface FormErrors {
  curriculumSubjectId?: string;
  prompt?: string;
  points?: string;
  choices?: string;
  skillIds?: string;
}

function initialValues(item: QuestionBankDetail | null): FormValues {
  if (!item) {
    return {
      curriculumSubjectId: "",
      difficulty: "",
      prompt: "",
      explanation: "",
      points: "1",
      choices: [
        { text: "", isCorrect: true },
        { text: "", isCorrect: false },
      ],
      skillIds: [],
    };
  }
  return {
    curriculumSubjectId: String(item.curriculum_subject.id),
    difficulty: item.difficulty ?? "",
    prompt: item.prompt,
    explanation: item.explanation,
    points: String(item.points),
    choices: [...item.choices]
      .sort((left, right) => left.position - right.position)
      .map((choice) => ({ text: choice.text, isCorrect: choice.is_correct })),
    skillIds: item.skills.map((skill) => skill.id),
  };
}

function offeringLabel(offering: CurriculumSubjectRecord) {
  return `${offering.grade_level.name} — ${offering.subject.name} (${offering.framework.code})`;
}

function mutationMessage(status: number): string {
  if (status === 400) return "Please review the question and try again.";
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "Question Bank management is available only to teachers.";
  if (status === 404) return "This Question Bank item is no longer available.";
  if (status === 409) return "This create request conflicts with an existing question.";
  if (status === 503) return "SkillTrack is temporarily unavailable. Please try again.";
  return "We could not save this question. Please try again.";
}

function createRequestId(): string {
  return globalThis.crypto.randomUUID();
}

export function QuestionBankFormDialog({
  open,
  mode,
  item,
  offerings,
  detailLoading,
  detailError,
  onOpenChange,
  onRetryDetail,
  onSaved,
}: {
  open: boolean;
  mode: "create" | "edit";
  item: QuestionBankDetail | null;
  offerings: CurriculumSubjectRecord[];
  detailLoading?: boolean;
  detailError?: string | null;
  onOpenChange: (open: boolean) => void;
  onRetryDetail?: () => void;
  onSaved: (message: string) => void;
}) {
  const [values, setValues] = useState<FormValues>(() => initialValues(item));
  const [errors, setErrors] = useState<FormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [skills, setSkills] = useState<SkillRecord[]>([]);
  const [skillsState, setSkillsState] = useState<"idle" | "loading" | "loaded" | "error">(
    item ? "loading" : "idle",
  );
  const [requestId] = useState(createRequestId);
  const pendingRef = useRef(false);
  const summaryRef = useRef<HTMLDivElement>(null);
  const descriptionId = useId();
  const offeringErrorId = `${descriptionId}-offering-error`;
  const promptErrorId = `${descriptionId}-prompt-error`;
  const pointsErrorId = `${descriptionId}-points-error`;
  const choicesHintId = `${descriptionId}-choices-hint`;
  const choicesErrorId = `${descriptionId}-choices-error`;
  const skillsErrorId = `${descriptionId}-skills-error`;

  useEffect(() => {
    if (!open || !values.curriculumSubjectId) return;
    const controller = new AbortController();
    loadSkillList(controller.signal, {
      curriculumSubjectId: Number(values.curriculumSubjectId),
    })
      .then((result) => {
        if (controller.signal.aborted) return;
        if (result.ok) {
          setSkills(result.data);
          setSkillsState("loaded");
        } else {
          setSkillsState("error");
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setSkillsState("error");
      });
    return () => controller.abort();
  }, [open, values.curriculumSubjectId]);

  const skillOptions = useMemo(() => {
    const options = [...skills];
    if (
      item &&
      values.curriculumSubjectId === String(item.curriculum_subject.id)
    ) {
      const available = new Set(options.map((skill) => skill.id));
      for (const skill of item.skills) {
        if (!available.has(skill.id)) options.push(skill);
      }
    }
    return options;
  }, [item, skills, values.curriculumSubjectId]);

  function clearError(field: keyof FormErrors) {
    setErrors((current) => ({ ...current, [field]: undefined }));
    setFormError(null);
  }

  function selectOffering(value: string) {
    setValues((current) => ({
      ...current,
      curriculumSubjectId: value,
      skillIds: [],
    }));
    setSkills([]);
    setSkillsState(value ? "loading" : "idle");
    clearError("curriculumSubjectId");
    clearError("skillIds");
  }

  function updateChoice(index: number, text: string) {
    setValues((current) => ({
      ...current,
      choices: current.choices.map((choice, choiceIndex) =>
        choiceIndex === index ? { ...choice, text } : choice,
      ),
    }));
    clearError("choices");
  }

  function setCorrectChoice(index: number) {
    setValues((current) => ({
      ...current,
      choices: current.choices.map((choice, choiceIndex) => ({
        ...choice,
        isCorrect: choiceIndex === index,
      })),
    }));
    clearError("choices");
  }

  function toggleSkill(skillId: number) {
    setValues((current) => ({
      ...current,
      skillIds: current.skillIds.includes(skillId)
        ? current.skillIds.filter((id) => id !== skillId)
        : [...current.skillIds, skillId],
    }));
    clearError("skillIds");
  }

  function validate(): QuestionBankMutableInput | null {
    const nextErrors: FormErrors = {};
    const points = Number(values.points);
    if (!values.curriculumSubjectId) nextErrors.curriculumSubjectId = "Choose a curriculum subject.";
    if (!values.prompt.trim()) nextErrors.prompt = "Enter a question prompt.";
    if (!/^\d+$/.test(values.points.trim()) || !Number.isInteger(points) || points < 1 || points > 100) {
      nextErrors.points = "Enter a whole number from 1 through 100.";
    }
    if (values.choices.length < 2) {
      nextErrors.choices = "Add at least two answer choices.";
    } else if (values.choices.some((choice) => !choice.text.trim())) {
      nextErrors.choices = "Enter text for every answer choice.";
    } else if (values.choices.filter((choice) => choice.isCorrect).length !== 1) {
      nextErrors.choices = "Choose exactly one correct answer.";
    }
    if (values.skillIds.length === 0) nextErrors.skillIds = "Choose at least one skill.";
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setFormError("Please correct the highlighted fields.");
      window.requestAnimationFrame(() => summaryRef.current?.focus());
      return null;
    }
    return {
      curriculum_subject_id: Number(values.curriculumSubjectId),
      question_type: "MCQ",
      difficulty: values.difficulty || null,
      prompt: values.prompt.trim(),
      explanation: values.explanation.trim(),
      points,
      choices: values.choices.map<QuestionBankChoice>((choice, index) => ({
        position: index + 1,
        text: choice.text.trim(),
        is_correct: choice.isCorrect,
      })),
      skill_ids: values.skillIds,
    };
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingRef.current || (mode === "edit" && !item)) return;
    const input = validate();
    if (!input) return;
    pendingRef.current = true;
    setPending(true);
    setFormError(null);
    const controller = new AbortController();
    try {
      const result = mode === "create"
        ? await createQuestionBankItem(
            { ...input, creation_request_id: requestId },
            controller.signal,
          )
        : await updateQuestionBankItem(item!.id, input, controller.signal);
      if (!result.ok) {
        setFormError(mutationMessage(result.status));
        window.requestAnimationFrame(() => summaryRef.current?.focus());
        return;
      }
      onSaved(mode === "create" ? "Question created." : "Question updated.");
      onOpenChange(false);
    } catch {
      setFormError(mutationMessage(0));
      window.requestAnimationFrame(() => summaryRef.current?.focus());
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  }

  const title = mode === "create" ? "New question" : "Edit question";
  const contentReady = mode === "create" || Boolean(item);

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !pending && onOpenChange(nextOpen)}>
      <DialogContent className="max-w-3xl" closeDisabled={pending}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            Save one reusable multiple-choice question and its complete answer set.
          </DialogDescription>
        </DialogHeader>
        {detailLoading ? (
          <DialogBody>
            <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              Loading question…
            </p>
          </DialogBody>
        ) : detailError ? (
          <DialogBody>
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200">
              <p className="font-semibold">Question unavailable</p>
              <p className="mt-1">{detailError}</p>
              {onRetryDetail ? <Button type="button" variant="outline" className="mt-4 h-11" onClick={onRetryDetail}>Try again</Button> : null}
            </div>
          </DialogBody>
        ) : contentReady ? (
          <form
            noValidate
            onSubmit={(event) => void handleSubmit(event)}
            className="flex min-h-0 flex-1 flex-col overflow-hidden"
          >
            <DialogBody className="min-h-0 flex-1">
              {formError ? (
                <div ref={summaryRef} role="alert" tabIndex={-1} className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 outline-none dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200">
                  {formError}
                </div>
              ) : null}
              <div className="grid gap-5 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Label htmlFor="question-bank-offering">Curriculum subject</Label>
                  <Select id="question-bank-offering" value={values.curriculumSubjectId} disabled={pending} aria-invalid={Boolean(errors.curriculumSubjectId)} aria-describedby={errors.curriculumSubjectId ? offeringErrorId : undefined} onChange={(event) => selectOffering(event.target.value)} className="mt-2 h-11">
                    <option value="">Choose grade and subject</option>
                    {offerings.map((offering) => <option key={offering.id} value={offering.id}>{offeringLabel(offering)}</option>)}
                  </Select>
                  {errors.curriculumSubjectId ? <p id={offeringErrorId} className="mt-1 text-sm text-destructive">{errors.curriculumSubjectId}</p> : null}
                </div>
                <div>
                  <Label htmlFor="question-bank-type">Question type</Label>
                  <Select id="question-bank-type" value="MCQ" disabled className="mt-2 h-11"><option value="MCQ">Multiple choice</option></Select>
                </div>
                <div>
                  <Label htmlFor="question-bank-difficulty">Difficulty</Label>
                  <Select id="question-bank-difficulty" value={values.difficulty} disabled={pending} onChange={(event) => setValues((current) => ({ ...current, difficulty: event.target.value as FormValues["difficulty"] }))} className="mt-2 h-11">
                    <option value="">Unspecified</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option>
                  </Select>
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor="question-bank-prompt">Question prompt</Label>
                  <textarea id="question-bank-prompt" value={values.prompt} disabled={pending} aria-invalid={Boolean(errors.prompt)} aria-describedby={errors.prompt ? promptErrorId : undefined} onChange={(event) => { setValues((current) => ({ ...current, prompt: event.target.value })); clearError("prompt"); }} className="mt-2 min-h-24 w-full resize-y rounded-xl border border-input bg-transparent px-3 py-2.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-sky-500/20 disabled:opacity-60 dark:bg-input/30" />
                  {errors.prompt ? <p id={promptErrorId} className="mt-1 text-sm text-destructive">{errors.prompt}</p> : null}
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor="question-bank-explanation">Explanation <span className="font-normal text-muted-foreground">(optional)</span></Label>
                  <textarea id="question-bank-explanation" value={values.explanation} disabled={pending} onChange={(event) => setValues((current) => ({ ...current, explanation: event.target.value }))} className="mt-2 min-h-20 w-full resize-y rounded-xl border border-input bg-transparent px-3 py-2.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-sky-500/20 disabled:opacity-60 dark:bg-input/30" />
                </div>
                <div>
                  <Label htmlFor="question-bank-points">Points</Label>
                  <Input id="question-bank-points" type="number" min={1} max={100} value={values.points} disabled={pending} aria-invalid={Boolean(errors.points)} aria-describedby={errors.points ? pointsErrorId : undefined} onChange={(event) => { setValues((current) => ({ ...current, points: event.target.value })); clearError("points"); }} className="mt-2 h-11" />
                  {errors.points ? <p id={pointsErrorId} className="mt-1 text-sm text-destructive">{errors.points}</p> : null}
                </div>
              </div>

              <fieldset
                aria-invalid={errors.choices ? true : undefined}
                aria-describedby={errors.choices ? `${choicesHintId} ${choicesErrorId}` : choicesHintId}
                className="mt-6 rounded-2xl border border-border p-4"
              >
                <legend className="px-1 text-sm font-semibold">Answer choices</legend>
                <p id={choicesHintId} className="mb-3 text-sm text-muted-foreground">Select the one correct answer.</p>
                <div className="space-y-3">
                  {values.choices.map((choice, index) => (
                    <div key={index} className="flex items-center gap-2">
                      <input type="radio" name="correct-choice" checked={choice.isCorrect} disabled={pending} aria-label={`Mark choice ${index + 1} correct`} onChange={() => setCorrectChoice(index)} className="size-4 accent-sky-800" />
                      <Input aria-label={`Choice ${index + 1}`} value={choice.text} disabled={pending} onChange={(event) => updateChoice(index, event.target.value)} className="h-11 min-w-0 flex-1" />
                      <Button type="button" variant="ghost" size="icon-lg" aria-label={`Remove choice ${index + 1}`} disabled={pending || values.choices.length <= 2} onClick={() => { setValues((current) => ({ ...current, choices: current.choices.filter((_, choiceIndex) => choiceIndex !== index).map((remaining, nextIndex) => ({ ...remaining, isCorrect: remaining.isCorrect || (nextIndex === 0 && choice.isCorrect) })) })); clearError("choices"); }}><Trash2 aria-hidden="true" /></Button>
                    </div>
                  ))}
                </div>
                <Button type="button" variant="outline" className="mt-3 h-11" disabled={pending} onClick={() => setValues((current) => ({ ...current, choices: [...current.choices, { text: "", isCorrect: false }] }))}><Plus aria-hidden="true" />Add choice</Button>
                {errors.choices ? <p id={choicesErrorId} className="mt-2 text-sm text-destructive">{errors.choices}</p> : null}
              </fieldset>

              <fieldset aria-invalid={errors.skillIds ? true : undefined} aria-describedby={errors.skillIds ? skillsErrorId : undefined} className="mt-6">
                <legend className="text-sm font-semibold">Skills</legend>
                {skillsState === "loading" ? <p role="status" className="mt-2 text-sm text-muted-foreground">Loading compatible skills…</p> : null}
                {skillsState === "error" ? <p role="alert" className="mt-2 text-sm text-destructive">Compatible skills could not be loaded. Choose the curriculum subject again to retry.</p> : null}
                {skillsState === "loaded" && skillOptions.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">No compatible skills are available for this curriculum subject.</p> : null}
                {skillOptions.length > 0 ? <div className="mt-2 flex flex-wrap gap-2">{skillOptions.map((skill) => {
                  const selected = values.skillIds.includes(skill.id);
                  return <button key={skill.id} type="button" aria-pressed={selected} disabled={pending} onClick={() => toggleSkill(skill.id)} className={cn("inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-3 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-sky-500/30", selected ? "border-sky-800 bg-sky-800 text-white dark:border-sky-400 dark:bg-sky-500 dark:text-sky-950" : "border-border bg-background text-foreground")}>
                    {selected ? <Check aria-hidden="true" className="size-4" /> : null}{skill.name}
                  </button>;
                })}</div> : null}
                {errors.skillIds ? <p id={skillsErrorId} className="mt-2 text-sm text-destructive">{errors.skillIds}</p> : null}
              </fieldset>
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="outline" className="h-11" disabled={pending} onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button type="submit" className="h-11 bg-sky-900 text-white dark:bg-sky-500 dark:text-sky-950" disabled={pending || skillsState === "loading"}>
                {pending ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : null}
                {pending ? "Saving…" : mode === "create" ? "Create question" : "Save changes"}
              </Button>
            </DialogFooter>
          </form>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
