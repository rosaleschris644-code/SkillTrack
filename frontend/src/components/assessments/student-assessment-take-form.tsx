"use client";

import { CircleAlert, LoaderCircle } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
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
  onTimerGate?: (code: AssignmentTimerGateErrorCode) => void;
}

export function StudentAssessmentTakeForm({
  assignmentId,
  assessment,
  onSubmitted,
  onResultWithheld,
  onTimerGate,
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
          setAnswers((current) => {
            const merged = { ...current };
            for (const [questionIdText, choiceId] of Object.entries(recovered)) {
              const questionId = Number(questionIdText);
              if (!dirtyQuestionIdsRef.current.has(questionId)) {
                merged[questionId] = choiceId;
              }
            }
            answersRef.current = merged;
            return merged;
          });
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

  const answeredCount = assessment.questions.filter((question) => {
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
  }).length;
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

  function handleAnswerChange(
    questionId: number,
    questionPosition: number,
    choiceId: number,
  ) {
    if (pendingRef.current || schedulingDenial !== null) {
      return;
    }
    dirtyQuestionIdsRef.current.add(questionId);
    localVersionRef.current += 1;
    setAnswers((prev) => {
      const next = { ...prev, [questionId]: choiceId };
      answersRef.current = next;
      return next;
    });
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

  function handleTextAnswerChange(
    questionId: number,
    questionPosition: number,
    value: string | string[],
  ) {
    if (pendingRef.current || schedulingDenial !== null) return;
    dirtyQuestionIdsRef.current.add(questionId);
    localVersionRef.current += 1;
    setAnswers((current) => {
      const next = { ...current, [questionId]: value };
      answersRef.current = next;
      return next;
    });
    if (!draftStoppedRef.current) {
      setDraftStatus("saving");
      setDraftRetry(null);
      setDraftSaveVersion((version) => version + 1);
    }
    setFailure(null);
    setIncompleteQuestions((current) => {
      if (!current) return current;
      const next = current.filter((position) => position !== questionPosition);
      return next.length > 0 ? next : null;
    });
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

  const questionElements = useRef<Record<number, HTMLFieldSetElement | null>>({});
  function goToQuestion(id: number) {
    questionElements.current[id]?.focus();
  }

  return (
    <form className="pb-32" onSubmit={(event) => void handleSubmit(event)} noValidate>
      <StudentIntegrityDisclosure assignmentId={assignmentId} canRecord={canRecordIntegrity}
        active={draftReady && !isSubmitting && !submissionResolved && schedulingDenial === null
          && resultRecoveryStatus === "idle" && assessment.status === "PUBLISHED"} />
      <dl className="mb-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
        <div>
          <dt className="sr-only">Questions</dt>
          <dd>
            {totalQuestions} {totalQuestions === 1 ? "question" : "questions"}
          </dd>
        </div>
        {assessment.duration_minutes !== null ? (
          <div>
            <dt className="sr-only">Duration</dt>
            <dd>
              Duration: {assessment.duration_minutes} {assessment.duration_minutes === 1 ? "minute" : "minutes"}
            </dd>
          </div>
        ) : null}
      </dl>
      <div
        role="status"
        aria-live="polite"
        className="mb-6 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm font-semibold text-sky-900 dark:border-sky-900/50 dark:bg-sky-950/30 dark:text-sky-200"
      >
        {answeredCount} of {totalQuestions} answered
      </div>

      <div
        role={
          schedulingDenial !== null
            ? "status"
            : draftStatus === "not-saved" || draftStatus === "conflict"
              ? "alert"
              : "status"
        }
        aria-live="polite"
        data-draft-status={draftStatus}
        data-saved-at={lastSavedAt ?? undefined}
        className="mb-6 flex min-h-11 flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-sm text-slate-700 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-200"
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
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={retryDraft}
            disabled={isSubmitting}
          >
            {draftRetry === "conflict" ? "Reload saved draft" : "Retry"}
          </Button>
        ) : null}
      </div>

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

      <div className="space-y-6">
        {assessment.questions.map((question, index) => (
          <fieldset
            key={question.id}
            ref={(element) => { questionElements.current[question.id] = element; }}
            tabIndex={-1}
            className="min-w-0 scroll-mt-32 rounded-2xl border border-sky-100 bg-card p-5 focus-visible:outline-2 focus-visible:outline-sky-500 sm:p-6 dark:border-sky-900/40"
          >
            <legend className="sr-only">
              Question {question.position}
            </legend>
            <nav aria-label={`Navigation for question ${question.position}`} className="mb-3 flex flex-wrap items-center gap-3">
              <Button type="button" variant="outline" size="sm" disabled={index === 0}
                onClick={() => goToQuestion(assessment.questions[index - 1].id)}>Previous question</Button>
              <Button type="button" variant="outline" size="sm" disabled={index === assessment.questions.length - 1}
                onClick={() => goToQuestion(assessment.questions[index + 1].id)}>Next question</Button>
              <span className="text-xs text-muted-foreground">{(() => {
                const answer = answers[question.id];
                const answered = typeof answer === "number" || (typeof answer === "string" && answer.trim().length > 0)
                  || (Array.isArray(answer) && answer.some((item) => item.trim().length > 0));
                return answered ? "Answered" : "Unanswered";
              })()}</span>
            </nav>
            <div className="space-y-2 text-foreground">
              <p
                aria-hidden="true"
                className="text-xs font-semibold tracking-wide text-muted-foreground uppercase"
              >
                Question {question.position}
              </p>
              {question.question_type === "TRUE_FALSE" ? (
                <p className="text-xs font-semibold text-sky-800 dark:text-sky-300">
                  True / False
                </p>
              ) : question.question_type === "SHORT_ANSWER" ? (
                <p className="text-xs font-semibold text-sky-800 dark:text-sky-300">
                  Short Answer
                </p>
              ) : question.question_type === "ENUMERATION" ? (
                <p className="text-xs font-semibold text-sky-800 dark:text-sky-300">
                  Enumeration
                </p>
              ) : question.question_type === "ESSAY" ? (
                <p className="text-xs font-semibold text-sky-800 dark:text-sky-300">
                  Essay
                </p>
              ) : null}
              <h2 className="break-words text-base leading-7 font-semibold">
                {question.prompt}
              </h2>
              <p className="text-sm text-muted-foreground">
                ({question.points} {question.points === 1 ? "point" : "points"})
              </p>
            </div>
            <div className="mt-5 space-y-2">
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
                      handleTextAnswerChange(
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
                            handleTextAnswerChange(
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
              ) : question.choices.map((choice) => {
                const isSelected = answers[question.id] === choice.id;
                return (
                  <label
                    key={choice.id}
                    className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-sm transition ${
                      isSelected
                        ? "border-sky-400 bg-sky-50 font-semibold text-sky-950 dark:border-sky-500/60 dark:bg-sky-950/30 dark:text-sky-100"
                        : "border-slate-200 bg-white text-slate-800 hover:bg-slate-50 dark:border-input dark:bg-input/10 dark:text-foreground dark:hover:bg-input/30"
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
                      onChange={() =>
                        handleAnswerChange(
                          question.id,
                          question.position,
                          choice.id,
                        )
                      }
                      className="size-4 shrink-0 accent-sky-700"
                    />
                    <span className="min-w-0 break-words">{choice.text}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        ))}
      </div>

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
        className="mt-6 h-11 w-full rounded-xl bg-sky-900 px-5 text-sm font-semibold text-white hover:bg-sky-800 sm:w-auto dark:bg-sky-500 dark:text-sky-950 dark:hover:bg-sky-400"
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
