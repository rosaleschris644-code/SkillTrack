"use client";

import { Check, Circle, CircleAlert, LoaderCircle } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { StudentIntegrityDisclosure } from "@/components/assessments/assessment-integrity";

import { Button } from "@/components/ui/button";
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
import {
  loadAssignedAssessmentResult,
  loadStudentAssessmentDraft,
  saveStudentAssessmentDraft,
  submitAssignedAssessment,
} from "@/lib/assessments/client";
import type {
  AssignmentTimerGateErrorCode,
  StudentAssessmentDetail,
  StudentDeliveryApiError,
  StudentDraftAnswer,
  SubmissionAnswerInput,
  StudentSubmissionResponse,
} from "@/lib/assessments/types";

const AUTOSAVE_DELAY_MS = 750;

type DraftStatus =
  | "loading"
  | "saving"
  | "saved"
  | "not-saved"
  | "conflict";

type DraftRetry = "load" | "save" | "conflict" | null;
type ResultRecoveryStatus = "idle" | "loading" | "failed";
type AnswerValue = number | string | string[];

function submitError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "Assigned assessments are available only to students.";
  }
  if (status === 404) {
    return "This assessment is no longer available.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not submit your answers. Please try again.";
}

// Backend question ids are internal database keys. Map them to the visible
// backend-provided question positions, and silently drop any id this
// assessment doesn't recognize rather than showing a raw id or guessing.
function positionsForQuestionIds(
  questionIds: number[] | undefined,
  assessment: StudentAssessmentDetail,
): number[] {
  if (!questionIds || questionIds.length === 0) {
    return [];
  }
  const positionById = new Map(
    assessment.questions.map((question) => [question.id, question.position]),
  );
  const positions: number[] = [];
  for (const id of questionIds) {
    const position = positionById.get(id);
    if (position !== undefined) {
      positions.push(position);
    }
  }
  return positions.sort((a, b) => a - b);
}

function invalidatedAnswersMessage(positions: number[]): string {
  if (positions.length === 0) {
    return "This assessment changed, or one of your answers is no longer valid. Reopen the assessment and try again.";
  }
  if (positions.length === 1) {
    return `This assessment changed, or your answer to question ${positions[0]} is no longer valid. Reopen the assessment and try again.`;
  }
  return `This assessment changed, or your answers to questions ${positions.join(
    ", ",
  )} are no longer valid. Reopen the assessment and try again.`;
}

const REOPEN_ASSESSMENT_MESSAGE =
  "This assessment may have changed. Reopen it and try again.";

type SchedulingDenial =
  | "deadline-passed"
  | "not-open"
  | "not-started"
  | "expired";

const SCHEDULING_DENIAL_MESSAGES: Record<SchedulingDenial, string> = {
  "deadline-passed":
    "The deadline has passed. Your answers were not submitted.",
  "not-open":
    "This assessment is not available yet. Your answers were not submitted.",
  "not-started":
    "This assessment has not started. Your answers were not submitted.",
  expired: "The time limit has expired. Your answers were not submitted.",
};

interface StudentAssessmentTakeFormProps {
  assignmentId: number;
  assessment: StudentAssessmentDetail;
  onSubmitted: (result: StudentSubmissionResponse) => void;
  onResultWithheld?: (gradingPending?: boolean) => void;
  countdown?: ReactNode;
  onTimerGate?: (code: AssignmentTimerGateErrorCode) => void;
}

export function StudentAssessmentTakeForm({
  assignmentId,
  assessment,
  onSubmitted,
  onResultWithheld,
  onTimerGate,
  countdown,
}: StudentAssessmentTakeFormProps) {
  const [answers, setAnswers] = useState<Record<number, AnswerValue>>({});
  const [incompleteQuestions, setIncompleteQuestions] = useState<
    number[] | null
  >(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [schedulingDenial, setSchedulingDenial] =
    useState<SchedulingDenial | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submissionResolved, setSubmissionResolved] = useState(false);
  const [draftStatus, setDraftStatus] = useState<DraftStatus>("loading");
  const [draftRetry, setDraftRetry] = useState<DraftRetry>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [draftReady, setDraftReady] = useState(false);
  const [draftLoadVersion, setDraftLoadVersion] = useState(0);
  const [draftSaveVersion, setDraftSaveVersion] = useState(0);
  const [resultRecoveryStatus, setResultRecoveryStatus] =
    useState<ResultRecoveryStatus>("idle");
  const [conflictConfirmationOpen, setConflictConfirmationOpen] =
    useState(false);
  const pendingRef = useRef(false);
  const errorRef = useRef<HTMLDivElement>(null);
  const answersRef = useRef<Record<number, AnswerValue>>({});
  const dirtyQuestionIdsRef = useRef(new Set<number>());
  const revisionRef = useRef(0);
  const localVersionRef = useRef(0);
  const savedVersionRef = useRef(0);
  const draftLoadGenerationRef = useRef(0);
  const draftLoadModeRef = useRef<"merge" | "replace">("merge");
  const draftReplaceVersionRef = useRef<number | null>(null);
  const draftSaveControllerRef = useRef<AbortController | null>(null);
  const draftSavePromiseRef = useRef<Promise<void> | null>(null);
  const draftSaveInFlightRef = useRef(false);
  const draftSaveQueuedRef = useRef(false);
  const draftStoppedRef = useRef(false);
  const draftSchedulingDenialRef = useRef<SchedulingDenial | null>(null);
  const submissionResolvedRef = useRef(false);
  const resultRecoveryPendingRef = useRef(false);
  const resultRecoveryControllerRef = useRef<AbortController | null>(null);
  const autosavePausedRef = useRef(false);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);
  const onSubmittedRef = useRef(onSubmitted);
  const onResultWithheldRef = useRef(onResultWithheld);
  const onTimerGateRef = useRef(onTimerGate);
  const canRecordIntegrity = useCallback(() => !pendingRef.current && !submissionResolvedRef.current
    && !draftStoppedRef.current && !autosavePausedRef.current, []);

  useEffect(() => {
    onSubmittedRef.current = onSubmitted;
  }, [onSubmitted]);

  useEffect(() => {
    onResultWithheldRef.current = onResultWithheld;
  }, [onResultWithheld]);

  useEffect(() => {
    onTimerGateRef.current = onTimerGate;
  }, [onTimerGate]);

  const stopForTimerGate = useCallback((code: AssignmentTimerGateErrorCode) => {
    draftStoppedRef.current = true;
    autosavePausedRef.current = true;
    draftSchedulingDenialRef.current =
      code === "assignment.not_open"
        ? "not-open"
        : code === "assignment.deadline_passed"
          ? "deadline-passed"
          : code === "assignment.not_started"
            ? "not-started"
            : "expired";
    setSchedulingDenial(draftSchedulingDenialRef.current);
    setDraftStatus("not-saved");
    setDraftRetry(null);
    onTimerGateRef.current?.(code);
  }, []);

  const markSubmissionResolved = useCallback(() => {
    submissionResolvedRef.current = true;
    setSubmissionResolved(true);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (debounceTimerRef.current !== null) {
        clearTimeout(debounceTimerRef.current);
      }
      draftSaveControllerRef.current?.abort();
      resultRecoveryControllerRef.current?.abort();
    };
  }, []);

  const recoverSubmittedResult = useCallback(
    async (signal: AbortSignal) => {
      if (resultRecoveryPendingRef.current) {
        return;
      }
      resultRecoveryPendingRef.current = true;
      setResultRecoveryStatus("loading");
      try {
        const existing = await loadAssignedAssessmentResult(
          assignmentId,
          signal,
        );
        if (signal.aborted || !mountedRef.current) {
          return;
        }
        if (existing.ok) {
          onSubmittedRef.current(existing.data);
          return;
        }
        if (
          existing.status === 409 &&
          (existing.error?.code === "result.not_released" ||
            existing.error?.code === "result.grading_pending")
        ) {
          draftStoppedRef.current = true;
          autosavePausedRef.current = true;
          setDraftRetry(null);
          setResultRecoveryStatus("idle");
          onResultWithheldRef.current?.(
            existing.error.code === "result.grading_pending",
          );
          return;
        }
        setResultRecoveryStatus("failed");
      } catch (reason: unknown) {
        if (
          signal.aborted ||
          (reason instanceof DOMException && reason.name === "AbortError") ||
          !mountedRef.current
        ) {
          return;
        }
        setResultRecoveryStatus("failed");
      } finally {
        resultRecoveryPendingRef.current = false;
      }
    },
    [assignmentId],
  );

  const recoverAlreadySubmitted = useCallback(
    async (signal: AbortSignal) => {
      draftStoppedRef.current = true;
      autosavePausedRef.current = true;
      markSubmissionResolved();
      setDraftStatus("not-saved");
      setDraftRetry(null);
      await recoverSubmittedResult(signal);
    },
    [markSubmissionResolved, recoverSubmittedResult],
  );

  useEffect(() => {
    const controller = new AbortController();
    const generation = draftLoadGenerationRef.current + 1;
    draftLoadGenerationRef.current = generation;
    const mode = draftLoadModeRef.current;

    void loadStudentAssessmentDraft(assignmentId, controller.signal)
      .then(async (result) => {
        if (
          controller.signal.aborted ||
          !mountedRef.current ||
          draftLoadGenerationRef.current !== generation
        ) {
          return;
        }

        if (!result.ok) {
          draftStoppedRef.current =
            (result.status === 403 &&
              (result.error?.code === "assignment.not_open" ||
                result.error?.code === "assignment.deadline_passed" ||
                result.error?.code === "assignment.not_started" ||
                result.error?.code === "assignment.expired")) ||
            (result.status === 409 &&
              result.error?.code === "submission.already_submitted");
          if (
            result.status === 403 &&
            result.error?.code === "assignment.not_open"
          ) {
            draftSchedulingDenialRef.current = "not-open";
          } else if (
            result.status === 403 &&
            result.error?.code === "assignment.deadline_passed"
          ) {
            draftSchedulingDenialRef.current = "deadline-passed";
          } else if (
            result.status === 403 &&
            result.error?.code === "assignment.not_started"
          ) {
            draftSchedulingDenialRef.current = "not-started";
          } else if (
            result.status === 403 &&
            result.error?.code === "assignment.expired"
          ) {
            draftSchedulingDenialRef.current = "expired";
          }
          if (result.status === 403 && result.error &&
            (result.error.code === "assignment.not_open" || result.error.code === "assignment.deadline_passed" || result.error.code === "assignment.not_started" || result.error.code === "assignment.expired")) {
            onTimerGateRef.current?.(result.error.code);
          }
          setDraftStatus("not-saved");
          setDraftRetry(draftStoppedRef.current ? null : "load");
          if (
            result.status === 409 &&
            result.error?.code === "submission.already_submitted"
          ) {
            await recoverAlreadySubmitted(controller.signal);
          } else if (mode === "replace" && !draftStoppedRef.current) {
            draftLoadModeRef.current = "merge";
            draftReplaceVersionRef.current = null;
            draftStoppedRef.current = true;
            setDraftStatus("conflict");
            setDraftRetry("conflict");
          }
          return;
        }

        const questionsById = new Map(
          assessment.questions.map((question) => [question.id, question]),
        );
        const recovered: Record<number, AnswerValue> = {};
        for (const answer of result.data.answers) {
          const question = questionsById.get(answer.question_id);
          if (!question) continue;
          if (
            "choice_id" in answer &&
            question.choices.some((choice) => choice.id === answer.choice_id)
          ) {
            recovered[answer.question_id] = answer.choice_id;
          } else if (
            "text_response" in answer &&
            (question.question_type === "SHORT_ANSWER" ||
              question.question_type === "ESSAY")
          ) {
            recovered[answer.question_id] = answer.text_response;
          } else if (
            "enumeration_response" in answer &&
            question.question_type === "ENUMERATION" &&
            answer.enumeration_response.length === question.response_item_count
          ) {
            recovered[answer.question_id] = answer.enumeration_response;
          }
        }

        if (
          mode === "replace" &&
          draftReplaceVersionRef.current !== localVersionRef.current
        ) {
          draftLoadModeRef.current = "merge";
          draftReplaceVersionRef.current = null;
          draftStoppedRef.current = true;
          setDraftStatus("conflict");
          setDraftRetry("conflict");
          setDraftReady(false);
          return;
        }

        revisionRef.current = result.data.revision;
        setLastSavedAt(result.data.updated_at);

        if (mode === "replace") {
          dirtyQuestionIdsRef.current.clear();
          answersRef.current = recovered;
          setAnswers(recovered);
          localVersionRef.current += 1;
          savedVersionRef.current = localVersionRef.current;
        } else {
          const merged = { ...answersRef.current };
          for (const [questionIdText, value] of Object.entries(recovered)) {
            const questionId = Number(questionIdText);
            if (!dirtyQuestionIdsRef.current.has(questionId)) {
              merged[questionId] = value;
            }
          }
          answersRef.current = merged;
          setAnswers(merged);
        }

        draftStoppedRef.current = false;
        draftSchedulingDenialRef.current = null;
        draftLoadModeRef.current = "merge";
        draftReplaceVersionRef.current = null;
        setDraftReady(true);
        setDraftRetry(null);
        if (localVersionRef.current > savedVersionRef.current) {
          setDraftStatus("saving");
          setDraftSaveVersion((value) => value + 1);
        } else {
          setDraftStatus("saved");
        }
      })
      .catch((reason: unknown) => {
        if (
          controller.signal.aborted ||
          (reason instanceof DOMException && reason.name === "AbortError") ||
          !mountedRef.current ||
          draftLoadGenerationRef.current !== generation
        ) {
          return;
        }
        if (mode === "replace") {
          draftLoadModeRef.current = "merge";
          draftReplaceVersionRef.current = null;
          draftStoppedRef.current = true;
          setDraftStatus("conflict");
          setDraftRetry("conflict");
          return;
        }
        setDraftStatus("not-saved");
        setDraftRetry("load");
      });

    return () => controller.abort();
  }, [
    assignmentId,
    assessment.questions,
    draftLoadVersion,
    recoverAlreadySubmitted,
    stopForTimerGate,
  ]);

  useEffect(() => {
    if (
      !draftReady ||
      draftStoppedRef.current ||
      autosavePausedRef.current ||
      isSubmitting ||
      localVersionRef.current <= savedVersionRef.current
    ) {
      return;
    }

    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      if (draftSaveInFlightRef.current) {
        draftSaveQueuedRef.current = true;
        return;
      }

      const savedLocalVersion = localVersionRef.current;
      const snapshot = assessment.questions.flatMap<StudentDraftAnswer>(
        (question): StudentDraftAnswer[] => {
          const value = answersRef.current[question.id];
          if (value === undefined) return [];
          if (
            (question.question_type === "SHORT_ANSWER" ||
              question.question_type === "ESSAY") &&
            typeof value === "string"
          ) {
            return [{ question_id: question.id, text_response: value }];
          }
          if (question.question_type === "ENUMERATION" && Array.isArray(value)) {
            return [{ question_id: question.id, enumeration_response: value }];
          }
          return typeof value === "number"
            ? [{ question_id: question.id, choice_id: value }]
            : [];
        },
      );
      const controller = new AbortController();
      draftSaveControllerRef.current = controller;
      draftSaveInFlightRef.current = true;
      setDraftStatus("saving");
      setDraftRetry(null);

      const savePromise = (async () => {
        try {
          const result = await saveStudentAssessmentDraft(
            assignmentId,
            { revision: revisionRef.current, answers: snapshot },
            controller.signal,
          );
          if (controller.signal.aborted || !mountedRef.current) {
            return;
          }
          if (result.ok) {
            revisionRef.current = result.data.revision;
            savedVersionRef.current = savedLocalVersion;
            setLastSavedAt(result.data.updated_at);
            if (localVersionRef.current === savedLocalVersion) {
              setDraftStatus("saved");
            } else {
              setDraftStatus("saving");
              draftSaveQueuedRef.current = true;
            }
            return;
          }

          if (
            result.status === 409 &&
            result.error?.code === "draft.version_conflict"
          ) {
            draftStoppedRef.current = true;
            setDraftReady(false);
            setDraftStatus("conflict");
            setDraftRetry("conflict");
            return;
          }
          if (
            result.status === 403 &&
            (result.error?.code === "assignment.not_open" ||
              result.error?.code === "assignment.deadline_passed" ||
              result.error?.code === "assignment.not_started" ||
              result.error?.code === "assignment.expired")
          ) {
            stopForTimerGate(result.error.code);
            return;
          }
          if (
            result.status === 409 &&
            result.error?.code === "submission.already_submitted"
          ) {
            await recoverAlreadySubmitted(controller.signal);
            return;
          }
          setDraftStatus("not-saved");
          setDraftRetry("save");
        } catch (reason: unknown) {
          if (
            controller.signal.aborted ||
            (reason instanceof DOMException && reason.name === "AbortError") ||
            !mountedRef.current
          ) {
            return;
          }
          setDraftStatus("not-saved");
          setDraftRetry("save");
        } finally {
          draftSaveInFlightRef.current = false;
          draftSaveControllerRef.current = null;
          draftSavePromiseRef.current = null;
          if (
            draftSaveQueuedRef.current &&
            !draftStoppedRef.current &&
            !autosavePausedRef.current &&
            mountedRef.current
          ) {
            draftSaveQueuedRef.current = false;
            setDraftSaveVersion((value) => value + 1);
          }
        }
      })();
      draftSavePromiseRef.current = savePromise;
    }, AUTOSAVE_DELAY_MS);

    return () => {
      if (debounceTimerRef.current !== null) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [
    assignmentId,
    assessment.questions,
    draftReady,
    draftSaveVersion,
    isSubmitting,
    recoverAlreadySubmitted,
    stopForTimerGate,
  ]);

  useEffect(() => {
    if (
      (incompleteQuestions || failure || schedulingDenial) &&
      errorRef.current
    ) {
      errorRef.current.focus();
    }
  }, [incompleteQuestions, failure, schedulingDenial]);

  const answeredQuestionIds = new Set(assessment.questions.filter((question) => {
    const value = answers[question.id];
    if (
      question.question_type === "SHORT_ANSWER" ||
      question.question_type === "ESSAY"
    ) {
      return typeof value === "string" && value.trim().length > 0;
    }
    if (question.question_type === "ENUMERATION") {
      return Array.isArray(value) && value.some((item) => item.trim().length > 0);
    }
    return typeof value === "number";
  }).map((question) => question.id));
  const answeredCount = answeredQuestionIds.size;
  const totalQuestions = assessment.questions.length;
  const isComplete = assessment.questions.every((question) => {
    if (
      question.question_type === "SHORT_ANSWER" ||
      question.question_type === "ENUMERATION" ||
      question.question_type === "ESSAY"
    ) {
      return true;
    }
    return typeof answers[question.id] === "number";
  });

  function updateAnswer(
    questionId: number,
    questionPosition: number,
    value: AnswerValue | undefined,
  ) {
    if (pendingRef.current || submissionResolvedRef.current || schedulingDenial !== null) return;
    const next = { ...answersRef.current };
    if (value === undefined) delete next[questionId];
    else next[questionId] = value;
    dirtyQuestionIdsRef.current.add(questionId);
    localVersionRef.current += 1;
    answersRef.current = next;
    setAnswers(next);
    if (!draftStoppedRef.current) {
      setDraftStatus("saving");
      setDraftRetry(null);
      setDraftSaveVersion((value) => value + 1);
    }
    setFailure(null);
    setIncompleteQuestions((current) => {
      if (!current) {
        return current;
      }
      const next = current.filter((position) => position !== questionPosition);
      return next.length > 0 ? next : null;
    });
  }

  function activateChoice(questionId: number, position: number, choiceId: number) {
    updateAnswer(questionId, position, answersRef.current[questionId] === choiceId ? undefined : choiceId);
  }

  async function handleSubmitFailure(
    error: StudentDeliveryApiError | null,
    status: number,
    signal: AbortSignal,
  ) {
    if (
      status === 403 &&
      (error?.code === "assignment.deadline_passed" ||
        error?.code === "assignment.not_open" ||
        error?.code === "assignment.not_started" ||
        error?.code === "assignment.expired")
    ) {
      const denial =
        error.code === "assignment.not_open"
          ? "not-open"
          : error.code === "assignment.deadline_passed"
            ? "deadline-passed"
            : error.code === "assignment.not_started"
              ? "not-started"
              : "expired";
      draftStoppedRef.current = true;
      autosavePausedRef.current = true;
      draftSchedulingDenialRef.current = denial;
      setSchedulingDenial(denial);
      onTimerGateRef.current?.(error.code);
      return;
    }

    if (error?.code === "submission.already_submitted") {
      await recoverAlreadySubmitted(signal);
      return;
    }

    if (error?.code === "answers.missing_questions") {
      const mappedPositions = positionsForQuestionIds(
        error.question_ids,
        assessment,
      );
      if (mappedPositions.length > 0) {
        setIncompleteQuestions(mappedPositions);
        return;
      }
      const localPositions = assessment.questions
        .filter((question) => answers[question.id] === undefined)
        .map((question) => question.position);
      if (localPositions.length > 0) {
        setIncompleteQuestions(localPositions);
        return;
      }
      setFailure(REOPEN_ASSESSMENT_MESSAGE);
      return;
    }

    if (
      error?.code === "answers.unknown_questions" ||
      error?.code === "answers.choice_question_mismatch"
    ) {
      setFailure(
        invalidatedAnswersMessage(
          positionsForQuestionIds(error.question_ids, assessment),
        ),
      );
      return;
    }

    if (
      error?.code === "answers.duplicate_questions" ||
      error?.code === "answers.malformed_entry"
    ) {
      setFailure(
        "We could not process your answers. Please retry, or reopen the assessment.",
      );
      return;
    }

    setFailure(submitError(status));
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (pendingRef.current || schedulingDenial !== null) {
      return;
    }

    const submissionAnswers: SubmissionAnswerInput[] = [];
    const unanswered: number[] = [];
    for (const question of assessment.questions) {
      const value = answersRef.current[question.id];
      if (
        (question.question_type === "MCQ" || question.question_type === "TRUE_FALSE") &&
        typeof value !== "number"
      ) {
        unanswered.push(question.position);
      } else if (
        question.question_type === "SHORT_ANSWER" ||
        question.question_type === "ESSAY"
      ) {
        submissionAnswers.push({
          question_id: question.id,
          text_response: typeof value === "string" ? value : "",
        });
      } else if (question.question_type === "ENUMERATION") {
        submissionAnswers.push({
          question_id: question.id,
          enumeration_response: Array.isArray(value)
            ? value
            : Array.from(
                { length: question.response_item_count ?? 1 },
                () => "",
              ),
        });
      } else {
        submissionAnswers.push({
          question_id: question.id,
          choice_id: value as number,
        });
      }
    }
    if (unanswered.length > 0) {
      setIncompleteQuestions(unanswered);
      return;
    }
    setIncompleteQuestions(null);
    setFailure(null);

    pendingRef.current = true;
    autosavePausedRef.current = true;
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    setIsSubmitting(true);
    const controller = new AbortController();
    let keepAutosavePaused = false;
    try {
      if (draftSavePromiseRef.current) {
        await draftSavePromiseRef.current;
      }
      if (submissionResolvedRef.current) {
        keepAutosavePaused = true;
        return;
      }
      if (draftSchedulingDenialRef.current) {
        keepAutosavePaused = true;
        setSchedulingDenial(draftSchedulingDenialRef.current);
        return;
      }
      const result = await submitAssignedAssessment(
        assignmentId,
        submissionAnswers,
        controller.signal,
      );
      if (result.ok) {
        keepAutosavePaused = true;
        markSubmissionResolved();
        onSubmitted(result.data);
        return;
      }
      keepAutosavePaused =
        (result.status === 403 &&
          (result.error?.code === "assignment.deadline_passed" ||
            result.error?.code === "assignment.not_open" ||
            result.error?.code === "assignment.not_started" ||
            result.error?.code === "assignment.expired")) ||
        (result.status === 409 &&
          result.error?.code === "submission.already_submitted");
      await handleSubmitFailure(result.error, result.status, controller.signal);
    } catch (reason: unknown) {
      if (reason instanceof DOMException && reason.name === "AbortError") {
        return;
      }
      setFailure(submitError(0));
    } finally {
      if (!keepAutosavePaused) {
        autosavePausedRef.current = false;
        if (localVersionRef.current > savedVersionRef.current) {
          setDraftSaveVersion((value) => value + 1);
        }
      }
      pendingRef.current = false;
      setIsSubmitting(false);
    }
  }

  function retryDraft() {
    if (draftRetry === "conflict") {
      setConflictConfirmationOpen(true);
      return;
    }
    if (draftRetry === "load") {
      draftLoadModeRef.current = "merge";
      draftStoppedRef.current = false;
      setDraftStatus("loading");
      setDraftRetry(null);
      setDraftReady(false);
      setDraftLoadVersion((value) => value + 1);
      return;
    }
    if (draftRetry === "save") {
      setDraftStatus("saving");
      setDraftRetry(null);
      setDraftSaveVersion((value) => value + 1);
    }
  }

  function confirmConflictReplacement() {
    draftLoadModeRef.current = "replace";
    draftReplaceVersionRef.current = localVersionRef.current;
    setConflictConfirmationOpen(false);
    setDraftStatus("loading");
    setDraftRetry(null);
    setDraftReady(false);
    setDraftLoadVersion((value) => value + 1);
  }

  function retrySubmittedResult() {
    if (resultRecoveryPendingRef.current) {
      return;
    }
    const controller = new AbortController();
    resultRecoveryControllerRef.current = controller;
    void recoverSubmittedResult(controller.signal);
  }

  const formRef = useRef<HTMLFormElement>(null);
  const toolsRef = useRef<HTMLDivElement>(null);
  const questionElements = useRef<Record<number, HTMLFieldSetElement | null>>({});
  useEffect(() => {
    const tools = toolsRef.current;
    const form = formRef.current;
    if (!tools || !form || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      form.style.setProperty("--assessment-tools-height", `${tools.offsetHeight + 12}px`);
    });
    observer.observe(tools);
    return () => observer.disconnect();
  }, []);

  function revealFocus(element: HTMLElement) {
    const tools = toolsRef.current;
    if (!tools || tools.contains(element)) return;
    const toolsBox = tools.getBoundingClientRect();
    if (toolsBox.height === 0 || toolsBox.top > 1) return;
    const top = element.getBoundingClientRect().top;
    if (top < toolsBox.bottom + 12) window.scrollBy(0, top - toolsBox.bottom - 12);
  }

  function goToQuestion(id: number) {
    const question = questionElements.current[id];
    if (!question) return;
    question.focus({ preventScroll: true });
    if (typeof question.scrollIntoView !== "function") return;
    question.scrollIntoView({ block: "start" });
    revealFocus(question);
  }

  const questionStatus = (id: number) => answeredQuestionIds.has(id) ? "Answered" : "Unanswered";

  return (
    <form ref={formRef} className="space-y-4 pb-8" onSubmit={(event) => void handleSubmit(event)}
      onFocus={(event) => { if (event.target instanceof HTMLElement) revealFocus(event.target); }} noValidate>
      <div ref={toolsRef} data-assessment-tools
        className="sticky top-0 z-10 grid gap-x-4 gap-y-2 rounded-xl border border-border bg-card p-3 shadow-sm sm:flex sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
          <div className="text-sm font-semibold text-foreground" role="status" aria-live="polite">
            {answeredCount} of {totalQuestions} answered
          </div>
          {countdown}
        </div>
        <div
          role={schedulingDenial === null && (draftStatus === "not-saved" || draftStatus === "conflict") ? "alert" : "status"}
          aria-live="polite"
          data-draft-status={draftStatus}
          data-saved-at={lastSavedAt ?? undefined}
          className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-muted-foreground"
        >
          <span>
            {draftStatus === "loading"
              ? "Loading saved answers..."
              : draftStatus === "saving"
                ? "Saving..."
                : draftStatus === "saved"
                  ? "Saved"
                  : draftStatus === "conflict"
                    ? "Draft changed elsewhere"
                    : "Not saved"}
          </span>
          {draftRetry ? (
            <Button type="button" variant="outline" size="sm" onClick={retryDraft} disabled={isSubmitting}>
              {draftRetry === "conflict" ? "Reload saved draft" : "Retry"}
            </Button>
          ) : null}
        </div>
        <label className="min-w-0 min-[1200px]:hidden">
          <span className="sr-only">Jump to question</span>
          <select value="" onChange={(event) => goToQuestion(Number(event.target.value))}
            className="min-h-11 w-full min-w-0 rounded-lg border border-input bg-card px-2 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:w-auto">
            <option value="" disabled>Jump to question</option>
            {assessment.questions.map((question) => (
              <option key={question.id} value={question.id}>
                Question {question.position} ({questionStatus(question.id)})
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span>{totalQuestions} {totalQuestions === 1 ? "question" : "questions"}</span>
        {assessment.duration_minutes !== null ? (
          <span>Duration: {assessment.duration_minutes} {assessment.duration_minutes === 1 ? "minute" : "minutes"}</span>
        ) : null}
      </div>
      <StudentIntegrityDisclosure assignmentId={assignmentId} canRecord={canRecordIntegrity}
        active={draftReady && !isSubmitting && !submissionResolved && schedulingDenial === null
          && resultRecoveryStatus === "idle" && assessment.status === "PUBLISHED"} />

      {resultRecoveryStatus === "loading" ? (
        <p role="status" aria-live="polite" className="mb-6 text-sm text-muted-foreground">
          Loading submitted result...
        </p>
      ) : resultRecoveryStatus === "failed" ? (
        <div
          role="alert"
          className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
        >
          <span>
            Your assessment was already submitted, but we could not load its
            result. Your answers on this page have not changed.
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={retrySubmittedResult}
          >
            Retry result
          </Button>
        </div>
      ) : null}

      <div className="grid min-w-0 items-start gap-4 min-[1200px]:grid-cols-[minmax(0,1fr)_17rem]">
        <nav aria-label="Question navigator"
          className="hidden rounded-xl border border-border bg-card p-4 min-[1200px]:sticky min-[1200px]:top-[var(--assessment-tools-height,8rem)] min-[1200px]:col-start-2 min-[1200px]:row-start-1 min-[1200px]:block min-[1200px]:max-h-[calc(100dvh-var(--assessment-tools-height,8rem)-1rem)] min-[1200px]:overflow-y-auto">
          <h2 className="text-sm font-semibold text-foreground">Questions</h2>
          <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1"><Check aria-hidden="true" className="size-3" /> Answered</span>
            <span className="inline-flex items-center gap-1"><Circle aria-hidden="true" className="size-3" /> Unanswered</span>
          </div>
          <div className="mt-3 grid grid-cols-4 gap-2">
            {assessment.questions.map((question) => {
              const answered = answeredQuestionIds.has(question.id);
              const Indicator = answered ? Check : Circle;
              return (
                <Button key={question.id} type="button" variant={answered ? "secondary" : "outline"} size="sm"
                  className="min-h-11 gap-1 px-1 tabular-nums"
                  aria-label={`Question ${question.position}: ${questionStatus(question.id)}`}
                  onClick={() => goToQuestion(question.id)}>
                  <Indicator aria-hidden="true" className="size-3" />{question.position}
                </Button>
              );
            })}
          </div>
        </nav>
        <div className="min-w-0 space-y-4 min-[1200px]:col-start-1 min-[1200px]:row-start-1">
          {assessment.questions.map((question) => (
            <fieldset
              key={question.id}
              ref={(element) => { questionElements.current[question.id] = element; }}
              tabIndex={-1}
              className="min-w-0 scroll-mt-[var(--assessment-tools-height,8rem)] rounded-xl border border-border bg-card p-4 focus-visible:outline-2 focus-visible:outline-ring sm:p-5"
            >
              <legend className="sr-only">Question {question.position}</legend>
              <div className="space-y-2 text-foreground">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs">
                  <p aria-hidden="true" className="font-semibold text-muted-foreground uppercase">Question {question.position}</p>
                  <span className="font-semibold text-primary">{{
                    MCQ: "Multiple Choice",
                    TRUE_FALSE: "True / False",
                    SHORT_ANSWER: "Short Answer",
                    ENUMERATION: "Enumeration",
                    ESSAY: "Essay",
                  }[question.question_type]}</span>
                  <span className="text-muted-foreground">({question.points} {question.points === 1 ? "point" : "points"})</span>
                </div>
                <h2 className="[overflow-wrap:anywhere] text-base leading-6 font-semibold">
                  {question.prompt}
                </h2>
              </div>
              <div className="mt-3 space-y-2">
                {question.question_type === "SHORT_ANSWER" ||
                question.question_type === "ESSAY" ? (
                  <label className="block text-sm font-medium text-foreground">
                    Your answer
                    <textarea
                      value={
                        typeof answers[question.id] === "string"
                          ? (answers[question.id] as string)
                          : ""
                      }
                      disabled={
                        isSubmitting || submissionResolved || schedulingDenial !== null
                      }
                      onChange={(event) =>
                        updateAnswer(
                          question.id,
                          question.position,
                          event.target.value,
                        )
                      }
                      className={`mt-2 w-full resize-y rounded-xl border border-input bg-transparent px-3 py-2.5 text-sm leading-6 outline-none focus-visible:border-sky-500 focus-visible:ring-3 focus-visible:ring-sky-500/20 disabled:cursor-not-allowed disabled:opacity-70 ${
                        question.question_type === "ESSAY" ? "min-h-48" : "min-h-24"
                      }`}
                    />
                  </label>
                ) : question.question_type === "ENUMERATION" ? (
                  Array.from(
                    { length: question.response_item_count ?? 1 },
                    (_, index) => {
                      const current = Array.isArray(answers[question.id])
                        ? (answers[question.id] as string[])
                        : [];
                      return (
                        <label
                          key={index}
                          className="block text-sm font-medium text-foreground"
                        >
                          Item {index + 1}
                          <input
                            type="text"
                            value={current[index] ?? ""}
                            disabled={
                              isSubmitting ||
                              submissionResolved ||
                              schedulingDenial !== null
                            }
                            onChange={(event) => {
                              const next = Array.from(
                                { length: question.response_item_count ?? 1 },
                                (_, itemIndex) => current[itemIndex] ?? "",
                              );
                              next[index] = event.target.value;
                              updateAnswer(
                                question.id,
                                question.position,
                                next,
                              );
                            }}
                            className="mt-2 h-11 w-full rounded-xl border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-sky-500 focus-visible:ring-3 focus-visible:ring-sky-500/20 disabled:cursor-not-allowed disabled:opacity-70"
                          />
                        </label>
                      );
                    },
                  )
                ) : <>
                  <p id={`choice-help-${question.id}`} className="text-xs text-muted-foreground">
                    Select one answer. Activate it again to clear it.
                  </p>
                  {question.choices.map((choice) => {
                    const isSelected = answers[question.id] === choice.id;
                    return (
                      <label
                        key={choice.id}
                        className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-sm transition ${
                          isSelected
                            ? "border-primary bg-accent font-semibold text-accent-foreground"
                            : "border-input bg-card text-card-foreground hover:bg-accent"
                        }`}
                      >
                        <input
                          type="radio"
                          name={`question-${question.id}`}
                          value={choice.id}
                          checked={isSelected}
                          disabled={
                            isSubmitting ||
                            submissionResolved ||
                            schedulingDenial !== null
                          }
                          readOnly
                          aria-describedby={`choice-help-${question.id}`}
                          onClick={() => activateChoice(question.id, question.position, choice.id)}
                          onKeyDown={(event) => {
                            if (event.key !== " ") return;
                            event.preventDefault();
                            if (!event.repeat) activateChoice(question.id, question.position, choice.id);
                          }}
                          onKeyUp={(event) => {
                            if (event.key === " ") event.preventDefault();
                          }}
                          className="size-4 shrink-0 accent-primary"
                        />
                        <span className="min-w-0 [overflow-wrap:anywhere]">{choice.text}</span>
                      </label>
                    );
                  })}
                </>}
              </div>
            </fieldset>
          ))}

        {incompleteQuestions ? (
          <div
            ref={errorRef}
            role="alert"
            tabIndex={-1}
            className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-amber-950 outline-none dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
          >
            <div className="flex items-start gap-3">
              <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
              <div>
                <h2 className="font-semibold">Answer every question</h2>
                <p className="mt-1 text-sm leading-6">
                  Question{incompleteQuestions.length === 1 ? "" : "s"}{" "}
                  {incompleteQuestions.join(", ")} still need
                  {incompleteQuestions.length === 1 ? "s" : ""} an answer before
                  you can submit.
                </p>
              </div>
            </div>
          </div>
        ) : null}

        {failure ? (
          <div
            ref={errorRef}
            role="alert"
            tabIndex={-1}
            className="mt-6 rounded-2xl border border-red-200 bg-red-50 p-5 text-red-900 outline-none dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200"
          >
            <div className="flex items-start gap-3">
              <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
              <p className="text-sm leading-6">{failure}</p>
            </div>
          </div>
        ) : null}

        {schedulingDenial ? (
          <div
            ref={errorRef}
            role="alert"
            tabIndex={-1}
            className="mt-6 rounded-2xl border border-red-200 bg-red-50 p-5 text-red-900 outline-none dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200"
          >
            <div className="flex items-start gap-3">
              <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
              <div>
                <h2 className="font-semibold">Submission rejected</h2>
                <p className="mt-1 text-sm leading-6">
                  {SCHEDULING_DENIAL_MESSAGES[schedulingDenial]}
                </p>
                <p className="mt-1 text-sm leading-6">
                  Your selected answers remain on this page, but they were not
                  submitted.
                </p>
              </div>
            </div>
          </div>
        ) : null}

        <Button
          type="submit"
          size="lg"
          disabled={
            !isComplete ||
            isSubmitting ||
            submissionResolved ||
            schedulingDenial !== null
          }
          className="mt-4 min-h-11 w-full rounded-xl sm:w-auto"
        >
          {isSubmitting ? (
            <>
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              Submitting
            </>
          ) : schedulingDenial ? (
            "Submission unavailable"
          ) : (
            "Submit assessment"
          )}
        </Button>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          Once submitted, your answers cannot be changed.
        </p>
        </div>
      </div>

      <Dialog
        open={conflictConfirmationOpen}
        onOpenChange={(open) => setConflictConfirmationOpen(open)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Replace your answers?</DialogTitle>
            <DialogDescription>
              Reloading the saved draft will replace your current answers and
              discard unsaved selections made on this page.
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <p className="text-sm leading-6 text-muted-foreground">
              Cancel to keep your current answers unchanged.
            </p>
          </DialogBody>
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>
              Cancel
            </DialogClose>
            <Button
              type="button"
              variant="destructive"
              onClick={confirmConflictReplacement}
            >
              Replace my answers
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
  );
}
