"use client";

import {
  CircleAlert,
  CircleCheck,
  ListPlus,
  LoaderCircle,
  RotateCw,
} from "lucide-react";
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from "react";

import type { QuestionDraftMode } from "@/components/assessments/assessment-ai-question-assistant";
import type { AssessmentEditorSection } from "@/components/assessments/assessment-edit-page";
import {
  AssessmentQuestionEditor,
  type ActiveContentEditor,
  type EditorSubmitResult,
  NewQuestionEditor,
  type SkillLoadState,
} from "@/components/assessments/assessment-question-editor";
import { AssessmentQuestionNavigator } from "@/components/assessments/assessment-question-navigator";
import { AssessmentReviewOverview } from "@/components/assessments/assessment-review-overview";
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
import {
  hasSameAuthoringStructure,
  observeSavedStructure,
  orderedByPosition,
  type AssessmentDetail,
  type AssessmentValidationReport,
  type ChoiceInputField,
  type ChoiceRecord,
  type QuestionInput,
  type QuestionInputField,
  type QuestionRecord,
  type RubricCriterionInput,
  type SavedStructureObservation,
} from "@/lib/assessments/types";

export interface AssessmentQuestionAuthoringHandle {
  canStartAiMutation: () => boolean;
}

interface AssessmentQuestionAuthoringProps {
  ref?: Ref<AssessmentQuestionAuthoringHandle>;
  readAiMutationLock?: () => boolean;
  assessment: AssessmentDetail;
  savedTracking?: boolean | null;
  draftReviewNotice?: string | null;
  draftReviewRecovery?: { label: string; onCheck: () => void };
  draftUncertaintyRevision?: number;
  readDraftReviewGate?: () => { isSaving: boolean; needsVerification: boolean; revision: number };
  savedStructureRevision?: number;
  readSavedStructure?: () => SavedStructureObservation;
  section?: AssessmentEditorSection;
  batchLocked?: boolean;
  aiAssistant?: ReactNode;
  onOpenAi?: (method: QuestionDraftMode) => void;
  onOpenQuestions?: () => void;
  availableSkills: SkillRecord[];
  skillLoadState: SkillLoadState;
  skillLoadError: string | null;
  onRetrySkillLoad: () => void;
  onAssessmentChanged?: (assessment: AssessmentDetail) => void;
  reloadAssessment?: (signal: AbortSignal, requireComplete?: boolean) => Promise<AssessmentDetail | null>;
  onQuestionInserted?: (question: QuestionRecord) => void;
  onPublish: () => void;
  onCheckReadiness?: () => void;
  isPublishing: boolean;
  publishReport: AssessmentValidationReport | null;
  publishReportBasis?: SavedStructureObservation | null;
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

type BankWrite =
  | { phase: "inserting"; beforeIds: ReadonlySet<number>; receiptId?: undefined }
  | { phase: "reconciling" | "unverified"; receiptId?: number; verificationFailed?: boolean };
type UnconfirmedCreation = {
  beforeIds: ReadonlySet<number>;
  submitted: Omit<QuestionInput, "position">;
  refreshed: AssessmentDetail | null;
};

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

function positionsAreContiguous<T extends { position: number }>(
  items: T[],
): boolean {
  return [...items]
    .sort((left, right) => left.position - right.position)
    .every((item, index) => item.position === index + 1);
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
  ref,
  readAiMutationLock,
  assessment,
  savedTracking = null,
  draftReviewNotice = null,
  draftReviewRecovery,
  draftUncertaintyRevision = 0,
  readDraftReviewGate,
  savedStructureRevision,
  readSavedStructure,
  section = "questions",
  batchLocked = false,
  aiAssistant,
  onOpenAi,
  onOpenQuestions,
  availableSkills,
  skillLoadState,
  skillLoadError,
  onRetrySkillLoad,
  onAssessmentChanged,
  reloadAssessment,
  onQuestionInserted,
  onPublish,
  onCheckReadiness,
  isPublishing,
  publishReport,
  publishReportBasis,
  publishError,
}: AssessmentQuestionAuthoringProps) {
  const [activeEditor, setActiveEditor] = useState<ActiveContentEditor>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [switchToId, setSwitchToId] = useState<number | null>(null);
  const [editingSnapshot, setEditingSnapshot] = useState<QuestionRecord | null>(null);
  const [uncertainSave, setUncertainSave] = useState(false);
  const [unconfirmedCreation, setUnconfirmedCreation] = useState<UnconfirmedCreation | null>(null);
  const [recoveryQuestionId, setRecoveryQuestionId] = useState<number | null>(null);
  const [addOptionsOpen, setAddOptionsOpen] = useState(false);
  const addTriggerRef = useRef<HTMLButtonElement>(null);
  const confirmedCreation = useRef<{ questionId: number; choiceId?: number } | null>(null);
  const [bankSelectorOpen, setBankSelectorOpen] = useState(false);
  const [bankWrite, setBankWrite] = useState<BankWrite | null>(null);
  const bankWriteRef = useRef<BankWrite | null>(null);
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
    useState<(SavedStructureObservation & { pendingMetadataRevision?: number }) | null>(null);
  const [readinessChanged, setReadinessChanged] = useState(false);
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
  const localSavedStructureRef = useRef<SavedStructureObservation>({ draft: assessment, revision: 0 });
  const reconciledAssessmentRef = useRef(assessment);
  const curriculumSubjectIdRef = useRef(assessment.curriculum_subject?.id ?? null);
  const isPending = pendingOperation !== null;
  const questionsVisible = section === "questions";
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
  const validationDraft = validationBasis?.draft ?? null;
  const validationMatchesRenderedStructure = validationDraft !== null &&
    (savedStructureRevision === undefined || validationBasis?.revision === savedStructureRevision) &&
    hasSameAuthoringStructure(validationDraft, assessment);
  const renderedStructureIsReconciled =
    reconciledAssessmentForRender === assessment ||
    hasSameAuthoringStructure(reconciledAssessmentForRender, assessment);
  const validationRecoveryIsCurrent =
    validationDraft !== null &&
    recoveryTargetsAreEqual(
      findPositionRecovery(validationDraft),
      effectiveRecovery,
    );
  const canDisplayStoredValidation =
    draftReviewNotice === null &&
    (validationBasis?.pendingMetadataRevision === undefined ||
      validationBasis.pendingMetadataRevision === draftUncertaintyRevision) &&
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
  const publishReportIsCurrent = !publishReportBasis || (
    publishReportBasis.draft !== null &&
    (savedStructureRevision === undefined || publishReportBasis.revision === savedStructureRevision) &&
    hasSameAuthoringStructure(publishReportBasis.draft, assessment)
  );
  const reviewNeedsCheck = readinessChanged ||
    (validationBasis !== null && !validationMatchesRenderedStructure) ||
    (publishReport !== null && !publishReportIsCurrent);
  const questions = orderedByPosition(assessment.questions);
  const editingId = activeEditor && "questionId" in activeEditor ? activeEditor.questionId : null;
  const currentQuestion = questions.find((question) => question.id === (editingId ?? selectedId));
  const missingChoice = activeEditor?.kind === "choice" && currentQuestion &&
    !currentQuestion.choices.some((choice) => choice.id === activeEditor.choiceId);
  const missingEditTarget = editingId !== null && (!currentQuestion || Boolean(missingChoice));
  const selectedQuestion = missingEditTarget && editingSnapshot?.id === editingId
    ? editingSnapshot : currentQuestion ?? questions[0];
  if (!activeEditor && (selectedQuestion?.id ?? null) !== selectedId) {
    setSelectedId(selectedQuestion?.id ?? null);
  }
  const allIssues = visibleValidationReport?.errors ?? [];
  const issuesFor = (question: QuestionRecord) => allIssues.filter((issue) =>
    issue.question_id === question.id ||
    (issue.question_id === undefined && issue.question_position === question.position));
  const editable = assessment.status === "DRAFT";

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

  useLayoutEffect(() => {
    latestAssessmentRef.current = assessment;
    if (!readSavedStructure) {
      localSavedStructureRef.current = observeSavedStructure(localSavedStructureRef.current, assessment);
    }
  }, [assessment, readSavedStructure]);

  useEffect(() => {
    const nextCurriculumSubjectId = assessment.curriculum_subject?.id ?? null;
    if (curriculumSubjectIdRef.current !== nextCurriculumSubjectId) {
      curriculumSubjectIdRef.current = nextCurriculumSubjectId;
      if (bankWriteRef.current?.phase === "inserting") {
        updateBankWrite({ phase: "unverified" });
      }
      setBankSelectorOpen(false);
    }
  }, [assessment.curriculum_subject?.id]);

  useEffect(() => {
    if (!questionsVisible) return;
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
    selectedId,
    switchToId,
    assessment,
    actionError,
    isReloadRequired,
    pendingOperation,
    positionRecovery,
    questionsVisible,
    recoveryMessage,
    successMessage,
  ]);

  useEffect(() => {
    if (
      reconciledAssessmentRef.current === assessment ||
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
      if (previousAssessment.questions === assessment.questions) {
        if (validationBasis && !validationMatchesRenderedStructure) {
          setReadinessChanged(true);
          setValidationReport(null);
          setValidationError(null);
          setValidationBasis(null);
        }
        reconciledAssessmentRef.current = assessment;
        setReconciledAssessmentForRender(assessment);
        return;
      }
      const previousRecovery = findPositionRecovery(previousAssessment);
      const detectedRecovery = findPositionRecovery(assessment);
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
      if (wasReloadRequired && !uncertainSave) setActionError(null);
      const storedStructureChanged = validationBasis !== null &&
        !validationMatchesRenderedStructure;
      if (storedStructureChanged || (recoveryChanged && !validationRecoveryIsCurrent) || !targetExists) {
        if (storedStructureChanged) {
          setReadinessChanged(true);
        }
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
  }, [activeEditor, assessment, pendingOperation, syncRecoveryFromAssessment, uncertainSave, validationBasis, validationMatchesRenderedStructure, validationRecoveryIsCurrent]);

  function updateReloadRequired(required: boolean) {
    reloadRequiredRef.current = required;
    setIsReloadRequired(required);
  }

  function invalidateValidation() {
    setValidationReport(null);
    setValidationError(null);
    setValidationBasis(null);
  }

  function updateBankWrite(next: BankWrite | null) {
    bankWriteRef.current = next;
    setBankWrite(next);
  }

  function startBankInsert() {
    if (bankWriteRef.current || pendingRef.current || manualAddBlocked || isPublishing || readAiMutationLock?.()) return false;
    const saved = currentSavedStructure().draft;
    if (!saved || saved.id !== assessment.id || saved.created_by !== assessment.created_by ||
        saved.status !== "DRAFT" || saved.curriculum_subject?.id !== assessment.curriculum_subject?.id) return false;
    updateBankWrite({ phase: "inserting", beforeIds: new Set(saved.questions.map(({ id }) => id)) });
    setSuccessMessage(null);
    return true;
  }

  function settleBankFailure(uncertain: boolean) {
    if (!mountedRef.current || bankWriteRef.current?.phase !== "inserting") return;
    updateBankWrite(uncertain ? { phase: "unverified" } : null);
  }

  async function reconcileBankWrite(receiptId = bankWriteRef.current?.receiptId) {
    const controller = beginRequest("reload", true);
    if (!controller) return;
    updateBankWrite({ phase: "reconciling", receiptId });
    try {
      const latest = await safelyLoadLatestAssessment(controller, true);
      if (!requestIsCurrent(controller)) return;
      if (!latest || (receiptId !== undefined && !latest.questions.some((question) => question.id === receiptId))) {
        updateBankWrite({ phase: "unverified", receiptId, verificationFailed: true });
        return;
      }
      updateBankWrite(null);
      setSuccessMessage(receiptId === undefined
        ? "Latest draft reloaded. Review the saved questions before adding again."
        : "Question added from Question Bank.");
    } finally {
      endRequest(controller);
    }
  }

  function acceptBankReceipt(question: QuestionRecord) {
    const operation = bankWriteRef.current;
    if (!mountedRef.current || operation?.phase !== "inserting") return;
    // An authoritative read can confirm the draft without confirming this copy.
    if (operation.beforeIds.has(question.id)) {
      settleBankFailure(true);
      return;
    }
    if (reloadAssessment) {
      void reconcileBankWrite(question.id);
      return;
    }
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
    invalidateValidation();
    setActionError(null);
    setSuccessMessage("Question added from Question Bank.");
    updateBankWrite(null);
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

  function beginRequest(operation: PendingOperation, reconcileBank = false) {
    if (pendingRef.current || isPublishing || !editable || readAiMutationLock?.() || (bankWriteRef.current && !reconcileBank) ||
        (operation !== "reload" && uncertainSave)) return null;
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
    if (unconfirmedCreation) return;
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
    } else {
      focusTargetRef.current = editingId ? `assessment-question-${editingId}` : "assessment-add-question";
    }
    setActiveEditor(null);
  }

  function finishEdit() {
    focusTargetRef.current = editingId ? `assessment-question-${editingId}` : "assessment-add-question";
    setActiveEditor(null);
  }

  function beginEdit(editor: NonNullable<ActiveContentEditor>, question?: QuestionRecord) {
    setEditingSnapshot(question ?? null);
    if (question) setSelectedId(question.id);
    if (editor.kind === "question") focusTargetRef.current = `question-${editor.questionId}-prompt`;
    if (editor.kind === "choice") focusTargetRef.current = `choice-${editor.choiceId}-text`;
    if (editor.kind === "new-choice") focusTargetRef.current = `question-${editor.questionId}-new-choice-text`;
    setActiveEditor(editor);
  }

  function selectQuestion(id: number) {
    if (pendingRef.current || unconfirmedCreation || id === currentQuestion?.id) return;
    if (activeEditor) {
      focusTargetRef.current = "assessment-keep-editing";
      setSwitchToId(id);
      return;
    }
    focusTargetRef.current = `assessment-question-${id}`;
    setSelectedId(id);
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
    requireComplete = false,
  ): Promise<AssessmentDetail | null> {
    const readDraft = async () => {
      const result = await loadAssessment(latestAssessmentRef.current.id, controller.signal);
      return result.ok && result.data.status === "DRAFT" ? result.data : null;
    };
    const refreshed = await (reloadAssessment ? reloadAssessment(controller.signal, requireComplete) : readDraft());
    if (!refreshed || !requestIsCurrent(controller) || refreshed.id !== assessment.id ||
        refreshed.created_by !== assessment.created_by || refreshed.status !== "DRAFT") return null;

    if (!readSavedStructure) {
      localSavedStructureRef.current = observeSavedStructure(localSavedStructureRef.current, refreshed);
    }
    if (validationBasis?.draft &&
        (validationBasis.revision !== currentSavedStructure().revision ||
          !hasSameAuthoringStructure(validationBasis.draft, refreshed))) {
      invalidateValidation();
      setReadinessChanged(true);
    }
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
  ): Promise<AssessmentDetail | null> {
    const refreshed = await safelyLoadLatestAssessment(controller);
    if (!refreshed) {
      if (requestIsCurrent(controller)) requireSaveVerification();
      return null;
    }

    if (findPositionRecovery(refreshed)) {
      await validateSavedAssessment(controller);
      if (!requestIsCurrent(controller)) return null;
    } else {
      setValidationReport(null);
      setValidationError(null);
      setValidationBasis(null);
    }
    if (success) setSuccessMessage(success);
    return refreshed;
  }

  function requireSaveVerification() {
    setUncertainSave(true);
    setActionError("We could not verify the save. Reload the latest saved draft before saving again.");
    focusTargetRef.current = "assessment-authoring-action-error";
  }

  function requireCreationVerification(snapshot: UnconfirmedCreation) {
    setUnconfirmedCreation(snapshot);
    setRecoveryQuestionId(null);
    requireSaveVerification();
  }

  function currentSavedStructure() {
    return readSavedStructure?.() ?? localSavedStructureRef.current;
  }

  async function validateSavedAssessment(
    controller: AbortController,
  ): Promise<AssessmentValidationReport | null> {
    const basis = currentSavedStructure();
    const uncertaintyAtDispatch = readDraftReviewGate?.().revision;
    const readinessBasis = () => {
      const gate = readDraftReviewGate?.();
      if (gate?.needsVerification || gate?.revision !== uncertaintyAtDispatch) return null;
      // An ordinary save can settle without changing structure. Hold any result
      // received during that save until its outcome is resolved.
      return gate?.isSaving ? { ...basis, pendingMetadataRevision: gate.revision } : basis;
    };
    const validationAssessment = basis.draft;
    if (!requestIsCurrent(controller) || !validationAssessment ||
        validationAssessment.id !== assessment.id ||
        validationAssessment.created_by !== assessment.created_by || validationAssessment.status !== "DRAFT") return null;

    const responseIsCurrent = () => {
      if (!requestIsCurrent(controller)) return false;
      const current = currentSavedStructure();
      if (current.draft && current.revision === basis.revision &&
          hasSameAuthoringStructure(validationAssessment, current.draft)) return true;
      invalidateValidation();
      setReadinessChanged(true);
      return false;
    };
    try {
      const result = await validateAssessmentStructure(
        assessment.id,
        controller.signal,
      );
      if (!responseIsCurrent()) return null;
      const acceptedBasis = readinessBasis();
      if (!acceptedBasis) return result.ok ? result.data : null;
      if (!result.ok) {
        setValidationReport(null);
        setValidationError(structureError(result.status));
        setValidationBasis(acceptedBasis);
        return null;
      }

      setValidationReport(result.data);
      setValidationError(null);
      setValidationBasis(acceptedBasis);
      return result.data;
    } catch (reason: unknown) {
      if (
        !responseIsCurrent() ||
        (reason instanceof DOMException && reason.name === "AbortError")
      ) {
        return null;
      }
      const acceptedBasis = readinessBasis();
      if (!acceptedBasis) return null;
      setValidationReport(null);
      setValidationError(structureError(0));
      setValidationBasis(acceptedBasis);
      return null;
    }
  }

  function failedSubmit<TField extends string>(
    result: Extract<AuthoringClientResult<unknown, TField>, { ok: false }>,
    action: "question" | "choice",
  ): EditorSubmitResult<TField> {
    if (result.status === 0 || result.status === 408 || result.status >= 500) {
      requireSaveVerification();
      return { ok: false, fieldErrors: {}, message: null };
    }
    return {
      ok: false,
      fieldErrors: result.fieldErrors,
      message:
        result.nonFieldError ?? safeActionError(result.status, action),
    };
  }

  async function saveNewQuestion(values: Omit<QuestionInput, "position">): Promise<EditorSubmitResult<QuestionInputField>> {
    const controller = beginRequest("save");
    if (!controller) {
      return { ok: false, fieldErrors: {}, message: "A save is already in progress." };
    }
    const snapshot: UnconfirmedCreation = {
      beforeIds: new Set(assessment.questions.map(({ id }) => id)),
      submitted: values,
      refreshed: null,
    };
    try {
      const nextPosition =
        Math.max(0, ...assessment.questions.map((item) => item.position)) + 1;
      const result = await createQuestion(
        assessment.id,
        { ...values, position: nextPosition },
        controller.signal,
      );
      if (!requestIsCurrent(controller)) return { ok: false, fieldErrors: {}, message: null };
      if (!result.ok) {
        if (result.status === 0 || result.status === 408 || result.status >= 500) {
          requireCreationVerification(snapshot);
          return { ok: false, fieldErrors: {}, message: null };
        }
        return failedSubmit(result, "question");
      }
      if (assessment.questions.some((question) => question.id === result.data.id) ||
          result.data.question_type !== values.questionType) {
        requireCreationVerification(snapshot);
        return { ok: false, fieldErrors: {}, message: null };
      }
      confirmedCreation.current = { questionId: result.data.id };
      const reloaded = await reloadSavedAssessment(
        controller,
        "",
      );
      if (!reloaded?.questions.some((question) => question.id === result.data.id)) {
        if (requestIsCurrent(controller)) requireSaveVerification();
        return { ok: false, fieldErrors: {}, message: null };
      }
      confirmedCreation.current = null;
      focusTargetRef.current = `assessment-question-${result.data.id}`;
      setSelectedId(result.data.id);
      setActiveEditor(null);
      setSuccessMessage("Question added.");
      return { ok: true, fieldErrors: {}, message: null };
    } catch {
      if (requestIsCurrent(controller)) requireCreationVerification(snapshot);
      return { ok: false, fieldErrors: {}, message: null };
    } finally {
      endRequest(controller);
    }
  }

  async function saveQuestion(
    questionId: number,
    values: {
      prompt: string;
      points: number;
      explanation?: string;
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
      if (!requestIsCurrent(controller)) return { ok: false, fieldErrors: {}, message: null };
      if (!result.ok) return failedSubmit(result, "question");
      if (result.data.id !== questionId) {
        requireSaveVerification();
        return { ok: false, fieldErrors: {}, message: null };
      }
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
      if (requestIsCurrent(controller)) requireSaveVerification();
      return { ok: false, fieldErrors: {}, message: null };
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
      if (!requestIsCurrent(controller)) return { ok: false, fieldErrors: {}, message: null };
      if (!result.ok) return failedSubmit(result, "choice");
      if (question.choices.some((choice) => choice.id === result.data.id)) {
        requireSaveVerification();
        return { ok: false, fieldErrors: {}, message: null };
      }
      confirmedCreation.current = { questionId, choiceId: result.data.id };
      const reloaded = await reloadSavedAssessment(
        controller,
        "",
      );
      if (!reloaded?.questions.find((item) => item.id === questionId)?.choices.some((choice) => choice.id === result.data.id)) {
        if (requestIsCurrent(controller)) requireSaveVerification();
        return { ok: false, fieldErrors: {}, message: null };
      }
      confirmedCreation.current = null;
      finishEdit();
      setSuccessMessage("Answer choice added.");
      return { ok: true, fieldErrors: {}, message: null };
    } catch (reason: unknown) {
      if (reason instanceof DOMException && reason.name === "AbortError") {
        return { ok: false, fieldErrors: {}, message: null };
      }
      if (requestIsCurrent(controller)) requireSaveVerification();
      return { ok: false, fieldErrors: {}, message: null };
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
      if (!requestIsCurrent(controller)) return { ok: false, fieldErrors: {}, message: null };
      if (!result.ok) return failedSubmit(result, "choice");
      if (result.data.id !== choiceId) {
        requireSaveVerification();
        return { ok: false, fieldErrors: {}, message: null };
      }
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
      if (requestIsCurrent(controller)) requireSaveVerification();
      return { ok: false, fieldErrors: {}, message: null };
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
    requireComplete = false,
  ): Promise<AssessmentDetail | null> {
    try {
      return await loadLatestAssessment(controller, requireComplete);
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
    setSelectedId(next?.id ?? null);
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
    if (target.kind === "question") {
      focusAfterQuestionRemoval(latest, target.question.position);
    }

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
      if (target.kind === "choice") {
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
    if (unconfirmedCreation) setUnconfirmedCreation({ ...unconfirmedCreation, refreshed: null });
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

      if (unconfirmedCreation) {
        setUnconfirmedCreation({ ...unconfirmedCreation, refreshed: latest });
        setRecoveryQuestionId(null);
        setActionError(null);
        focusTargetRef.current = "assessment-create-recovery";
        return;
      }

      const creation = confirmedCreation.current;
      if (creation) {
        const question = latest.questions.find((item) => item.id === creation.questionId);
        if (!question || (creation.choiceId && !question.choices.some((choice) => choice.id === creation.choiceId))) {
          requireSaveVerification();
          return;
        }
        setSelectedId(creation.questionId);
        setActiveEditor(null);
        confirmedCreation.current = null;
      } else if (!uncertainSave) {
        setActiveEditor(null);
      }
      setUncertainSave(false);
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
      setSuccessMessage(uncertainSave && !creation
        ? "Latest draft reloaded. Review the saved content before deciding whether to save again."
        : "Latest draft reloaded.");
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
        if (!unset.ok || unset.data.id !== currentCorrect.id || unset.data.is_correct) {
          throw new Error("correct-choice-update-failed");
        }
      }

      const set = await updateChoiceCorrectness(
        assessment.id,
        question.id,
        selected.id,
        { is_correct: true },
        controller.signal,
      );
      if (!set.ok || set.data.id !== selected.id || !set.data.is_correct) {
        throw new Error("correct-choice-update-failed");
      }

      completed = Boolean(await reloadSavedAssessment(
        controller,
        "Correct answer updated.",
      ));
    } catch (reason: unknown) {
      if (
        controller.signal.aborted ||
        (reason instanceof DOMException && reason.name === "AbortError")
      ) {
        return;
      }
      if (requestIsCurrent(controller)) requireSaveVerification();
    } finally {
      if (!completed && mountedRef.current) setSuccessMessage(null);
      endRequest(controller);
    }
  }

  async function checkStructure() {
    const gate = readDraftReviewGate?.();
    if (decisionBlocked || bankWriteRef.current || gate?.isSaving || gate?.needsVerification) return;
    const controller = beginRequest("structure");
    if (!controller) return;
    invalidateValidation();
    setReadinessChanged(false);
    onCheckReadiness?.();
    try {
      await validateSavedAssessment(controller);
    } finally {
      endRequest(controller);
    }
  }

  function reviewQuestion(questionId: number) {
    if (pendingRef.current || unconfirmedCreation || !questions.some((question) => question.id === questionId)) return;
    onOpenQuestions?.();
    if (questionId === selectedQuestion?.id) {
      focusTargetRef.current = `assessment-question-${questionId}`;
    } else {
      selectQuestion(questionId);
    }
  }

  const canAddFromBank = assessment.status === "DRAFT" && Boolean(assessment.curriculum_subject);
  const reviewBlocked = batchLocked || isPending || bankWrite !== null || uncertainSave || isReloadRequired || activeEditor !== null;
  const decisionBlocked = reviewBlocked || draftReviewNotice !== null;
  const manualAddBlocked = !editable || reviewBlocked;
  useImperativeHandle(ref, () => ({
    canStartAiMutation: () => !manualAddBlocked && !bankWriteRef.current && !pendingRef.current && !isPublishing,
  }));
  const recoveredDraft = unconfirmedCreation?.refreshed;
  const recoveryIsCurrent = Boolean(recoveredDraft && hasSameAuthoringStructure(recoveredDraft, assessment));

  function resolveCreation(choice: "saved" | "discard" | "retry") {
    if (!editable || pendingRef.current || !unconfirmedCreation?.refreshed ||
        !hasSameAuthoringStructure(unconfirmedCreation.refreshed, latestAssessmentRef.current)) return;
    if (choice === "saved") {
      if (!unconfirmedCreation.refreshed.questions.some((question) => question.id === recoveryQuestionId)) return;
      setSelectedId(recoveryQuestionId);
    }
    if (choice === "retry") {
      focusTargetRef.current = "new-question-prompt";
    } else {
      finishEdit();
      if (choice === "saved") focusTargetRef.current = `assessment-question-${recoveryQuestionId}`;
    }
    setUnconfirmedCreation(null);
    setRecoveryQuestionId(null);
    setUncertainSave(false);
    setActionError(null);
  }

  const bankFeedback = bankWrite ? (
    <div className="mt-3 space-y-2 text-sm text-muted-foreground">
      <p role="status">{bankWrite.phase === "inserting"
        ? "Copying the selected Question Bank item. Readiness and publishing are on hold."
        : bankWrite.phase === "reconciling"
          ? bankWrite.receiptId !== undefined ? "Copy received. Checking the saved draft for the new question." : "Checking the saved draft for the result of the insertion."
          : bankWrite.verificationFailed
            ? "The latest saved draft could not be verified. Reload the saved draft before adding questions, checking readiness, or publishing."
            : "The Question Bank insertion could not be verified. Reload the saved draft before adding questions, checking readiness, or publishing."}</p>
      {bankWrite.phase === "unverified" ? (
        <Button type="button" variant="outline" className="min-h-11" onClick={() => void reconcileBankWrite()}>
          Reload latest draft
        </Button>
      ) : null}
    </div>
  ) : null;
  const reviewHold = uncertainSave
    ? "The last save could not be confirmed. Resolve it in Questions before checking readiness or publishing."
    : isReloadRequired
      ? "Verify the latest saved draft in Questions before checking readiness or publishing."
      : batchLocked
        ? "Resolve the reviewed-question batch in Questions before checking readiness or publishing."
        : isPending
          ? "Wait for the saved draft update before checking readiness or publishing."
          : "Finish any open work in Questions before checking readiness or publishing.";

  return (
    <>
      <section id="assessment-section-questions" aria-label="Questions" tabIndex={-1}
        hidden={!questionsVisible} className="min-w-0 scroll-mt-24">
      <div className="grid gap-6">
      <section className="rounded-2xl border border-sky-100 bg-card p-5 shadow-[0_18px_42px_-34px_rgba(15,23,42,0.35)] sm:p-7 dark:border-sky-900/40 dark:shadow-none">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <h2 className="text-xl font-semibold text-foreground">Questions</h2>
          {assessment.status === "DRAFT" ? (
            <Button ref={addTriggerRef} id="assessment-add-question" type="button" size="lg"
              aria-expanded={addOptionsOpen} aria-controls="assessment-add-options"
              onClick={() => setAddOptionsOpen((open) => !open)}
              className="h-11 rounded-xl bg-sky-900 px-4 text-white hover:bg-sky-800 dark:bg-sky-500 dark:text-sky-950 dark:hover:bg-sky-400">
              <ListPlus aria-hidden="true" className="size-4" />
              Add questions
            </Button>
          ) : null}
        </div>
        <div id="assessment-add-options" hidden={!addOptionsOpen}>
          <div className="mt-4 flex flex-wrap gap-2 rounded-xl border border-border bg-muted/30 p-3"
            onKeyDown={(event) => {
              if (event.key !== "Escape") return;
              setAddOptionsOpen(false);
              addTriggerRef.current?.focus();
            }}>
            <Button type="button" variant="outline" className="min-h-11" disabled={manualAddBlocked}
              onClick={() => {
                setAddOptionsOpen(false);
                focusTargetRef.current = "assessment-new-question-heading";
                beginEdit({ kind: "new-question" });
              }}>Add blank question</Button>
            {canAddFromBank ? (
              <Button type="button" variant="outline" className="min-h-11" disabled={manualAddBlocked}
                onClick={() => { setAddOptionsOpen(false); setBankSelectorOpen(true); }}>Add from Question Bank</Button>
            ) : null}
            {onOpenAi ? (
              <>
                <Button type="button" variant="outline" className="min-h-11"
                  onClick={() => { setAddOptionsOpen(false); onOpenAi("topic"); }}>Generate with AI</Button>
                <Button type="button" variant="outline" className="min-h-11"
                  onClick={() => { setAddOptionsOpen(false); onOpenAi("document"); }}>Upload learning material</Button>
              </>
            ) : null}
          </div>
        </div>

        <fieldset disabled={batchLocked} className="min-w-0">
        {questionsVisible ? bankFeedback : null}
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
              {uncertainSave || (isReloadRequired && !effectiveRecovery) ? (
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

        <div className={`mt-6 grid min-w-0 items-start gap-4 ${questions.length ? "lg:grid-cols-[minmax(12rem,16rem)_minmax(0,1fr)]" : ""}`}>
          {questions.length ? <AssessmentQuestionNavigator questions={questions}
            selectedId={activeEditor?.kind === "new-question" ? null : selectedQuestion?.id ?? null}
            disabled={isPending || switchToId !== null || unconfirmedCreation !== null}
            issues={new Set(questions.filter((question) => issuesFor(question).length).map((question) => question.id))}
            onSelect={selectQuestion} /> : null}
          <div className="min-w-0">
          {switchToId !== null ? (
            <div className="mb-4 rounded-xl border border-border p-4" role="group" aria-label="Change question">
              <p className="text-sm">Switching questions would discard the work in this editor.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button id="assessment-keep-editing" type="button" variant="outline" className="min-h-11" onClick={() => {
                  focusTargetRef.current = editingId ? `assessment-question-${editingId}` : "assessment-new-question-heading";
                  setSwitchToId(null);
                }}>Keep editing</Button>
                <Button type="button" className="min-h-11" onClick={() => {
                  focusTargetRef.current = `assessment-question-${switchToId}`;
                  setSelectedId(switchToId);
                  setActiveEditor(null);
                  setSwitchToId(null);
                }}>Discard and switch</Button>
              </div>
            </div>
          ) : null}
          {missingEditTarget ? <p role="alert" className="mb-3 text-sm text-destructive">
            This item is no longer in the saved draft. Your entries remain available until you cancel.
          </p> : null}
          {activeEditor?.kind === "new-question" ? (
            <>
            {unconfirmedCreation ? (
              <div id="assessment-create-recovery" aria-label="Question save recovery" role="region" tabIndex={-1}
                className="mb-4 space-y-3 rounded-xl border border-border bg-muted/30 p-4 text-sm">
                <p className="font-medium">{recoveryIsCurrent
                  ? "Latest draft reloaded. Compare the submitted question with the saved questions."
                  : "The question may already be saved. Reload the latest saved draft to review it."}</p>
                <p className="whitespace-pre-wrap break-words">Submitted prompt: {unconfirmedCreation.submitted.prompt}</p>
                {recoveryIsCurrent && recoveredDraft ? (
                  <>
                    <label htmlFor="assessment-recovered-question" className="block font-medium">Saved question</label>
                    <select id="assessment-recovered-question" value={recoveryQuestionId ?? ""}
                      className="block min-h-11 w-full rounded-xl border border-input bg-background px-3"
                      onChange={(event) => setRecoveryQuestionId(Number(event.target.value) || null)}>
                      <option value="">Select a saved question</option>
                      {orderedByPosition(recoveredDraft.questions).map((question) => (
                        <option key={question.id} value={question.id}>
                          {question.position}. {question.prompt}{unconfirmedCreation.beforeIds.has(question.id) ? "" : " (new since save started)"}
                        </option>
                      ))}
                    </select>
                    <p>Starting a new attempt could create a duplicate. Your form entries are kept if you allow another attempt.</p>
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" variant="outline" className="min-h-11 whitespace-normal" disabled={recoveryQuestionId === null}
                        onClick={() => resolveCreation("saved")}>Use selected saved question and discard input</Button>
                      <Button type="button" variant="outline" className="min-h-11" onClick={() => resolveCreation("discard")}>Discard local input</Button>
                      <Button type="button" variant="outline" className="min-h-11" onClick={() => resolveCreation("retry")}>Allow a new attempt</Button>
                    </div>
                  </>
                ) : !actionError ? (
                  <Button type="button" variant="outline" className="min-h-11" disabled={isPending}
                    onClick={() => void reloadAuthoritativeDraft()}>Reload latest draft</Button>
                ) : null}
              </div>
            ) : null}
            <NewQuestionEditor
              availableSkills={availableSkills}
              emptySkillsMessage={emptySkillsMessage}
              isPending={isPending}
              isSaveBlocked={uncertainSave || switchToId !== null || !editable}
              isCancelBlocked={unconfirmedCreation !== null}
              onCancel={cancelActiveEditor}
              onSave={saveNewQuestion}
            />
            </>
          ) : null}

          {!selectedQuestion &&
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

          {selectedQuestion && activeEditor?.kind !== "new-question" ? (
            <AssessmentQuestionEditor
              key={selectedQuestion.id}
              question={selectedQuestion}
              availableSkills={availableSkills}
              skillLoadState={skillLoadState}
              emptySkillsMessage={emptySkillsMessage}
              activeEditor={activeEditor}
              isPending={isPending}
              isContentDisabled={!editable || isReloadRequired || uncertainSave || missingEditTarget || switchToId !== null}
              isRemovalDisabled={effectiveRecovery !== null}
              structureIssues={issuesFor(selectedQuestion)}
              onStartEditQuestion={() =>
                beginEdit({ kind: "question", questionId: selectedQuestion.id }, selectedQuestion)
              }
              onStartRemoveQuestion={() =>
                startQuestionRemoval(selectedQuestion.id)
              }
              onStartAddChoice={() =>
                beginEdit({ kind: "new-choice", questionId: selectedQuestion.id }, selectedQuestion)
              }
              onStartEditChoice={(choiceId) =>
                beginEdit({
                  kind: "choice",
                  questionId: selectedQuestion.id,
                  choiceId,
                }, selectedQuestion)
              }
              onStartRemoveChoice={(choiceId) =>
                startChoiceRemoval(selectedQuestion.id, choiceId)
              }
              onCancelEditor={cancelActiveEditor}
              onFinishEdit={finishEdit}
              onConfirmRemoveQuestion={() =>
                void removeSavedItem({ kind: "question", question: selectedQuestion })
              }
              onConfirmRemoveChoice={(choice) =>
                void removeSavedItem({ kind: "choice", question: selectedQuestion, choice })
              }
              onSaveQuestion={(values) => saveQuestion(selectedQuestion.id, values)}
              onAddChoice={(text) => saveNewChoice(selectedQuestion.id, text)}
              onSaveChoice={(choiceId, text) =>
                saveChoice(selectedQuestion.id, choiceId, text)
              }
              onSetCorrect={(choice) =>
                void setCorrectChoice(selectedQuestion.id, choice)
              }
            />
          ) : null}
          </div>
        </div>
        </fieldset>
      </section>
      {aiAssistant}
      </div>
      </section>

      {assessment.status === "DRAFT" && assessment.curriculum_subject ? (
        <QuestionBankSelectorDialog
          open={bankSelectorOpen}
          visible={questionsVisible}
          returnFocus={addTriggerRef}
          assessmentId={assessment.id}
          curriculumSubjectId={assessment.curriculum_subject.id}
          onOpenChange={setBankSelectorOpen}
          onInsertStart={startBankInsert}
          onInsertFailure={settleBankFailure}
          onInserted={acceptBankReceipt}
        />
      ) : null}

      <section id="assessment-section-publish" aria-label="Review and publish" tabIndex={-1}
        hidden={section !== "publish"} className="min-w-0 scroll-mt-24">
        <h2 className="text-xl font-semibold text-foreground">Review and publish</h2>
        <p className="mt-1 text-sm text-muted-foreground">Review the saved draft and delivery settings before publishing.</p>
        <div className="@container mt-4">
          <div className="grid min-w-0 items-start gap-4 @min-[48rem]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <AssessmentReviewOverview assessment={assessment} savedTracking={savedTracking}
              deliveryUnverified={draftReviewNotice !== null} />
            <AssessmentStructureValidation
              report={visibleValidationReport}
              error={visibleValidationError}
              isPending={pendingOperation === "structure" && draftReviewNotice === null}
              isDisabled={!editable || decisionBlocked}
              onCheck={() => void checkStructure()}
              onPublish={() => {
                if (!editable || decisionBlocked || pendingRef.current || bankWriteRef.current || isPublishing) return;
                onPublish();
              }}
              isPublishing={isPublishing}
              publishReport={draftReviewNotice === null && publishReportIsCurrent ? publishReport : null}
              publishError={publishError}
              onReviewQuestion={reviewQuestion}
              questions={questions}
              feedback={section === "publish" && (draftReviewNotice || bankWrite || reviewNeedsCheck ||
                (decisionBlocked && pendingOperation !== "structure")) ? (
                <div className="mt-3 rounded-lg border border-border bg-muted/30 px-3 py-2 text-sm text-muted-foreground">
                  {bankFeedback}
                  {draftReviewNotice ? <p role="status">{draftReviewNotice}</p> : null}
                  {draftReviewRecovery ? (
                    <Button type="button" variant="outline" className="mt-2 min-h-11"
                      onClick={draftReviewRecovery.onCheck}>{draftReviewRecovery.label}</Button>
                  ) : null}
                  {reviewBlocked && !bankWrite && pendingOperation !== "structure" ? <p role="status">{reviewHold}</p> : null}
                  {reviewNeedsCheck && draftReviewNotice === null ? <p role="status">The saved draft changed. Check readiness again.</p> : null}
                </div>
              ) : null}
            />
          </div>
        </div>
      </section>
    </>
  );
}
