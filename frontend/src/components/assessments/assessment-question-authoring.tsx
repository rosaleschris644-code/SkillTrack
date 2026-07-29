"use client";

import { CircleAlert, CircleCheck, ListPlus, LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import {
  AssessmentQuestionEditor,
  type ActiveContentEditor,
  type EditorSubmitResult,
  NewQuestionEditor,
} from "@/components/assessments/assessment-question-editor";
import { AssessmentStructureValidation } from "@/components/assessments/assessment-structure-validation";
import { Button } from "@/components/ui/button";
import {
  createChoice,
  createQuestion,
  loadAssessment,
  updateChoiceCorrectness,
  updateChoiceText,
  updateQuestion,
  validateAssessmentStructure,
  type AuthoringClientResult,
} from "@/lib/assessments/client";
import type {
  AssessmentDetail,
  AssessmentValidationReport,
  ChoiceInputField,
  ChoiceRecord,
  QuestionInputField,
} from "@/lib/assessments/types";

interface AssessmentQuestionAuthoringProps {
  assessment: AssessmentDetail;
  onAssessmentChanged: (assessment: AssessmentDetail) => void;
}

function safeActionError(status: number, action: "question" | "choice") {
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
  return action === "question"
    ? "We could not save the question. Please try again."
    : "We could not save the answer choice. Please try again.";
}

function structureError(status: number) {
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
  return "We could not check the draft structure. Please try again.";
}

export function AssessmentQuestionAuthoring({
  assessment,
  onAssessmentChanged,
}: AssessmentQuestionAuthoringProps) {
  const [activeEditor, setActiveEditor] = useState<ActiveContentEditor>(null);
  const [isPending, setIsPending] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [validationReport, setValidationReport] =
    useState<AssessmentValidationReport | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const pendingRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
    };
  }, []);

  function beginRequest() {
    if (pendingRef.current) return null;
    pendingRef.current = true;
    setIsPending(true);
    setActionError(null);
    setSuccessMessage(null);
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    return controller;
  }

  function endRequest(controller: AbortController) {
    if (controllerRef.current !== controller) return;
    pendingRef.current = false;
    if (mountedRef.current) setIsPending(false);
  }

  async function reloadSavedAssessment(
    controller: AbortController,
    success: string,
  ): Promise<boolean> {
    const refreshed = await loadAssessment(assessment.id, controller.signal);
    if (
      !mountedRef.current ||
      controller.signal.aborted ||
      controllerRef.current !== controller
    ) {
      return false;
    }
    if (!refreshed.ok || refreshed.data.status !== "DRAFT") {
      setActionError(
        "The change may have been saved, but the latest draft could not be reloaded. Please retry loading this page.",
      );
      return false;
    }

    onAssessmentChanged(refreshed.data);
    setActiveEditor(null);
    setValidationReport(null);
    setValidationError(null);
    setSuccessMessage(success);
    return true;
  }

  function failedSubmit<TField extends string>(
    result: Extract<AuthoringClientResult<unknown, TField>, { ok: false }>,
    action: "question" | "choice",
  ): EditorSubmitResult<TField> {
    return {
      ok: false,
      fieldErrors: result.fieldErrors,
      message:
        result.nonFieldError ?? safeActionError(result.status, action),
    };
  }

  async function saveNewQuestion(values: {
    prompt: string;
    points: number;
  }): Promise<EditorSubmitResult<QuestionInputField>> {
    const controller = beginRequest();
    if (!controller) {
      return { ok: false, fieldErrors: {}, message: "A save is already in progress." };
    }
    try {
      const nextPosition =
        Math.max(0, ...assessment.questions.map((item) => item.position)) + 1;
      const result = await createQuestion(
        assessment.id,
        { ...values, position: nextPosition },
        controller.signal,
      );
      if (!result.ok) return failedSubmit(result, "question");
      const reloaded = await reloadSavedAssessment(
        controller,
        "Question added.",
      );
      return reloaded
        ? { ok: true, fieldErrors: {}, message: null }
        : {
            ok: false,
            fieldErrors: {},
            message:
              "The question may have been saved, but the latest draft could not be reloaded.",
          };
    } catch (reason: unknown) {
      if (reason instanceof DOMException && reason.name === "AbortError") {
        return { ok: false, fieldErrors: {}, message: null };
      }
      return {
        ok: false,
        fieldErrors: {},
        message: safeActionError(0, "question"),
      };
    } finally {
      endRequest(controller);
    }
  }

  async function saveQuestion(
    questionId: number,
    values: { prompt: string; points: number },
  ): Promise<EditorSubmitResult<QuestionInputField>> {
    const controller = beginRequest();
    if (!controller) {
      return { ok: false, fieldErrors: {}, message: "A save is already in progress." };
    }
    try {
      const result = await updateQuestion(
        assessment.id,
        questionId,
        values,
        controller.signal,
      );
      if (!result.ok) return failedSubmit(result, "question");
      const reloaded = await reloadSavedAssessment(
        controller,
        "Question updated.",
      );
      return reloaded
        ? { ok: true, fieldErrors: {}, message: null }
        : {
            ok: false,
            fieldErrors: {},
            message:
              "The question may have been saved, but the latest draft could not be reloaded.",
          };
    } catch (reason: unknown) {
      if (reason instanceof DOMException && reason.name === "AbortError") {
        return { ok: false, fieldErrors: {}, message: null };
      }
      return {
        ok: false,
        fieldErrors: {},
        message: safeActionError(0, "question"),
      };
    } finally {
      endRequest(controller);
    }
  }

  async function saveNewChoice(
    questionId: number,
    text: string,
  ): Promise<EditorSubmitResult<ChoiceInputField>> {
    const question = assessment.questions.find((item) => item.id === questionId);
    if (!question) {
      return {
        ok: false,
        fieldErrors: {},
        message: "This question is unavailable. Reload the draft and try again.",
      };
    }
    const controller = beginRequest();
    if (!controller) {
      return { ok: false, fieldErrors: {}, message: "A save is already in progress." };
    }
    try {
      const nextPosition =
        Math.max(0, ...question.choices.map((item) => item.position)) + 1;
      const result = await createChoice(
        assessment.id,
        question.id,
        { text, position: nextPosition, is_correct: false },
        controller.signal,
      );
      if (!result.ok) return failedSubmit(result, "choice");
      const reloaded = await reloadSavedAssessment(
        controller,
        "Answer choice added.",
      );
      return reloaded
        ? { ok: true, fieldErrors: {}, message: null }
        : {
            ok: false,
            fieldErrors: {},
            message:
              "The choice may have been saved, but the latest draft could not be reloaded.",
          };
    } catch (reason: unknown) {
      if (reason instanceof DOMException && reason.name === "AbortError") {
        return { ok: false, fieldErrors: {}, message: null };
      }
      return {
        ok: false,
        fieldErrors: {},
        message: safeActionError(0, "choice"),
      };
    } finally {
      endRequest(controller);
    }
  }

  async function saveChoice(
    questionId: number,
    choiceId: number,
    text: string,
  ): Promise<EditorSubmitResult<ChoiceInputField>> {
    const controller = beginRequest();
    if (!controller) {
      return { ok: false, fieldErrors: {}, message: "A save is already in progress." };
    }
    try {
      const result = await updateChoiceText(
        assessment.id,
        questionId,
        choiceId,
        { text },
        controller.signal,
      );
      if (!result.ok) return failedSubmit(result, "choice");
      const reloaded = await reloadSavedAssessment(
        controller,
        "Answer choice updated.",
      );
      return reloaded
        ? { ok: true, fieldErrors: {}, message: null }
        : {
            ok: false,
            fieldErrors: {},
            message:
              "The choice may have been saved, but the latest draft could not be reloaded.",
          };
    } catch (reason: unknown) {
      if (reason instanceof DOMException && reason.name === "AbortError") {
        return { ok: false, fieldErrors: {}, message: null };
      }
      return {
        ok: false,
        fieldErrors: {},
        message: safeActionError(0, "choice"),
      };
    } finally {
      endRequest(controller);
    }
  }

  async function setCorrectChoice(questionId: number, selected: ChoiceRecord) {
    const question = assessment.questions.find((item) => item.id === questionId);
    if (!question || selected.is_correct) return;
    const controller = beginRequest();
    if (!controller) return;
    setActiveEditor(null);
    setValidationReport(null);
    setValidationError(null);

    let completed = false;
    try {
      const currentCorrect = question.choices.find((item) => item.is_correct);
      if (currentCorrect && currentCorrect.id !== selected.id) {
        const unset = await updateChoiceCorrectness(
          assessment.id,
          question.id,
          currentCorrect.id,
          { is_correct: false },
          controller.signal,
        );
        if (!unset.ok) throw new Error("correct-choice-update-failed");
      }

      const set = await updateChoiceCorrectness(
        assessment.id,
        question.id,
        selected.id,
        { is_correct: true },
        controller.signal,
      );
      if (!set.ok) throw new Error("correct-choice-update-failed");

      completed = await reloadSavedAssessment(
        controller,
        "Correct answer updated.",
      );
    } catch (reason: unknown) {
      if (
        controller.signal.aborted ||
        (reason instanceof DOMException && reason.name === "AbortError")
      ) {
        return;
      }
      try {
        const refreshed = await loadAssessment(assessment.id, controller.signal);
        if (refreshed.ok && refreshed.data.status === "DRAFT") {
          onAssessmentChanged(refreshed.data);
        }
      } catch {
        // The safe message below covers both the update and recovery reload.
      }
      if (mountedRef.current && !controller.signal.aborted) {
        setSuccessMessage(null);
        setActionError(
          "The correct-answer update did not complete. The latest available choices were reloaded when possible. Please try again.",
        );
      }
    } finally {
      if (!completed && mountedRef.current) setSuccessMessage(null);
      endRequest(controller);
    }
  }

  async function checkStructure() {
    const controller = beginRequest();
    if (!controller) return;
    setValidationError(null);
    try {
      const result = await validateAssessmentStructure(
        assessment.id,
        controller.signal,
      );
      if (!mountedRef.current || controller.signal.aborted) return;
      if (result.ok) {
        setValidationReport(result.data);
      } else {
        setValidationReport(null);
        setValidationError(structureError(result.status));
      }
    } catch (reason: unknown) {
      if (
        controller.signal.aborted ||
        (reason instanceof DOMException && reason.name === "AbortError")
      ) {
        return;
      }
      if (mountedRef.current) {
        setValidationReport(null);
        setValidationError(structureError(0));
      }
    } finally {
      endRequest(controller);
    }
  }

  return (
    <div className="grid gap-6">
      <section className="rounded-2xl border border-sky-100 bg-white p-5 shadow-[0_18px_42px_-34px_rgba(15,23,42,0.35)] sm:p-7">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold text-slate-950">
              Assessment questions
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
              Build the saved MCQ content for this draft. Questions and choices
              stay in their server-provided order.
            </p>
          </div>
          {activeEditor?.kind !== "new-question" ? (
            <Button
              type="button"
              size="lg"
              disabled={isPending || activeEditor !== null}
              onClick={() => setActiveEditor({ kind: "new-question" })}
              className="h-11 shrink-0 rounded-xl bg-sky-900 px-4 text-white hover:bg-sky-800"
            >
              <ListPlus aria-hidden="true" className="size-4" />
              Add question
            </Button>
          ) : null}
        </div>

        {successMessage ? (
          <div
            role="status"
            aria-live="polite"
            className="mt-5 flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900"
          >
            <CircleCheck aria-hidden="true" className="size-5 shrink-0" />
            {successMessage}
          </div>
        ) : null}

        {actionError ? (
          <div
            role="alert"
            aria-live="assertive"
            className="mt-5 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-900"
          >
            <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
            <p>{actionError}</p>
          </div>
        ) : null}

        {isPending ? (
          <p className="sr-only" role="status" aria-live="polite">
            <LoaderCircle aria-hidden="true" /> Saving assessment content.
          </p>
        ) : null}

        <div className="mt-6 grid gap-5">
          {activeEditor?.kind === "new-question" ? (
            <NewQuestionEditor
              isPending={isPending}
              onCancel={() => setActiveEditor(null)}
              onSave={saveNewQuestion}
            />
          ) : null}

          {assessment.questions.length === 0 &&
          activeEditor?.kind !== "new-question" ? (
            <div className="rounded-2xl border border-dashed border-sky-200 bg-sky-50/60 px-5 py-10 text-center">
              <p className="font-semibold text-slate-950">
                No questions saved yet.
              </p>
              <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-slate-600">
                Add the first MCQ question, then save its answer choices.
              </p>
            </div>
          ) : null}

          {assessment.questions.map((question) => (
            <AssessmentQuestionEditor
              key={question.id}
              question={question}
              activeEditor={activeEditor}
              isPending={isPending}
              structureIssues={
                validationReport?.errors.filter(
                  (issue) =>
                    issue.question_id === question.id ||
                    (issue.question_id === undefined &&
                      issue.question_position === question.position),
                ) ?? []
              }
              onStartEditQuestion={() =>
                setActiveEditor({ kind: "question", questionId: question.id })
              }
              onStartAddChoice={() =>
                setActiveEditor({ kind: "new-choice", questionId: question.id })
              }
              onStartEditChoice={(choiceId) =>
                setActiveEditor({
                  kind: "choice",
                  questionId: question.id,
                  choiceId,
                })
              }
              onCancelEditor={() => setActiveEditor(null)}
              onSaveQuestion={(values) => saveQuestion(question.id, values)}
              onAddChoice={(text) => saveNewChoice(question.id, text)}
              onSaveChoice={(choiceId, text) =>
                saveChoice(question.id, choiceId, text)
              }
              onSetCorrect={(choice) =>
                void setCorrectChoice(question.id, choice)
              }
            />
          ))}
        </div>
      </section>

      <AssessmentStructureValidation
        report={validationReport}
        error={validationError}
        isPending={isPending}
        onCheck={() => void checkStructure()}
      />
    </div>
  );
}
