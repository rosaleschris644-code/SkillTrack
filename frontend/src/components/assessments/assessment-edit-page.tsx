"use client";

import { ArrowLeft, CircleAlert, CircleCheck, LoaderCircle, RotateCw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";

import {
  AssessmentAiQuestionAssistant,
  type AssessmentAiQuestionAssistantHandle,
  type AssessmentCurriculumContext,
} from "@/components/assessments/assessment-ai-question-assistant";
import { AssessmentMetadataForm } from "@/components/assessments/assessment-metadata-form";
import { AssessmentQuestionAuthoring, type AssessmentQuestionAuthoringHandle } from "@/components/assessments/assessment-question-authoring";
import type { SkillLoadState } from "@/components/assessments/assessment-question-editor";
import { AssessmentStatusBadge } from "@/components/assessments/assessment-status-badge";
import { useAuth } from "@/components/auth/use-auth";
import { Button, buttonVariants } from "@/components/ui/button";
import { OperationalPage } from "@/components/workspace/operational-page";
import { loadSkillList } from "@/lib/academics/client";
import type { SkillRecord } from "@/lib/academics/types";
import {
  loadAssessment,
  parseAssessmentRouteId,
  publishAssessment,
} from "@/lib/assessments/client";
import {
  observeSavedStructure,
  type AssessmentDetail,
  type AssessmentValidationReport,
  type QuestionRecord,
  type SavedStructureObservation,
} from "@/lib/assessments/types";

function editLoadError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "You do not have permission to edit this assessment.";
  }
  if (status === 404) {
    return "This draft assessment is unavailable or no longer editable.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not load this assessment draft. Please try again.";
}

function publishError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "Publishing is available only to teachers and administrators.";
  }
  if (status === 404) {
    return "This draft assessment is unavailable or no longer editable.";
  }
  if (status === 0 || status === 408 || status >= 500) {
    return "We could not confirm publication. Check the assessment status in Assessments before trying again.";
  }
  if (status === 409) return "The assessment changed before publication. Check its current status in Assessments.";
  return "We could not publish this assessment. Please try again.";
}

function skillLoadError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "Compatible Skills are unavailable for this assessment.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not load compatible Skills. Please try again.";
}

interface AssessmentEditPageProps {
  assessmentId: string;
  created: boolean;
}

export function AssessmentEditPage({ assessmentId, created }: AssessmentEditPageProps) {
  const { status, user, isLoggingOut } = useAuth();
  if (status !== "authenticated" || user?.role !== "TEACHER" || isLoggingOut) return null;

  const id = parseAssessmentRouteId(assessmentId);
  return <DraftEditor key={`${user.id}:${id ?? "invalid"}`} assessmentId={id} ownerId={user.id} created={created} />;
}

function isAccessFailure(status: number) {
  return status === 401 || status === 403 || status === 404;
}

function compareMetadataVersions(incoming: string, saved: string) {
  const iso = /T\d{2}:\d{2}:\d{2}(?:\.(\d{1,6}))?(?:Z|[+-]\d{2}:\d{2})$/;
  const left = iso.exec(incoming);
  const right = iso.exec(saved);
  if (!left || !right) return 0;
  const elapsed = Date.parse(incoming) - Date.parse(saved);
  return Number.isFinite(elapsed)
    ? elapsed || Number((left[1] ?? "").padEnd(6, "0")) - Number((right[1] ?? "").padEnd(6, "0"))
    : 0;
}

function detailMetadata(draft: AssessmentDetail) {
  return JSON.stringify(draft, (key, value: unknown) =>
    key === "questions" || key === "total_points" || key === "updated_at" ? undefined : value,
  );
}

function sameQuestionSnapshot(left: AssessmentDetail, right: AssessmentDetail) {
  return left.total_points === right.total_points && (
    left.questions === right.questions || JSON.stringify(left.questions) === JSON.stringify(right.questions)
  );
}

type DraftReadBasis = { draft: AssessmentDetail | null; questionObservation: number };
type ReconciliationState = "unconfirmed" | "pending" | "failed" | null;
type DraftReconciliation = { phase: ReconciliationState; revision: number };

const editorSections = [
  { id: "details", label: "Details and settings" },
  { id: "questions", label: "Questions" },
  { id: "publish", label: "Review and publish" },
] as const;

export type AssessmentEditorSection = (typeof editorSections)[number]["id"];

function editorSectionHref(section: AssessmentEditorSection) {
  return `#assessment-editor-${section}`;
}

function readEditorSection(): AssessmentEditorSection {
  return editorSections.find(({ id }) => editorSectionHref(id) === window.location.hash)?.id ?? "details";
}

function subscribeToEditorSection(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  window.addEventListener("popstate", onChange);
  return () => {
    window.removeEventListener("hashchange", onChange);
    window.removeEventListener("popstate", onChange);
  };
}

function DraftEditor({ assessmentId, ownerId, created }: {
  assessmentId: number | null;
  ownerId: number;
  created: boolean;
}) {
  const router = useRouter();
  const section = useSyncExternalStore(subscribeToEditorSection, readEditorSection, () => "details" as const);
  const lastVisibleSection = useRef<AssessmentEditorSection | null>(null);
  const aiAssistantRef = useRef<AssessmentAiQuestionAssistantHandle>(null);
  const questionAuthoringRef = useRef<AssessmentQuestionAuthoringHandle>(null);
  const [savedStructure, setSavedStructure] = useState<SavedStructureObservation>({ draft: null, revision: 0 });
  const assessment = savedStructure.draft;
  useLayoutEffect(() => {
    if (!assessment || lastVisibleSection.current === section) return;
    if (lastVisibleSection.current !== null || window.location.hash === editorSectionHref(section)) {
      document.getElementById(`assessment-section-${section}`)?.focus();
    }
    lastVisibleSection.current = section;
  }, [section, assessment]);
  const [loadError, setLoadError] = useState<{ status: number; message: string } | null>(null);
  const [isLoading, setIsLoading] = useState(Boolean(assessmentId));
  const [requestVersion, setRequestVersion] = useState(0);
  const [successMessage, setSuccessMessage] = useState<string | null>(
    created ? "Draft ready for editing." : null,
  );
  const [manualSkills, setManualSkills] = useState<SkillRecord[]>([]);
  const [manualSkillState, setManualSkillState] =
    useState<SkillLoadState>("loading");
  const [manualSkillError, setManualSkillError] = useState<string | null>(null);
  const [manualSkillStateContext, setManualSkillStateContext] = useState<
    string | null
  >(null);
  const [manualSkillRetry, setManualSkillRetry] = useState(0);
  const [isPublishing, setIsPublishing] = useState(false);
  const [batchLocked, setBatchLocked] = useState(false);
  const aiMutationLock = useRef(false);
  const updateAiMutationLock = useCallback((locked: boolean) => {
    aiMutationLock.current = locked;
    setBatchLocked(locked);
  }, []);
  const readAiMutationLock = useCallback(() => aiMutationLock.current, []);
  const [isSavingMetadata, setIsSavingMetadata] = useState(false);
  const [savedTracking, setSavedTracking] = useState<boolean | null>(null);
  const [draftReconciliation, setDraftReconciliation] = useState<DraftReconciliation>({ phase: null, revision: 0 });
  const reconciliation = draftReconciliation.phase;
  const batchRefreshControllerRef = useRef<AbortController | null>(null);
  const publishControllerRef = useRef<AbortController | null>(null);
  const activeRef = useRef(true);
  const editorAccessRef = useRef(true);
  const accessEpochRef = useRef(0);
  const savedStructureRef = useRef(savedStructure);
  const questionObservationRef = useRef(0);
  const metadataSaveBasisRef = useRef<DraftReadBasis | null>(null);
  const reconciliationRef = useRef(draftReconciliation);
  useLayoutEffect(() => {
    activeRef.current = true;
    return () => {
      activeRef.current = false;
      batchRefreshControllerRef.current?.abort();
      publishControllerRef.current?.abort();
    };
  }, []);
  const [publishReport, setPublishReport] =
    useState<AssessmentValidationReport | null>(null);
  const [publishReportBasis, setPublishReportBasis] = useState<SavedStructureObservation | null>(null);
  const [publishFailure, setPublishFailure] = useState<string | null>(null);
  const generationRef = useRef(0);
  const manualSkillGenerationRef = useRef(0);
  const publishingRef = useRef(false);
  const manualAssessmentId = assessment?.id;
  const manualCurriculumSubjectId = assessment?.curriculum_subject?.id;
  const manualSkillContext = manualAssessmentId
    ? `${manualAssessmentId}:${manualCurriculumSubjectId ?? "global"}`
    : null;
  const manualSkillsForCurrentContext =
    manualSkillStateContext === manualSkillContext ? manualSkills : [];
  const manualSkillStateForCurrentContext =
    manualSkillStateContext === manualSkillContext
      ? manualSkillState
      : "loading";
  const manualSkillErrorForCurrentContext =
    manualSkillStateContext === manualSkillContext ? manualSkillError : null;

  const readSavedStructure = useCallback(() => savedStructureRef.current, []);

  // This gate tracks metadata work separately from accepted structure revisions.
  const readDraftReviewGate = useCallback(() => ({
    isSaving: metadataSaveBasisRef.current !== null,
    needsVerification: reconciliationRef.current.phase !== null,
    revision: reconciliationRef.current.revision,
  }), []);

  const updateReconciliation = useCallback((phase: ReconciliationState) => {
    const previous = reconciliationRef.current;
    const revision = previous.phase === null && phase !== null ? previous.revision + 1 : previous.revision;
    const next = { phase, revision };
    reconciliationRef.current = next;
    setDraftReconciliation(next);
  }, []);

  const commitDraft = useCallback((draft: AssessmentDetail | null) => {
    // Observe each accepted draft before React can batch it with a later one.
    const observation = observeSavedStructure(savedStructureRef.current, draft);
    savedStructureRef.current = observation;
    setSavedStructure(observation);
  }, []);

  const invalidateDraft = useCallback((status: number) => {
    editorAccessRef.current = false;
    accessEpochRef.current += 1;
    generationRef.current += 1;
    batchRefreshControllerRef.current?.abort();
    publishControllerRef.current?.abort();
    commitDraft(null);
    updateReconciliation(null);
    metadataSaveBasisRef.current = null;
    setIsSavingMetadata(false);
    setSavedTracking(null);
    setIsLoading(false);
    publishingRef.current = false;
    updateAiMutationLock(false);
    setIsPublishing(false);
    setPublishReport(null);
    setPublishFailure(null);
    setSuccessMessage(null);
    setLoadError({ status, message: editLoadError(status) });
  }, [commitDraft, updateAiMutationLock, updateReconciliation]);

  const captureBasis = useCallback((): DraftReadBasis => ({
    draft: savedStructureRef.current.draft,
    questionObservation: questionObservationRef.current,
  }), []);

  // Assessment.updated_at describes row writes. Question edits and the
  // separately saved tracking policy do not use it as a shared version.
  const acceptDetail = useCallback((incoming: AssessmentDetail, basis: DraftReadBasis, source: "read" | "save" = "read") => {
    const current = savedStructureRef.current.draft;
    if (!current) {
      questionObservationRef.current += 1;
      commitDraft(incoming);
      return { draft: incoming, needsRead: false, metadataAmbiguous: false, metadataOlder: false, questionsCurrent: true };
    }

    const versionOrder = compareMetadataVersions(incoming.updated_at, current.updated_at);
    const metadataChanged = detailMetadata(incoming) !== detailMetadata(current);
    const metadataAmbiguous = metadataChanged && versionOrder === 0 &&
      (!basis.draft || basis.draft.updated_at !== current.updated_at ||
        detailMetadata(basis.draft) !== detailMetadata(current));
    const questionChanged = !sameQuestionSnapshot(incoming, current);
    const questionsAmbiguous = questionChanged && basis.questionObservation !== questionObservationRef.current;
    const metadata = versionOrder < 0 || metadataAmbiguous ? current : incoming;
    const content = questionChanged && !questionsAmbiguous ? incoming : current;
    const draft = { ...metadata, questions: content.questions, total_points: content.total_points };
    if (!questionsAmbiguous && (source === "read" || questionChanged)) questionObservationRef.current += 1;
    commitDraft(draft);
    return {
      draft,
      needsRead: metadataAmbiguous || questionsAmbiguous,
      metadataAmbiguous,
      metadataOlder: versionOrder < 0,
      questionsCurrent: !questionsAmbiguous,
    };
  }, [commitDraft]);

  const requestReconciliation = useCallback(() => {
    if (reconciliationRef.current.phase === null) updateReconciliation("pending");
  }, [updateReconciliation]);

  function verifySavedDraft() {
    if (!activeRef.current || !editorAccessRef.current || metadataSaveBasisRef.current) return;
    if (reconciliationRef.current.phase === "unconfirmed" || reconciliationRef.current.phase === "failed") {
      updateReconciliation("pending");
    }
  }

  const isOwnedDraft = useCallback((draft: AssessmentDetail) =>
    draft.id === assessmentId && draft.created_by === ownerId && draft.status === "DRAFT",
  [assessmentId, ownerId]);

  useEffect(() => {
    if (!assessmentId) {
      return;
    }

    const controller = new AbortController();
    const generation = generationRef.current + 1;
    generationRef.current = generation;
    const basis = captureBasis();
    void loadAssessment(assessmentId, controller.signal)
      .then((result) => {
        if (controller.signal.aborted || !activeRef.current || generationRef.current !== generation) {
          return;
        }
        if (result.ok && isOwnedDraft(result.data)) {
          editorAccessRef.current = true;
          if (acceptDetail(result.data, basis).needsRead) requestReconciliation();
          setLoadError(null);
        } else {
          const status = result.ok ? 404 : result.status;
          if (isAccessFailure(status)) invalidateDraft(status);
          else setLoadError({ status, message: editLoadError(status) });
        }
      })
      .catch((reason: unknown) => {
        if (
          controller.signal.aborted ||
          (reason instanceof DOMException && reason.name === "AbortError") ||
          generationRef.current !== generation
        ) {
          return;
        }
        setLoadError({ status: 0, message: editLoadError(0) });
      })
      .finally(() => {
        if (!controller.signal.aborted && generationRef.current === generation) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [assessmentId, requestVersion, invalidateDraft, isOwnedDraft, acceptDetail, captureBasis, requestReconciliation]);

  const reloadDraft = useCallback(async (signal: AbortSignal, isCurrent: () => boolean = () => true) => {
    if (!assessmentId || !editorAccessRef.current || !activeRef.current) return null;
    const basis = captureBasis();
    const accessEpoch = accessEpochRef.current;
    const result = await loadAssessment(assessmentId, signal);
    if (signal.aborted || !editorAccessRef.current || !activeRef.current ||
        accessEpochRef.current !== accessEpoch || !isCurrent()) return null;
    if (!result.ok || !isOwnedDraft(result.data)) {
      const status = result.ok ? 404 : result.status;
      if (isAccessFailure(status)) invalidateDraft(status);
      return null;
    }
    return acceptDetail(result.data, basis);
  }, [assessmentId, isOwnedDraft, acceptDetail, captureBasis, invalidateDraft]);

  useEffect(() => {
    if (reconciliation !== "pending" || isSavingMetadata) return;
    const controller = new AbortController();
    void Promise.resolve()
      .then(() => controller.signal.aborted ? null : reloadDraft(controller.signal))
      .then((result) => {
        if (controller.signal.aborted || !editorAccessRef.current) return;
        updateReconciliation(result && !result.needsRead && !result.metadataOlder ? null : "failed");
      })
      .catch(() => {
        if (!controller.signal.aborted && editorAccessRef.current) updateReconciliation("failed");
      });
    return () => controller.abort();
  }, [reconciliation, isSavingMetadata, reloadDraft, updateReconciliation]);

  useEffect(() => {
    if (!manualAssessmentId || !manualSkillContext) return;

    const controller = new AbortController();
    const generation = manualSkillGenerationRef.current + 1;
    manualSkillGenerationRef.current = generation;
    const filter = manualCurriculumSubjectId
      ? { curriculumSubjectId: manualCurriculumSubjectId }
      : {};
    void loadSkillList(controller.signal, filter)
      .then((result) => {
        if (
          controller.signal.aborted ||
          manualSkillGenerationRef.current !== generation
        ) {
          return;
        }
        if (!result.ok && result.status === 401) {
          invalidateDraft(result.status);
          return;
        }
        setManualSkillStateContext(manualSkillContext);
        if (result.ok) {
          setManualSkills(result.data);
          setManualSkillState("loaded");
          setManualSkillError(null);
          return;
        }
        setManualSkills([]);
        setManualSkillState("error");
        setManualSkillError(skillLoadError(result.status));
      })
      .catch((reason: unknown) => {
        if (
          controller.signal.aborted ||
          (reason instanceof DOMException && reason.name === "AbortError") ||
          manualSkillGenerationRef.current !== generation
        ) {
          return;
        }
        setManualSkillStateContext(manualSkillContext);
        setManualSkills([]);
        setManualSkillState("error");
        setManualSkillError(skillLoadError(0));
      });

    return () => controller.abort();
  }, [
    manualAssessmentId,
    manualCurriculumSubjectId,
    manualSkillContext,
    manualSkillRetry,
    invalidateDraft,
  ]);

  async function handlePublish() {
    if (!assessment || !activeRef.current || !editorAccessRef.current || publishingRef.current || readAiMutationLock() ||
        metadataSaveBasisRef.current || reconciliationRef.current.phase !== null) {
      return;
    }

    const savedAtDispatch = readSavedStructure();
    publishingRef.current = true;
    setIsPublishing(true);
    setPublishReport(null);
    setPublishFailure(null);
    setSuccessMessage(null);

    const controller = new AbortController();
    publishControllerRef.current = controller;
    try {
      const result = await publishAssessment(assessment.id, controller.signal);
      if (controller.signal.aborted || !activeRef.current || !editorAccessRef.current) return;
      if (result.ok) {
        router.push("/workspace/assessments?published=1");
        return;
      }
      if (isAccessFailure(result.status)) {
        invalidateDraft(result.status);
        return;
      }
      if (result.report && !result.report.valid) {
        setPublishReportBasis(savedAtDispatch);
        setPublishReport(result.report);
        return;
      }
      setPublishFailure(publishError(result.status));
    } catch (reason: unknown) {
      if (controller.signal.aborted || !activeRef.current ||
        (reason instanceof DOMException && reason.name === "AbortError")) {
        return;
      }
      setPublishFailure(publishError(0));
    } finally {
      if (publishControllerRef.current === controller) {
        publishingRef.current = false;
        if (activeRef.current && !controller.signal.aborted) setIsPublishing(false);
      }
    }
  }

  async function handleBatchAdded(targetId: number, count: number, expectedIds?: readonly number[]): Promise<QuestionRecord[] | null> {
    if (!assessmentId || targetId !== assessmentId || !activeRef.current || !editorAccessRef.current) return null;
    batchRefreshControllerRef.current?.abort();
    const controller = new AbortController();
    batchRefreshControllerRef.current = controller;
    const generation = ++generationRef.current;
    try {
      const result = await reloadDraft(controller.signal, () => generation === generationRef.current);
      if (!result) return null;
      if (result.needsRead) requestReconciliation();
      if (!result.questionsCurrent || expectedIds?.some((id) => !result.draft.questions.some((question) => question.id === id))) return null;
      setLoadError(null);
      if (count > 0) setSuccessMessage(`${count} question${count === 1 ? "" : "s"} added. Assessment refreshed.`);
      setPublishReport(null);
      setPublishFailure(null);
      return result.draft.questions;
    } catch { return null; }
  }

  // A transient background failure must not unmount the assistant: its frozen
  // operation may already have committed and is needed for an idempotent retry.
  // Initial loads and authorization/non-DRAFT failures still fail closed.
  const recoverableRefreshError = assessment?.id === assessmentId && loadError !== null &&
    (loadError.status === 0 || loadError.status >= 500);
  const reviewRecoveryLabel = reconciliation === "unconfirmed" ? "Check saved draft"
    : reconciliation === "failed" ? "Retry saved draft check" : null;
  const draftReviewNotice = isSavingMetadata ? "Wait for the details save before checking readiness or publishing."
    : reconciliation === "unconfirmed" ? "We could not confirm the details save. Check the saved draft before checking readiness or publishing."
      : reconciliation === "failed" ? "We could not verify the latest saved draft. Your edits are still here."
        : reconciliation === "pending" ? "Wait while the latest saved draft is verified." : null;
  let content: React.ReactNode;
  if (isLoading) {
    content = (
      <div
        role="status"
        aria-live="polite"
        className="op-surface flex min-h-32 items-center justify-center p-4 text-sm text-muted-foreground"
      >
        <LoaderCircle
          aria-hidden="true"
          className="mr-2 size-5 shrink-0 animate-spin text-primary"
        />
        Loading assessment details.
      </div>
    );
  } else if (!assessment || (loadError && !recoverableRefreshError)) {
    content = (
      <section
        data-assessment-unavailable
        role="alert"
        className="op-surface p-4"
      >
        <div className="flex items-start gap-3">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-destructive" />
          <div>
            <h2 className="font-semibold">Draft unavailable</h2>
            <p className="mt-1 text-sm leading-6">
              {loadError?.message ??
                "This draft assessment is unavailable or no longer editable."}
            </p>
          </div>
        </div>
        {assessmentId ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              commitDraft(null);
              setLoadError(null);
              setIsLoading(true);
              setRequestVersion((value) => value + 1);
            }}
            className="mt-4 max-sm:min-h-touch pointer-coarse:min-h-touch"
          >
            <RotateCw aria-hidden="true" className="size-4" />
            Try again
          </Button>
        ) : null}
      </section>
    );
  } else {
    const curriculumContext: AssessmentCurriculumContext | null =
      assessment.curriculum_subject
        ? {
            frameworkCode: assessment.curriculum_subject.framework.code,
            frameworkName: assessment.curriculum_subject.framework.name,
            subjectName: assessment.curriculum_subject.subject.name,
            gradeLevelName: assessment.curriculum_subject.grade_level.name,
            isActive: assessment.curriculum_subject.is_active,
          }
        : null;
    content = (
      <div className="grid gap-6">
        {recoverableRefreshError ? (
          <section role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100">
            <p>{loadError?.message}</p>
            <p className="mt-1">The last loaded draft and batch retry information have been kept. Resolve any pending batch before retrying this refresh.</p>
            <Button type="button" variant="outline" disabled={batchLocked} className="mt-3"
              onClick={() => {
                setLoadError(null);
                setRequestVersion((value) => value + 1);
              }}>Retry draft refresh</Button>
          </section>
        ) : null}
        {successMessage ? (
          <p role="status" className="flex items-start gap-2 text-sm text-foreground">
            <CircleCheck aria-hidden="true" className="size-4 shrink-0 text-primary" />
            {successMessage}
          </p>
        ) : null}
        {reconciliation && section !== "publish" ? (
          <div role={reconciliation === "pending" ? "status" : "alert"} className="op-surface p-4 text-sm">
            {reconciliation === "pending" ? "Checking the latest saved draft…" : reviewRecoveryLabel ? (
              <>
                <p>{draftReviewNotice}</p>
                <Button type="button" variant="outline" className="mt-2 max-sm:min-h-touch"
                  onClick={verifySavedDraft}>{reviewRecoveryLabel}</Button>
              </>
            ) : null}
          </div>
        ) : null}
        <nav aria-label="Assessment editor pages" className="op-actions">
          {editorSections.map(({ id, label }) => (
            <a key={id} href={editorSectionHref(id)} aria-current={section === id ? "page" : undefined}
              className={section === id ? activeSectionLinkClass : sectionLinkClass}>
              {label}
            </a>
          ))}
        </nav>
        <section id="assessment-section-details" aria-label="Details and settings" tabIndex={-1}
          hidden={section !== "details"} className="min-w-0 scroll-mt-24">
        <fieldset disabled={batchLocked} className="min-w-0">
          <AssessmentMetadataForm
            mode="edit"
            assessmentId={assessment.id}
            initialAssessment={assessment}
            onEditAccessLost={invalidateDraft}
            onSavedTrackingChange={setSavedTracking}
            onEditPendingChange={(pending) => {
              metadataSaveBasisRef.current = pending ? captureBasis() : null;
              setIsSavingMetadata(pending);
            }}
            onEditSaveUnconfirmed={() => {
              if (activeRef.current && editorAccessRef.current && metadataSaveBasisRef.current) {
                updateReconciliation("unconfirmed");
              }
            }}
            editSaveBlocked={reconciliation !== null}
            onSaved={(updated) => {
              if (!activeRef.current || !editorAccessRef.current || !isOwnedDraft(updated)) return;
              const basis = metadataSaveBasisRef.current;
              if (!basis) return;
              const result = acceptDetail(updated, basis, "save");
              if (result.needsRead) requestReconciliation();
              return result.metadataAmbiguous
                ? { kind: "reconciling" }
                : { kind: "confirmed", draft: result.draft };
            }}
          />
        </fieldset>
        </section>

        {batchLocked ? <p role="status" className="text-sm text-muted-foreground">Resolve the AI question addition before changing assessment content or publishing.</p> : null}
        <AssessmentQuestionAuthoring
          ref={questionAuthoringRef}
          readAiMutationLock={readAiMutationLock}
          assessment={assessment}
          savedTracking={savedTracking}
          draftReviewNotice={draftReviewNotice}
          draftReviewRecovery={reviewRecoveryLabel ? { label: reviewRecoveryLabel, onCheck: verifySavedDraft } : undefined}
          draftUncertaintyRevision={draftReconciliation.revision}
          readDraftReviewGate={readDraftReviewGate}
          savedStructureRevision={savedStructure.revision}
          readSavedStructure={readSavedStructure}
          section={section}
          batchLocked={batchLocked}
          onOpenAi={(method) => aiAssistantRef.current?.openMethod(method)}
          onOpenQuestions={() => { window.location.hash = editorSectionHref("questions"); }}
          aiAssistant={
            <AssessmentAiQuestionAssistant
              ref={aiAssistantRef}
              onHide={() => document.getElementById("assessment-add-question")?.focus()}
              workspaceVisible={section === "questions"}
              assessmentId={assessment.id}
              availableSkills={manualSkillsForCurrentContext}
              skillLoadState={manualSkillStateForCurrentContext}
              skillLoadError={manualSkillErrorForCurrentContext}
              onRetrySkillLoad={() => {
                setManualSkills([]);
                setManualSkillState("loading");
                setManualSkillError(null);
                setManualSkillRetry((value) => value + 1);
              }}
              curriculumContext={curriculumContext}
              curriculumSubjectId={assessment.curriculum_subject?.id}
              onBatchAdded={(count, expectedIds) => handleBatchAdded(assessment.id, count, expectedIds)}
              onBatchLockChange={updateAiMutationLock}
              readSavedQuestionIds={() => new Set(readSavedStructure().draft?.questions.map(({id}) => id))}
              canStartMutation={() => activeRef.current && editorAccessRef.current &&
                readSavedStructure().draft?.status === "DRAFT" && !publishingRef.current && !readAiMutationLock() &&
                !metadataSaveBasisRef.current && reconciliationRef.current.phase === null &&
                (questionAuthoringRef.current?.canStartAiMutation() ?? true)}
              onQuestionAdded={() => {
                if (!activeRef.current || !editorAccessRef.current) return;
                setSuccessMessage("Question added.");
                setPublishReport(null);
                setPublishFailure(null);
                setRequestVersion((value) => value + 1);
              }}
            />
          }
          availableSkills={manualSkillsForCurrentContext}
          skillLoadState={manualSkillStateForCurrentContext}
          skillLoadError={manualSkillErrorForCurrentContext}
          onRetrySkillLoad={() => {
            setManualSkills([]);
            setManualSkillState("loading");
            setManualSkillError(null);
            setManualSkillRetry((value) => value + 1);
          }}
          reloadAssessment={async (signal, requireComplete) => {
            const result = await reloadDraft(signal);
            if (!result) return null;
            if (result.needsRead) requestReconciliation();
            if (!result.questionsCurrent || (requireComplete && result.needsRead)) return null;
            setSuccessMessage(null);
            setPublishFailure(null);
            return result.draft;
          }}
          onCheckReadiness={() => {
            setPublishReport(null);
            setPublishFailure(null);
          }}
          onPublish={() => void handlePublish()}
          isPublishing={isPublishing}
          publishReport={publishReport}
          publishReportBasis={publishReportBasis}
          publishError={publishFailure}
        />
      </div>
    );
  }

  const saved = isLoading || (loadError && !recoverableRefreshError) ? null : assessment;
  return (
    <OperationalPage
      headingId="edit-assessment-heading"
      title={saved?.title ?? "Edit assessment"}
      description={saved ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 [overflow-wrap:anywhere]">
          <AssessmentStatusBadge status={saved.status} />
          <span className="min-w-0">{[saved.subject, saved.grade_level].filter(Boolean).join(" · ")}</span>
          <span>{saved.questions.length} {saved.questions.length === 1 ? "question" : "questions"} · {saved.total_points} {saved.total_points === 1 ? "point" : "points"}</span>
        </div>
      ) : undefined}
      actions={
        <Link href="/workspace/assessments" className={sectionLinkClass}>
          <ArrowLeft aria-hidden="true" className="size-4" />
          Back to assessments
        </Link>
      }
    >
      {content}
    </OperationalPage>
  );
}

const sectionLinkClass = buttonVariants({
  variant: "outline",
  className: "max-sm:min-h-touch pointer-coarse:min-h-touch",
});

const activeSectionLinkClass = buttonVariants({
  variant: "default",
  className: "max-sm:min-h-touch pointer-coarse:min-h-touch",
});
