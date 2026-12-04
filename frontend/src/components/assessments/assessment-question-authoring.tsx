"use client";

import {
  CircleAlert,
  CircleCheck,
  ListPlus,
  LoaderCircle,
  RotateCw,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  AssessmentQuestionEditor,
  type ActiveContentEditor,
  type EditorSubmitResult,
  NewQuestionEditor,
  type SkillLoadState,
} from "@/components/assessments/assessment-question-editor";
import { QuestionBankSelectorDialog } from "@/components/assessments/question-bank-selector-dialog";
import { AssessmentStructureValidation } from "@/components/assessments/assessment-structure-validation";
import { Button } from "@/components/ui/button";
import {
  createChoice,
  createQuestion,
  deleteChoice,
  deleteQuestion,
  loadAssessment,
  updateChoiceCorrectness,
  updateChoicePosition,
  updateChoiceText,
  updateQuestion,
  updateQuestionPosition,
  validateAssessmentStructure,
  type AuthoringClientResult,
} from "@/lib/assessments/client";
import type { SkillRecord } from "@/lib/academics/types";
import type {
  AssessmentDetail,
  AssessmentValidationReport,
  ChoiceInputField,
  ChoiceRecord,
  QuestionInputField,
  QuestionRecord,
  QuestionType,
  RubricCriterionInput,
} from "@/lib/assessments/types";

interface AssessmentQuestionAuthoringProps {
  assessment: AssessmentDetail;
  availableSkills: SkillRecord[];
  skillLoadState: SkillLoadState;
  skillLoadError: string | null;
  onRetrySkillLoad: () => void;
  onAssessmentChanged?: (assessment: AssessmentDetail) => void;
  reloadAssessment?: (signal: AbortSignal) => Promise<AssessmentDetail | null>;
  onQuestionInserted?: (question: QuestionRecord) => void;
  onPublish: () => void;
  isPublishing: boolean;
  publishReport: AssessmentValidationReport | null;
  publishError: string | null;
}

type PendingOperation =
  | "save"
  | "correct-answer"
  | "structure"
  | "reload"
  | "remove-question"
  | "remove-choice"
  | "position-repair";

type PositionRecovery =
  | { kind: "questions" }
  | { kind: "choices"; questionId: number };

type RecoveryMessageSource = "generic" | "partial-removal" | "repair";

function recoveryTargetsMatch(
  left: PositionRecovery,
  right: PositionRecovery | null,
): boolean {
  if (!right) return false;
  if (left.kind === "questions") return right.kind === "questions";
  return right.kind === "choices" && left.questionId === right.questionId;
}

function recoveryTargetsAreEqual(
  left: PositionRecovery | null,
  right: PositionRecovery | null,
): boolean {
  if (!left || !right) return left === right;
  return recoveryTargetsMatch(left, right);
}

type RemovalTarget =
  | { kind: "question"; question: QuestionRecord }
  | {
      kind: "choice";
      question: QuestionRecord;
      choice: ChoiceRecord;
    };

function findPositionRecovery(
  assessment: AssessmentDetail,
): PositionRecovery | null {
  if (!positionsAreContiguous(assessment.questions)) {
    return { kind: "questions" };
  }
  const questionWithGap = assessment.questions.find(
    (question) => !positionsAreContiguous(question.choices),
  );
  return questionWithGap
    ? { kind: "choices", questionId: questionWithGap.id }
    : null;
}

function existingGapMessage(assessment: AssessmentDetail): string | null {
  if (!positionsAreContiguous(assessment.questions)) {
    return "Saved question positions have a gap. Retry position repair before removing another item.";
  }
  const questionWithGap = assessment.questions.find(
    (question) => !positionsAreContiguous(question.choices),
  );
  return questionWithGap
    ? `Saved choice positions for question ${questionWithGap.position} have a gap. Retry position repair before removing another item.`
    : null;
}

function orderedByPosition<T extends { id: number; position: number }>(
  items: T[],
): T[] {
  return [...items].sort(
    (left, right) => left.position - right.position || left.id - right.id,
  );
}

function positionsAreContiguous<T extends { position: number }>(
  items: T[],
): boolean {
  return [...items]
    .sort((left, right) => left.position - right.position)
    .every((item, index) => item.position === index + 1);
}

function hasSameAuthoringStructure(
  left: AssessmentDetail,
  right: AssessmentDetail,
): boolean {
  if (left.id !== right.id || left.questions.length !== right.questions.length) {
    return false;
  }

  const leftQuestions = [...left.questions].sort(
    (first, second) => first.id - second.id,
  );
  const rightQuestions = [...right.questions].sort(
    (first, second) => first.id - second.id,
  );

  return leftQuestions.every((question, questionIndex) => {
    const otherQuestion = rightQuestions[questionIndex];
    if (
      !otherQuestion ||
      question.id !== otherQuestion.id ||
      question.prompt !== otherQuestion.prompt ||
      question.position !== otherQuestion.position ||
      question.points !== otherQuestion.points ||
      question.explanation !== otherQuestion.explanation ||
      question.choices.length !== otherQuestion.choices.length
    ) {
      return false;
    }

    const choices = [...question.choices].sort(
      (first, second) => first.id - second.id,
    );
    const otherChoices = [...otherQuestion.choices].sort(
      (first, second) => first.id - second.id,
    );

    return choices.every((choice, choiceIndex) => {
      const otherChoice = otherChoices[choiceIndex];
      return Boolean(
        otherChoice &&
          choice.id === otherChoice.id &&
          choice.text === otherChoice.text &&
          choice.position === otherChoice.position &&
          choice.is_correct === otherChoice.is_correct,
      );
    });
  });
}

function pendingAnnouncement(operation: PendingOperation | null): string {
  if (operation === "correct-answer") return "Updating the correct answer.";
  if (operation === "structure") return "Checking the draft structure.";
  if (operation === "remove-question") {
    return "Removing the question and repairing question positions.";
  }
  if (operation === "remove-choice") {
    return "Removing the answer choice and repairing choice positions.";
  }
  if (operation === "position-repair") return "Repairing saved positions.";
  if (operation === "reload") return "Reloading the latest saved draft.";
  return "Saving assessment content.";
}

function validationReportsPositionGap(
  report: AssessmentValidationReport,
  target: PositionRecovery,
): boolean {
  return report.errors.some((issue) => {
    if (target.kind === "questions") {
      return issue.code === "question.position_gap";
    }
    return (
      issue.code === "choice.position_gap" &&
      issue.question_id === target.questionId
    );
  });
}

function recoveryForRemoval(target: RemovalTarget): PositionRecovery {
  return target.kind === "question"
    ? { kind: "questions" }
    : { kind: "choices", questionId: target.question.id };
}

function removalTargetStillExists(
  assessment: AssessmentDetail,
  target: RemovalTarget,
): boolean {
  if (target.kind === "question") {
    return assessment.questions.some(
      (question) => question.id === target.question.id,
    );
  }
  return assessment.questions.some(
    (question) =>
      question.id === target.question.id &&
      question.choices.some((choice) => choice.id === target.choice.id),
  );
}

function resolveRemovalTarget(
  assessment: AssessmentDetail,
  target: RemovalTarget,
): RemovalTarget | null {
  const question = assessment.questions.find(
    (item) => item.id === target.question.id,
  );
  if (!question) return null;
  if (target.kind === "question") {
    return { kind: "question", question };
  }
  const choice = question.choices.find(
    (item) => item.id === target.choice.id,
  );
  return choice ? { kind: "choice", question, choice } : null;
}

function activeRemovalTargetStillExists(
  assessment: AssessmentDetail,
  activeEditor: ActiveContentEditor,
): boolean {
  if (activeEditor?.kind === "remove-question") {
    return assessment.questions.some(
      (question) => question.id === activeEditor.questionId,
    );
  }
  if (activeEditor?.kind === "remove-choice") {
    return assessment.questions.some(
      (question) =>
        question.id === activeEditor.questionId &&
        question.choices.some(
          (choice) => choice.id === activeEditor.choiceId,
        ),
    );
  }
  return true;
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

function removalError(status: number, target: "question" | "choice") {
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
  return target === "question"
    ? "We could not remove the question. Please try again."
    : "We could not remove the answer choice. Please try again.";
}

export function AssessmentQuestionAuthoring({
  assessment,
  availableSkills,
  skillLoadState,
  skillLoadError,
  onRetrySkillLoad,
  onAssessmentChanged,
  reloadAssessment,
  onQuestionInserted,
  onPublish,
  isPublishing,
  publishReport,
  publishError,
}: AssessmentQuestionAuthoringProps) {
  const [activeEditor, setActiveEditor] = useState<ActiveContentEditor>(null);
  const [bankSelectorOpen, setBankSelectorOpen] = useState(false);
  const [pendingOperation, setPendingOperation] =
    useState<PendingOperation | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [positionRecovery, setPositionRecovery] =
    useState<PositionRecovery | null>(() => findPositionRecovery(assessment));
  const [recoveryMessage, setRecoveryMessage] = useState<string | null>(() =>
    existingGapMessage(assessment),
  );
  const [isReloadRequired, setIsReloadRequired] = useState(false);
  const [validationReport, setValidationReport] =
    useState<AssessmentValidationReport | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [validationBasis, setValidationBasis] =
    useState<AssessmentDetail | null>(null);
  const [reconciledAssessmentForRender, setReconciledAssessmentForRender] =
    useState(assessment);
  const controllerRef = useRef<AbortController | null>(null);
  const pendingRef = useRef(false);
  const mountedRef = useRef(true);
  const focusTargetRef = useRef<string | null>(null);
  const positionRecoveryRef = useRef(positionRecovery);
  const recoveryMessageRef = useRef(recoveryMessage);
  const recoveryMessageSourceRef = useRef<RecoveryMessageSource | null>(
    positionRecovery && recoveryMessage ? "generic" : null,
  );
  const reloadRequiredRef = useRef(isReloadRequired);
  const latestAssessmentRef = useRef(assessment);
  const reconciledAssessmentRef = useRef(assessment);
  const curriculumSubjectIdRef = useRef(assessment.curriculum_subject?.id ?? null);
  const isPending = pendingOperation !== null;
  const emptySkillsMessage =
    assessment.curriculum_subject && skillLoadState === "loaded"
      ? "No active Skills are configured for this Subject by grade."
      : "No active skills are available yet. An administrator adds skills in the Django admin.";
  const authoritativeRecovery = findPositionRecovery(assessment);
  const effectiveRecovery = authoritativeRecovery ?? positionRecovery;
  const effectiveRecoveryMessage =
    authoritativeRecovery &&
    (!recoveryTargetsMatch(authoritativeRecovery, positionRecovery) ||
      !recoveryMessage)
      ? existingGapMessage(assessment)
      : recoveryMessage;
  const validationMatchesRenderedStructure =
    validationBasis !== null &&
    (validationBasis === assessment ||
      hasSameAuthoringStructure(validationBasis, assessment));
  const renderedStructureIsReconciled =
    reconciledAssessmentForRender === assessment ||
    hasSameAuthoringStructure(reconciledAssessmentForRender, assessment);
  const validationRecoveryIsCurrent =
    validationBasis !== null &&
    recoveryTargetsAreEqual(
      findPositionRecovery(validationBasis),
      effectiveRecovery,
    );
  const canDisplayStoredValidation =
    validationMatchesRenderedStructure &&
    renderedStructureIsReconciled &&
    validationRecoveryIsCurrent &&
    activeRemovalTargetStillExists(assessment, activeEditor);
  const visibleValidationReport = canDisplayStoredValidation
    ? validationReport
    : null;
  const visibleValidationError = canDisplayStoredValidation
    ? validationError
    : null;

  const updatePositionRecovery = useCallback(
    (
      recovery: PositionRecovery | null,
      message: string | null,
      source: RecoveryMessageSource | null = null,
    ) => {
      const recoveryChanged = !recoveryTargetsAreEqual(
        positionRecoveryRef.current,
        recovery,
      );
      const messageChanged = recoveryMessageRef.current !== message;
      positionRecoveryRef.current = recovery;
      recoveryMessageRef.current = message;
      recoveryMessageSourceRef.current = recovery && message ? source : null;
      if (recoveryChanged) setPositionRecovery(recovery);
      if (messageChanged) setRecoveryMessage(message);
    },
    [],
  );

  const syncRecoveryFromAssessment = useCallback(
    (snapshot: AssessmentDetail): PositionRecovery | null => {
      const detectedRecovery = findPositionRecovery(snapshot);
      const currentSource = recoveryMessageSourceRef.current;
      const preserveOperationMessage =
        detectedRecovery !== null &&
        recoveryTargetsMatch(detectedRecovery, positionRecoveryRef.current) &&
        recoveryMessageRef.current !== null &&
        currentSource !== null &&
        currentSource !== "generic";
      const message = preserveOperationMessage
        ? recoveryMessageRef.current
        : existingGapMessage(snapshot);

      updatePositionRecovery(
        detectedRecovery,
        message,
        detectedRecovery
          ? preserveOperationMessage
            ? currentSource
            : "generic"
          : null,
      );
      return detectedRecovery;
    },
    [updatePositionRecovery],
  );

  const updatePartialRemovalRecovery = useCallback(
    (recovery: PositionRecovery, message: string) => {
      const preserveExistingMessage =
        recoveryTargetsMatch(recovery, positionRecoveryRef.current) &&
        recoveryMessageRef.current !== null &&
        recoveryMessageSourceRef.current === "partial-removal";
      updatePositionRecovery(
        recovery,
        preserveExistingMessage ? recoveryMessageRef.current : message,
        "partial-removal",
      );
    },
    [updatePositionRecovery],
  );

  const updateRepairRecovery = useCallback(
    (recovery: PositionRecovery, message: string) => {
      const preservePartialRemoval =
        recoveryTargetsMatch(recovery, positionRecoveryRef.current) &&
        recoveryMessageRef.current !== null &&
        recoveryMessageSourceRef.current === "partial-removal";
      updatePositionRecovery(
        recovery,
        preservePartialRemoval ? recoveryMessageRef.current : message,
        preservePartialRemoval ? "partial-removal" : "repair",
      );
    },
    [updatePositionRecovery],
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    latestAssessmentRef.current = assessment;
  }, [assessment]);

  useEffect(() => {
    const nextCurriculumSubjectId = assessment.curriculum_subject?.id ?? null;
    if (curriculumSubjectIdRef.current !== nextCurriculumSubjectId) {
      curriculumSubjectIdRef.current = nextCurriculumSubjectId;
      setBankSelectorOpen(false);
    }
  }, [assessment.curriculum_subject?.id]);

  useEffect(() => {
    const target = focusTargetRef.current;
    if (!target) return;
    const frame = window.requestAnimationFrame(() => {
      const element = document.getElementById(target);
      if (element) {
        if (
          element instanceof HTMLButtonElement &&
          element.disabled
        ) {
          return;
        }
        focusTargetRef.current = null;
        element.focus();
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [
    activeEditor,
    assessment,
    actionError,
    isReloadRequired,
    pendingOperation,
    positionRecovery,
    recoveryMessage,
    successMessage,
  ]);

  useEffect(() => {
    if (
      reconciledAssessmentRef.current.questions === assessment.questions ||
      pendingOperation !== null
    ) {
      return;
    }

    const frame = window.requestAnimationFrame(() => {
      if (
        !mountedRef.current ||
        pendingRef.current ||
        reconciledAssessmentRef.current === assessment
      ) {
        return;
      }

      const previousAssessment = reconciledAssessmentRef.current;
      const previousRecovery = findPositionRecovery(previousAssessment);
      const detectedRecovery = findPositionRecovery(assessment);
      const structureChanged = !hasSameAuthoringStructure(
        previousAssessment,
        assessment,
      );
      const recoveryChanged = !recoveryTargetsAreEqual(
        previousRecovery,
        detectedRecovery,
      );
      const confirmingRemoval =
        activeEditor?.kind === "remove-question" ||
        activeEditor?.kind === "remove-choice";
      const targetExists = activeRemovalTargetStillExists(
        assessment,
        activeEditor,
      );

      reconciledAssessmentRef.current = assessment;
      const wasReloadRequired = reloadRequiredRef.current;
      reloadRequiredRef.current = false;
      syncRecoveryFromAssessment(assessment);
      setIsReloadRequired(false);
      if (wasReloadRequired) setActionError(null);
      if (structureChanged || recoveryChanged || !targetExists) {
        setValidationReport(null);
        setValidationError(null);
        setValidationBasis(null);
      }
      setReconciledAssessmentForRender(assessment);

      if (!confirmingRemoval) return;
      if (!detectedRecovery && targetExists) return;

      setActiveEditor(null);
      setSuccessMessage(null);
      if (detectedRecovery) {
        focusTargetRef.current = "assessment-position-recovery";
        return;
      }
      setActionError(
        activeEditor.kind === "remove-question"
          ? "This question is no longer available. The latest saved draft is shown."
          : "This answer choice is no longer available. The latest saved draft is shown.",
      );
      focusTargetRef.current = "assessment-authoring-action-error";
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeEditor, assessment, pendingOperation, syncRecoveryFromAssessment]);

  function updateReloadRequired(required: boolean) {
    reloadRequiredRef.current = required;
    setIsReloadRequired(required);
  }

  function invalidateValidation() {
    setValidationReport(null);
    setValidationError(null);
    setValidationBasis(null);
  }

  function requestIsCurrent(controller: AbortController): boolean {
    return (
      mountedRef.current &&
      !controller.signal.aborted &&
      controllerRef.current === controller
    );
  }

  function blockRemovalIfRequired(): boolean {
    const latestAssessment = latestAssessmentRef.current;
    const detectedRecovery = findPositionRecovery(latestAssessment);
    const blockingRecovery =
      detectedRecovery ?? positionRecoveryRef.current;
    if (detectedRecovery) {
      syncRecoveryFromAssessment(latestAssessment);
    }
    if (blockingRecovery) {
      setActiveEditor(null);
      focusTargetRef.current = "assessment-position-recovery";
      return true;
    }
    if (reloadRequiredRef.current) {
      setActiveEditor(null);
      focusTargetRef.current = "assessment-authoring-action-error";
      return true;
    }
    return false;
  }

  function beginRequest(operation: PendingOperation) {
    if (pendingRef.current) return null;
    pendingRef.current = true;
    setPendingOperation(operation);
    if (operation !== "reload") setActionError(null);
    setSuccessMessage(null);
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    return controller;
  }

  function endRequest(controller: AbortController) {
    if (controllerRef.current !== controller) return;
    pendingRef.current = false;
    if (mountedRef.current) setPendingOperation(null);
  }

  function cancelActiveEditor() {
    const hasUnreconciledProp =
      reconciledAssessmentRef.current !== assessment;
    const latestAssessment = hasUnreconciledProp
      ? assessment
      : latestAssessmentRef.current;
    const detectedRecovery = findPositionRecovery(latestAssessment);
    if (hasUnreconciledProp) {
      syncRecoveryFromAssessment(latestAssessment);
      if (reloadRequiredRef.current) {
        updateReloadRequired(false);
        setActionError(null);
      }
    }
    const blockingRecovery =
      detectedRecovery ??
      (hasUnreconciledProp ? null : positionRecoveryRef.current);

    if (blockingRecovery) {
      focusTargetRef.current = "assessment-position-recovery-retry";
    } else if (reloadRequiredRef.current) {
      focusTargetRef.current = "assessment-reload-latest";
    } else if (activeEditor?.kind === "remove-question") {
      const questionExists = latestAssessment.questions.some(
        (question) => question.id === activeEditor.questionId,
      );
      focusTargetRef.current = questionExists
        ? `question-${activeEditor.questionId}-remove`
        : "assessment-add-question";
    } else if (activeEditor?.kind === "remove-choice") {
      const question = latestAssessment.questions.find(
        (item) => item.id === activeEditor.questionId,
      );
      const choiceExists = question?.choices.some(
        (choice) => choice.id === activeEditor.choiceId,
      );
      focusTargetRef.current = choiceExists
        ? `choice-${activeEditor.choiceId}-remove`
        : question
          ? `question-${question.id}-add-choice`
          : "assessment-add-question";
    }
    setActiveEditor(null);
  }

  function startQuestionRemoval(questionId: number) {
    if (pendingRef.current || blockRemovalIfRequired()) return;
    focusTargetRef.current = `question-${questionId}-confirm-remove`;
    setActiveEditor({ kind: "remove-question", questionId });
  }

  function startChoiceRemoval(questionId: number, choiceId: number) {
    if (pendingRef.current || blockRemovalIfRequired()) return;
    focusTargetRef.current = `choice-${choiceId}-confirm-remove`;
    setActiveEditor({ kind: "remove-choice", questionId, choiceId });
  }

  async function loadLatestAssessment(
    controller: AbortController,
  ): Promise<AssessmentDetail | null> {
    const readDraft = async () => {
      const result = await loadAssessment(latestAssessmentRef.current.id, controller.signal);
      return result.ok && result.data.status === "DRAFT" ? result.data : null;
    };
    const refreshed = await (reloadAssessment ? reloadAssessment(controller.signal) : readDraft());
    if (!refreshed || !requestIsCurrent(controller)) return null;

    latestAssessmentRef.current = refreshed;
    reconciledAssessmentRef.current = refreshed;
    setReconciledAssessmentForRender(refreshed);
    if (!reloadAssessment) onAssessmentChanged?.(refreshed);
    syncRecoveryFromAssessment(refreshed);
    updateReloadRequired(false);
    return refreshed;
  }

  async function reloadSavedAssessment(
    controller: AbortController,
    success: string,
  ): Promise<boolean> {
    const refreshed = await loadLatestAssessment(controller);
    if (!refreshed) {
      setActionError(
        "The change may have been saved, but the latest draft could not be reloaded. Please retry loading this page.",
      );
      return false;
    }

    setActiveEditor(null);
    if (findPositionRecovery(refreshed)) {
      await validateSavedAssessment(controller);
      if (!requestIsCurrent(controller)) return false;
    } else {
      setValidationReport(null);
      setValidationError(null);
      setValidationBasis(null);
    }
    setSuccessMessage(success);
    return true;
  }

  async function validateSavedAssessment(
    controller: AbortController,
  ): Promise<AssessmentValidationReport | null> {
    const validationAssessment = latestAssessmentRef.current;
    try {
      const result = await validateAssessmentStructure(
        assessment.id,
        controller.signal,
      );
      if (
        !mountedRef.current ||
        controller.signal.aborted ||
        controllerRef.current !== controller
      ) {
        return null;
      }
      if (!result.ok) {
        setValidationReport(null);
        setValidationError(structureError(result.status));
        setValidationBasis(validationAssessment);
        return null;
      }

      setValidationReport(result.data);
      setValidationError(null);
      setValidationBasis(validationAssessment);
      return result.data;
    } catch (reason: unknown) {
      if (
        controller.signal.aborted ||
        (reason instanceof DOMException && reason.name === "AbortError")
      ) {
        return null;
      }
      if (mountedRef.current) {
        setValidationReport(null);
        setValidationError(structureError(0));
        setValidationBasis(validationAssessment);
      }
      return null;
    }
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
    questionType: QuestionType;
    prompt: string;
    points: number;
    skillIds: number[];
    acceptedAnswerGroups?: { alternatives: string[] }[];
    rubricCriteria?: RubricCriterionInput[];
  }): Promise<EditorSubmitResult<QuestionInputField>> {
    const controller = beginRequest("save");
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
    values: {
      prompt: string;
      points: number;
      skillIds: number[];
      acceptedAnswerGroups?: { alternatives: string[] }[];
      rubricCriteria?: RubricCriterionInput[];
    },
  ): Promise<EditorSubmitResult<QuestionInputField>> {
    const controller = beginRequest("save");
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
    const controller = beginRequest("save");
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
    const controller = beginRequest("save");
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

  async function compactQuestionPositions(
    questions: QuestionRecord[],
    controller: AbortController,
  ): Promise<boolean> {
    const orderedQuestions = orderedByPosition(questions);
    for (const [index, question] of orderedQuestions.entries()) {
      const expectedPosition = index + 1;
      if (question.position === expectedPosition) continue;
      const result = await updateQuestionPosition(
        latestAssessmentRef.current.id,
        question.id,
        { position: expectedPosition },
        controller.signal,
      );
      if (!result.ok) return false;
    }
    return true;
  }

  async function compactChoicePositions(
    questionId: number,
    choices: ChoiceRecord[],
    controller: AbortController,
  ): Promise<boolean> {
    const orderedChoices = orderedByPosition(choices);
    for (const [index, choice] of orderedChoices.entries()) {
      const expectedPosition = index + 1;
      if (choice.position === expectedPosition) continue;
      const result = await updateChoicePosition(
        latestAssessmentRef.current.id,
        questionId,
        choice.id,
        { position: expectedPosition },
        controller.signal,
      );
      if (!result.ok) return false;
    }
    return true;
  }

  function recoveryHasGap(
    latest: AssessmentDetail,
    target: PositionRecovery,
  ): boolean {
    if (target.kind === "questions") {
      return !positionsAreContiguous(latest.questions);
    }
    const question = latest.questions.find(
      (item) => item.id === target.questionId,
    );
    return question ? !positionsAreContiguous(question.choices) : false;
  }

  async function safelyLoadLatestAssessment(
    controller: AbortController,
  ): Promise<AssessmentDetail | null> {
    try {
      return await loadLatestAssessment(controller);
    } catch (reason: unknown) {
      if (
        controller.signal.aborted ||
        (reason instanceof DOMException && reason.name === "AbortError")
      ) {
        return null;
      }
      return null;
    }
  }

  function focusAfterQuestionRemoval(
    latest: AssessmentDetail,
    deletedPosition: number,
  ) {
    const questions = orderedByPosition(latest.questions);
    const next =
      questions.find((item) => item.position >= deletedPosition) ??
      questions.at(-1);
    focusTargetRef.current = next
      ? `question-${next.id}-remove`
      : "assessment-add-question";
  }

  function focusAfterChoiceRemoval(
    latest: AssessmentDetail,
    questionId: number,
    deletedPosition: number,
  ) {
    const question = latest.questions.find((item) => item.id === questionId);
    if (!question) {
      focusTargetRef.current = "assessment-authoring-success";
      return;
    }
    const choices = orderedByPosition(question.choices);
    const next =
      choices.find((item) => item.position >= deletedPosition) ??
      choices.at(-1);
    focusTargetRef.current = next
      ? `choice-${next.id}-remove`
      : `question-${questionId}-add-choice`;
  }

  async function verifyRemovalAfterFailure(
    target: RemovalTarget,
    status: number,
    controller: AbortController,
  ): Promise<AssessmentDetail | null> {
    const latest = await safelyLoadLatestAssessment(controller);
    if (controller.signal.aborted) return null;
    if (!latest) {
      setActiveEditor(null);
      updateReloadRequired(true);
      setActionError(
        status === 404
          ? removalError(404, target.kind)
          : `We could not confirm whether the ${target.kind === "question" ? "question" : "answer choice"} was removed. Reload the latest draft before trying again.`,
      );
      focusTargetRef.current = "assessment-authoring-action-error";
      return null;
    }
    if (removalTargetStillExists(latest, target)) {
      focusTargetRef.current = "assessment-authoring-action-error";
      setActionError(removalError(status, target.kind));
      return null;
    }
    return latest;
  }

  async function finishRemoval(
    target: RemovalTarget,
    source: AssessmentDetail,
    controller: AbortController,
  ) {
    const recovery = recoveryForRemoval(target);
    const subject =
      target.kind === "question" ? "The question" : "The answer choice";
    let compacted = false;
    try {
      if (target.kind === "question") {
        compacted = await compactQuestionPositions(
          source.questions.filter(
            (question) => question.id !== target.question.id,
          ),
          controller,
        );
      } else {
        const question = source.questions.find(
          (item) => item.id === target.question.id,
        );
        compacted = question
          ? await compactChoicePositions(
              question.id,
              question.choices.filter(
                (choice) => choice.id !== target.choice.id,
              ),
              controller,
            )
          : true;
      }
    } catch (reason: unknown) {
      if (
        controller.signal.aborted ||
        (reason instanceof DOMException && reason.name === "AbortError")
      ) {
        return;
      }
    }

    const latest = await safelyLoadLatestAssessment(controller);
    if (!latest) {
      if (controller.signal.aborted) return;
      setActiveEditor(null);
      updateReloadRequired(true);
      updatePartialRemovalRecovery(
        recovery,
        `${subject} was removed, but ordering cleanup did not finish and the latest draft could not be reloaded. Retry position repair.`,
      );
      focusTargetRef.current = "assessment-position-recovery";
      return;
    }
    setActiveEditor(null);

    if (!compacted || recoveryHasGap(latest, recovery)) {
      updatePartialRemovalRecovery(
        recovery,
        `${subject} was removed, but ordering cleanup did not finish. The latest saved draft was reloaded. Retry position repair.`,
      );
      focusTargetRef.current = "assessment-position-recovery";
      await validateSavedAssessment(controller);
      return;
    }

    const validation = await validateSavedAssessment(controller);
    if (!requestIsCurrent(controller)) return;
    if (validation && validationReportsPositionGap(validation, recovery)) {
      updatePartialRemovalRecovery(
        recovery,
        `${subject} was removed, but a saved position gap remains. Retry position repair.`,
      );
      focusTargetRef.current = "assessment-position-recovery";
      return;
    }

    const remainingRecovery = syncRecoveryFromAssessment(latest);
    if (remainingRecovery) {
      focusTargetRef.current = "assessment-position-recovery";
    } else {
      if (target.kind === "question") {
        focusAfterQuestionRemoval(latest, target.question.position);
      } else {
        focusAfterChoiceRemoval(
          latest,
          target.question.id,
          target.choice.position,
        );
      }
    }
    setSuccessMessage(
      target.kind === "question"
        ? "Question removed."
        : "Answer choice removed.",
    );
  }

  async function removeSavedItem(requestedTarget: RemovalTarget) {
    if (pendingRef.current || blockRemovalIfRequired()) return;
    const currentAssessment = latestAssessmentRef.current;
    const target = resolveRemovalTarget(currentAssessment, requestedTarget);
    if (!target) {
      setActiveEditor(null);
      setSuccessMessage(null);
      setActionError(
        requestedTarget.kind === "question"
          ? "This question is no longer available. The latest saved draft is shown."
          : "This answer choice is no longer available. The latest saved draft is shown.",
      );
      focusTargetRef.current = "assessment-authoring-action-error";
      return;
    }

    const controller = beginRequest(
      target.kind === "question" ? "remove-question" : "remove-choice",
    );
    if (!controller) return;
    invalidateValidation();

    try {
      let source = currentAssessment;
      try {
        const removal =
          target.kind === "question"
            ? await deleteQuestion(
                currentAssessment.id,
                target.question.id,
                controller.signal,
              )
            : await deleteChoice(
                currentAssessment.id,
                target.question.id,
                target.choice.id,
                controller.signal,
              );
        if (!removal.ok) {
          if (
            removal.status >= 400 &&
            removal.status < 500 &&
            removal.status !== 404
          ) {
            focusTargetRef.current = "assessment-authoring-action-error";
            setActionError(removalError(removal.status, target.kind));
            return;
          }
          const verified = await verifyRemovalAfterFailure(
            target,
            removal.status,
            controller,
          );
          if (!verified) return;
          source = verified;
        }
      } catch (reason: unknown) {
        if (
          controller.signal.aborted ||
          (reason instanceof DOMException && reason.name === "AbortError")
        ) {
          return;
        }
        const verified = await verifyRemovalAfterFailure(
          target,
          0,
          controller,
        );
        if (!verified) return;
        source = verified;
      }

      await finishRemoval(target, source, controller);
    } finally {
      endRequest(controller);
    }
  }

  async function retryPositionRepair() {
    let target =
      findPositionRecovery(assessment) ?? positionRecoveryRef.current;
    if (!target) return;
    const controller = beginRequest("position-repair");
    if (!controller) return;
    invalidateValidation();

    try {
      const beforeRepair = await safelyLoadLatestAssessment(controller);
      if (!beforeRepair) {
        if (controller.signal.aborted) return;
        updateReloadRequired(true);
        updateRepairRecovery(
          target,
          "The latest saved draft could not be reloaded, so position repair could not start. Please try again.",
        );
        focusTargetRef.current = "assessment-position-recovery";
        return;
      }

      const latestRecovery = findPositionRecovery(beforeRepair);
      if (latestRecovery) target = latestRecovery;

      let repaired = false;
      try {
        if (target.kind === "questions") {
          repaired = await compactQuestionPositions(
            beforeRepair.questions,
            controller,
          );
        } else {
          const questionId = target.questionId;
          const question = beforeRepair.questions.find(
            (item) => item.id === questionId,
          );
          repaired = question
            ? await compactChoicePositions(
                question.id,
                question.choices,
                controller,
              )
            : true;
        }
      } catch (reason: unknown) {
        if (
          controller.signal.aborted ||
          (reason instanceof DOMException && reason.name === "AbortError")
        ) {
          return;
        }
      }

      const afterRepair = await safelyLoadLatestAssessment(controller);
      if (!afterRepair) {
        if (controller.signal.aborted) return;
        updateReloadRequired(true);
        updateRepairRecovery(
          target,
          "Position repair may have changed saved ordering, but the latest draft could not be reloaded. Please try again.",
        );
        focusTargetRef.current = "assessment-position-recovery";
        return;
      }

      const validation = await validateSavedAssessment(controller);
      if (!requestIsCurrent(controller)) return;
      const authoritativeAfterRepairRecovery =
        findPositionRecovery(afterRepair);
      if (
        !repaired ||
        recoveryHasGap(afterRepair, target) ||
        !validation ||
        validationReportsPositionGap(validation, target)
      ) {
        updateRepairRecovery(
          authoritativeAfterRepairRecovery ?? target,
          validation
            ? "Position cleanup still did not finish. The latest saved draft was reloaded. Please try the repair again."
            : "The latest saved draft was reloaded, but position cleanup could not be verified. Please try the repair again.",
        );
        focusTargetRef.current = "assessment-position-recovery";
        return;
      }

      const nextRecovery = authoritativeAfterRepairRecovery;
      if (nextRecovery) {
        syncRecoveryFromAssessment(afterRepair);
        focusTargetRef.current = "assessment-position-recovery";
        return;
      }

      updatePositionRecovery(null, null);
      focusTargetRef.current = "assessment-authoring-success";
      setSuccessMessage("Position cleanup completed.");
    } finally {
      endRequest(controller);
    }
  }

  async function reloadAuthoritativeDraft() {
    const controller = beginRequest("reload");
    if (!controller) return;
    invalidateValidation();
    try {
      const latest = await safelyLoadLatestAssessment(controller);
      if (!latest) {
        if (controller.signal.aborted) return;
        updateReloadRequired(true);
        setActionError(
          "The latest saved draft could not be reloaded. Please try again.",
        );
        focusTargetRef.current = "assessment-authoring-action-error";
        return;
      }

      setActiveEditor(null);
      setActionError(null);
      await validateSavedAssessment(controller);
      if (!requestIsCurrent(controller)) return;
      const recovery = findPositionRecovery(latest);
      if (recovery) {
        syncRecoveryFromAssessment(latest);
        focusTargetRef.current = "assessment-position-recovery";
        return;
      }
      focusTargetRef.current = "assessment-authoring-success";
      setSuccessMessage("Latest draft reloaded.");
    } finally {
      endRequest(controller);
    }
  }

  async function setCorrectChoice(questionId: number, selected: ChoiceRecord) {
    const question = assessment.questions.find((item) => item.id === questionId);
    if (!question || selected.is_correct) return;
    const controller = beginRequest("correct-answer");
    if (!controller) return;
    setActiveEditor(null);
    setValidationReport(null);
    setValidationError(null);
    setValidationBasis(null);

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
        if (reloadAssessment) {
          await reloadAssessment(controller.signal);
        } else {
          const refreshed = await loadAssessment(assessment.id, controller.signal);
          if (refreshed.ok && refreshed.data.status === "DRAFT" && requestIsCurrent(controller)) {
            onAssessmentChanged?.(refreshed.data);
          }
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
    const controller = beginRequest("structure");
    if (!controller) return;
    setValidationError(null);
    try {
      await validateSavedAssessment(controller);
    } finally {
      endRequest(controller);
    }
  }

  function reviewQuestion(questionId: number) {
    const element = document.getElementById(`assessment-question-${questionId}`);
    if (!element) return;
    element.scrollIntoView({ block: "start", behavior: "smooth" });
    (element as HTMLElement).focus({ preventScroll: true });
  }

  return (
    <div className="grid gap-6">
      <section className="rounded-2xl border border-sky-100 bg-card p-5 shadow-[0_18px_42px_-34px_rgba(15,23,42,0.35)] sm:p-7 dark:border-sky-900/40 dark:shadow-none">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold text-foreground">
              Questions
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
              Add and manage Multiple Choice and True / False questions for
              this draft. Questions and choices stay in their server-provided
              order.
            </p>
          </div>
          {activeEditor?.kind !== "new-question" ? (
            <div className="flex flex-wrap gap-2 sm:justify-end">
              {assessment.status === "DRAFT" && assessment.curriculum_subject ? (
                <Button
                  type="button"
                  size="lg"
                  variant="outline"
                  disabled={
                    isPending ||
                    isReloadRequired ||
                    activeEditor !== null
                  }
                  onClick={() => setBankSelectorOpen(true)}
                  className="h-11 shrink-0 rounded-xl"
                >
                  Add from Question Bank
                </Button>
              ) : null}
              <Button
                id="assessment-add-question"
                type="button"
                size="lg"
                disabled={
                  isPending || isReloadRequired || activeEditor !== null
                }
                onClick={() => setActiveEditor({ kind: "new-question" })}
                className="h-11 shrink-0 rounded-xl bg-sky-900 px-4 text-white hover:bg-sky-800 dark:bg-sky-500 dark:text-sky-950 dark:hover:bg-sky-400"
              >
                <ListPlus aria-hidden="true" className="size-4" />
                Add blank question
              </Button>
            </div>
          ) : null}
        </div>

        {successMessage ? (
          <div
            id="assessment-authoring-success"
            role="status"
            aria-live="polite"
            tabIndex={-1}
            className="mt-5 flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 outline-none focus-visible:ring-3 focus-visible:ring-emerald-300 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200"
          >
            <CircleCheck aria-hidden="true" className="size-5 shrink-0" />
            {successMessage}
          </div>
        ) : null}

        {actionError ? (
          <div
            id="assessment-authoring-action-error"
            role="alert"
            aria-live="assertive"
            tabIndex={-1}
            className="mt-5 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-900 outline-none focus-visible:ring-3 focus-visible:ring-red-300 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200"
          >
            <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
            <div className="min-w-0">
              <p>{actionError}</p>
              {isReloadRequired && !effectiveRecovery ? (
                <Button
                  id="assessment-reload-latest"
                  type="button"
                  variant="outline"
                  disabled={isPending}
                  onClick={() => void reloadAuthoritativeDraft()}
                  className="mt-3 h-11 rounded-xl border-red-300 bg-white text-red-950 hover:bg-red-100 dark:border-red-900/50 dark:bg-card dark:text-red-200 dark:hover:bg-red-950/40"
                >
                  {pendingOperation === "reload" ? (
                    <LoaderCircle
                      aria-hidden="true"
                      className="size-4 animate-spin"
                    />
                  ) : (
                    <RotateCw aria-hidden="true" className="size-4" />
                  )}
                  {pendingOperation === "reload"
                    ? "Reloading draft..."
                    : "Reload latest draft"}
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="mt-5" aria-live="polite">
          {skillLoadState === "loading" ? (
            <p role="status" className="text-sm text-muted-foreground">
              Loading compatible Skills…
            </p>
          ) : null}
          {skillLoadState === "error" ? (
            <div
              role="alert"
              className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
            >
              <span>{skillLoadError ?? "We could not load compatible Skills. Please try again."}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onRetrySkillLoad}
                disabled={isPending}
                className="h-9 rounded-lg border-amber-300 bg-white text-amber-950 hover:bg-amber-100 dark:border-amber-900/50 dark:bg-card dark:text-amber-200 dark:hover:bg-amber-950/40"
              >
                <RotateCw aria-hidden="true" className="size-4" />
                Retry
              </Button>
            </div>
          ) : null}
          {skillLoadState === "loaded" &&
          assessment.curriculum_subject &&
          availableSkills.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No active Skills are configured for this Subject by grade.
            </p>
          ) : null}
        </div>

        {effectiveRecovery && effectiveRecoveryMessage ? (
          <div
            id="assessment-position-recovery"
            role="status"
            aria-live="polite"
            tabIndex={-1}
            className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-4 text-amber-950 outline-none focus-visible:ring-3 focus-visible:ring-amber-300 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
          >
            <div className="flex items-start gap-3">
              <CircleAlert
                aria-hidden="true"
                className="mt-0.5 size-5 shrink-0"
              />
              <div className="min-w-0">
                <p className="font-semibold">Position cleanup needs attention.</p>
                <p className="mt-1 text-sm leading-6">
                  {effectiveRecoveryMessage}
                </p>
              </div>
            </div>
            <Button
              id="assessment-position-recovery-retry"
              type="button"
              variant="outline"
              disabled={isPending || activeEditor !== null}
              onClick={() => void retryPositionRepair()}
              className="mt-4 h-11 rounded-xl border-amber-300 bg-white text-amber-950 hover:bg-amber-100 dark:border-amber-900/50 dark:bg-card dark:text-amber-200 dark:hover:bg-amber-950/40"
            >
              {pendingOperation === "position-repair" ? (
                <LoaderCircle
                  aria-hidden="true"
                  className="size-4 animate-spin"
                />
              ) : (
                <RotateCw aria-hidden="true" className="size-4" />
              )}
              {pendingOperation === "position-repair"
                ? "Repairing positions..."
                : "Retry position repair"}
            </Button>
          </div>
        ) : null}

        {isPending ? (
          <p className="sr-only" role="status" aria-live="polite">
            <LoaderCircle aria-hidden="true" />
            {pendingAnnouncement(pendingOperation)}
          </p>
        ) : null}

        <div className="mt-6 grid gap-5">
          {activeEditor?.kind === "new-question" ? (
            <NewQuestionEditor
              availableSkills={availableSkills}
              emptySkillsMessage={emptySkillsMessage}
              isPending={isPending}
              onCancel={() => setActiveEditor(null)}
              onSave={saveNewQuestion}
            />
          ) : null}

          {assessment.questions.length === 0 &&
          activeEditor?.kind !== "new-question" ? (
            <div className="rounded-2xl border border-dashed border-sky-200 bg-sky-50/60 px-5 py-10 text-center dark:border-sky-800/60 dark:bg-sky-950/20">
              <p className="font-semibold text-foreground">
                No questions saved yet.
              </p>
              <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-muted-foreground">
                Add the first question, then complete its answer choices.
              </p>
            </div>
          ) : null}

          {assessment.questions.map((question) => (
            <AssessmentQuestionEditor
              key={question.id}
              question={question}
              availableSkills={availableSkills}
              skillLoadState={skillLoadState}
              emptySkillsMessage={emptySkillsMessage}
              activeEditor={activeEditor}
              isPending={isPending}
              isContentDisabled={isReloadRequired}
              isRemovalDisabled={effectiveRecovery !== null}
              structureIssues={
                visibleValidationReport?.errors.filter(
                  (issue) =>
                    issue.question_id === question.id ||
                    (issue.question_id === undefined &&
                      issue.question_position === question.position),
                ) ?? []
              }
              onStartEditQuestion={() =>
                setActiveEditor({ kind: "question", questionId: question.id })
              }
              onStartRemoveQuestion={() =>
                startQuestionRemoval(question.id)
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
              onStartRemoveChoice={(choiceId) =>
                startChoiceRemoval(question.id, choiceId)
              }
              onCancelEditor={cancelActiveEditor}
              onConfirmRemoveQuestion={() =>
                void removeSavedItem({ kind: "question", question })
              }
              onConfirmRemoveChoice={(choice) =>
                void removeSavedItem({ kind: "choice", question, choice })
              }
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

      {assessment.status === "DRAFT" && assessment.curriculum_subject ? (
        <QuestionBankSelectorDialog
          open={bankSelectorOpen}
          assessmentId={assessment.id}
          curriculumSubjectId={assessment.curriculum_subject.id}
          onOpenChange={setBankSelectorOpen}
          onInserted={(question) => {
            if (onQuestionInserted) {
              onQuestionInserted(question);
            } else {
              const questions = orderedByPosition([
                ...assessment.questions.filter((item) => item.id !== question.id),
                question,
              ]);
              onAssessmentChanged?.({
                ...assessment,
                questions,
                total_points: questions.reduce((total, item) => total + item.points, 0),
              });
            }
            setSuccessMessage("Question added from Question Bank.");
            setActionError(null);
            setValidationReport(null);
            setValidationError(null);
            setValidationBasis(null);
          }}
        />
      ) : null}

      <AssessmentStructureValidation
        report={visibleValidationReport}
        error={visibleValidationError}
        isPending={pendingOperation === "structure"}
        isDisabled={
          isPending || isReloadRequired || activeEditor !== null
        }
        onCheck={() => void checkStructure()}
        onPublish={onPublish}
        isPublishing={isPublishing}
        publishReport={publishReport}
        publishError={publishError}
        onReviewQuestion={reviewQuestion}
      />
    </div>
  );
}
