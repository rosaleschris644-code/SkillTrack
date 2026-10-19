"use client";

import { CircleAlert, CircleCheck, LoaderCircle, RotateCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import {
  AssessmentAiQuestionAssistant,
  type AssessmentCurriculumContext,
} from "@/components/assessments/assessment-ai-question-assistant";
import { AssessmentMetadataForm } from "@/components/assessments/assessment-metadata-form";
import { AssessmentPageShell } from "@/components/assessments/assessment-page-shell";
import { AssessmentQuestionAuthoring } from "@/components/assessments/assessment-question-authoring";
import type { SkillLoadState } from "@/components/assessments/assessment-question-editor";
import { AssessmentStatusBadge } from "@/components/assessments/assessment-status-badge";
import { Button } from "@/components/ui/button";
import { loadSkillList } from "@/lib/academics/client";
import type { SkillRecord } from "@/lib/academics/types";
import {
  loadAssessment,
  parseAssessmentRouteId,
  publishAssessment,
} from "@/lib/assessments/client";
import type {
  AssessmentDetail,
  AssessmentValidationReport,
  QuestionRecord,
} from "@/lib/assessments/types";

function editLoadError(status: number): string {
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
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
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

export function AssessmentEditPage({
  assessmentId: rawAssessmentId,
  created,
}: AssessmentEditPageProps) {
  const router = useRouter();
  const assessmentId = parseAssessmentRouteId(rawAssessmentId);
  const [assessment, setAssessment] = useState<AssessmentDetail | null>(null);
  const [loadError, setLoadError] = useState<{ status: number; message: string } | null>(null);
  const [isLoading, setIsLoading] = useState(Boolean(assessmentId));
  const [requestVersion, setRequestVersion] = useState(0);
  const [successMessage, setSuccessMessage] = useState<string | null>(
    created ? "Assessment draft created." : null,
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
  const batchRefreshControllerRef = useRef<AbortController | null>(null);
  const activeAssessmentIdRef = useRef(assessmentId);
  useEffect(() => {
    activeAssessmentIdRef.current = assessmentId;
    return () => batchRefreshControllerRef.current?.abort();
  }, [assessmentId]);
  const [publishReport, setPublishReport] =
    useState<AssessmentValidationReport | null>(null);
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

  useEffect(() => {
    if (!assessmentId) {
      return;
    }

    const controller = new AbortController();
    const generation = generationRef.current + 1;
    generationRef.current = generation;
    void loadAssessment(assessmentId, controller.signal)
      .then((result) => {
        if (controller.signal.aborted || generationRef.current !== generation) {
          return;
        }
        if (result.ok && result.data.status === "DRAFT") {
          setAssessment(result.data);
          setLoadError(null);
        } else {
          const status = result.ok ? 404 : result.status;
          setLoadError({ status, message: editLoadError(status) });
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
  }, [assessmentId, requestVersion]);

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
  ]);

  async function handlePublish() {
    if (!assessment || publishingRef.current || batchLocked) {
      return;
    }

    publishingRef.current = true;
    setIsPublishing(true);
    setPublishReport(null);
    setPublishFailure(null);
    setSuccessMessage(null);

    const controller = new AbortController();
    try {
      const result = await publishAssessment(assessment.id, controller.signal);
      if (result.ok) {
        router.push("/workspace/assessments?published=1");
        return;
      }
      if (result.report && !result.report.valid) {
        setPublishReport(result.report);
        return;
      }
      setPublishFailure(publishError(result.status));
    } catch (reason: unknown) {
      if (reason instanceof DOMException && reason.name === "AbortError") {
        return;
      }
      setPublishFailure(publishError(0));
    } finally {
      publishingRef.current = false;
      setIsPublishing(false);
    }
  }

  async function handleBatchAdded(targetId: number, count: number): Promise<QuestionRecord[] | null> {
    if (!assessmentId || targetId !== assessmentId || activeAssessmentIdRef.current !== targetId) return null;
    batchRefreshControllerRef.current?.abort();
    const controller = new AbortController();
    batchRefreshControllerRef.current = controller;
    const generation = ++generationRef.current;
    try {
      const result = await loadAssessment(assessmentId, controller.signal);
      if (controller.signal.aborted || activeAssessmentIdRef.current !== assessmentId ||
          generation !== generationRef.current || !result.ok || result.data.id !== assessmentId ||
          result.data.status !== "DRAFT") return null;
      setAssessment(result.data);
      setLoadError(null);
      setSuccessMessage(`${count} question${count === 1 ? "" : "s"} added. Assessment refreshed.`);
      setPublishReport(null);
      setPublishFailure(null);
      return result.data.questions;
    } catch { return null; }
  }

  // A transient background failure must not unmount the assistant: its frozen
  // operation may already have committed and is needed for an idempotent retry.
  // Initial loads and authorization/non-DRAFT failures still fail closed.
  const recoverableRefreshError = assessment?.id === assessmentId && loadError !== null &&
    (loadError.status === 0 || loadError.status >= 500);
  let content: React.ReactNode;
  if (isLoading) {
    content = (
      <div
        role="status"
        aria-live="polite"
        className="flex min-h-48 items-center justify-center rounded-2xl border border-sky-100 bg-card text-sm text-muted-foreground dark:border-sky-900/40"
      >
        <LoaderCircle
          aria-hidden="true"
          className="mr-2 size-5 animate-spin text-sky-700 dark:text-sky-300"
        />
        Loading assessment details.
      </div>
    );
  } else if (!assessment || (loadError && !recoverableRefreshError)) {
    content = (
      <section
        data-assessment-unavailable
        role="alert"
        className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
      >
        <div className="flex items-start gap-3">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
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
            size="lg"
            onClick={() => {
              setAssessment(null);
              setLoadError(null);
              setIsLoading(true);
              setRequestVersion((value) => value + 1);
            }}
            className="mt-5 h-11 rounded-xl border-amber-300 bg-white px-4 text-amber-950 hover:bg-amber-100 dark:border-amber-900/50 dark:bg-card dark:text-amber-200 dark:hover:bg-amber-950/40"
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
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start">
          <section className="rounded-2xl border border-sky-100 bg-card p-5 shadow-[0_18px_42px_-34px_rgba(15,23,42,0.35)] sm:p-7 dark:border-sky-900/40 dark:shadow-none">
            {successMessage ? (
              <div
                role="status"
                aria-live="polite"
                className="mb-6 flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200"
              >
                <CircleCheck aria-hidden="true" className="size-5 shrink-0" />
                {successMessage}
              </div>
            ) : null}
            <h2 className="text-xl font-semibold text-foreground">
              Assessment details
            </h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Update the details for this draft.
            </p>
            <section
              aria-labelledby="assessment-curriculum-context-heading"
              className="mt-5 rounded-2xl border border-sky-100 bg-sky-50/70 p-4 dark:border-sky-900/40 dark:bg-sky-950/20"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3
                    id="assessment-curriculum-context-heading"
                    className="text-sm font-semibold text-foreground"
                  >
                    Curriculum context
                  </h3>
                  {assessment.curriculum_subject ? (
                    <p className="mt-2 text-sm text-muted-foreground">
                      {assessment.curriculum_subject.framework.code} — {assessment.curriculum_subject.grade_level.name} — {assessment.curriculum_subject.subject.name}
                    </p>
                  ) : (
                    <p className="mt-2 text-sm text-muted-foreground">
                      This legacy assessment is not linked to a configured Curriculum Offering.
                    </p>
                  )}
                </div>
                {assessment.curriculum_subject ? (
                  <span
                    className={
                      assessment.curriculum_subject.is_active
                        ? "rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200"
                        : "rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900 dark:bg-amber-900/40 dark:text-amber-200"
                    }
                  >
                    {assessment.curriculum_subject.is_active ? "Active" : "Inactive"}
                  </span>
                ) : null}
              </div>
              {assessment.curriculum_subject ? (
                <dl className="mt-4 grid gap-3 border-t border-sky-100 pt-4 text-sm sm:grid-cols-2 dark:border-sky-900/40">
                  <div>
                    <dt className="font-medium text-muted-foreground">Subject</dt>
                    <dd className="mt-1 text-foreground">{assessment.curriculum_subject.subject.name}</dd>
                  </div>
                  <div>
                    <dt className="font-medium text-muted-foreground">Grade level</dt>
                    <dd className="mt-1 text-foreground">{assessment.curriculum_subject.grade_level.name}</dd>
                  </div>
                </dl>
              ) : null}
              {assessment.curriculum_subject && !assessment.curriculum_subject.is_active ? (
                <p className="mt-4 text-xs leading-5 text-amber-900 dark:text-amber-200">
                  This inactive offering remains linked to the draft and is shown for historical context.
                </p>
              ) : null}
            </section>
            <fieldset disabled={batchLocked} className="mt-6 min-w-0">
              <AssessmentMetadataForm
                key={assessment.id}
                mode="edit"
                assessmentId={assessment.id}
                initialAssessment={assessment}
                onSaved={(updated) => {
                  if (
                    updated.curriculum_subject?.id !==
                    assessment.curriculum_subject?.id
                  ) {
                    setManualSkills([]);
                    setManualSkillState("loading");
                    setManualSkillError(null);
                  }
                  setAssessment(updated);
                  setSuccessMessage("Assessment details saved.");
                }}
              />
            </fieldset>
          </section>

          <aside className="rounded-2xl border border-sky-200 bg-sky-100/70 p-5 text-sky-950 dark:border-sky-900/50 dark:bg-sky-950/30 dark:text-sky-100">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-semibold">Assessment overview</h2>
              <AssessmentStatusBadge status="DRAFT" />
            </div>
            <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-sky-200 pt-5 lg:grid-cols-1 dark:border-sky-900/50">
              <div>
                <dt className="text-xs font-semibold tracking-wide text-sky-800 uppercase dark:text-sky-300">
                  Questions
                </dt>
                <dd className="mt-1 text-lg font-semibold">
                  {assessment.questions.length}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold tracking-wide text-sky-800 uppercase dark:text-sky-300">
                  Total points
                </dt>
                <dd className="mt-1 text-lg font-semibold">
                  {assessment.total_points}
                </dd>
              </div>
            </dl>
            <p className="mt-5 border-t border-sky-200 pt-5 text-sm leading-6 text-sky-900/80 dark:border-sky-900/50 dark:text-sky-200/80">
              Add questions and answer choices below, then check publish
              readiness when the draft is complete.
            </p>
          </aside>
        </div>

        <AssessmentAiQuestionAssistant
          key={assessment.id}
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
          onBatchAdded={(count) => handleBatchAdded(assessment.id, count)}
          onBatchLockChange={setBatchLocked}
          onQuestionAdded={() => {
            setSuccessMessage("Question added.");
            setPublishReport(null);
            setPublishFailure(null);
            setRequestVersion((value) => value + 1);
          }}
        />

        {batchLocked ? <p role="status" className="text-sm text-muted-foreground">Resolve the reviewed-question batch before changing assessment content or publishing.</p> : null}
        <fieldset disabled={batchLocked} className="min-w-0">
        <AssessmentQuestionAuthoring
          assessment={assessment}
          availableSkills={manualSkillsForCurrentContext}
          skillLoadState={manualSkillStateForCurrentContext}
          skillLoadError={manualSkillErrorForCurrentContext}
          onRetrySkillLoad={() => {
            setManualSkills([]);
            setManualSkillState("loading");
            setManualSkillError(null);
            setManualSkillRetry((value) => value + 1);
          }}
          onAssessmentChanged={(updated) => {
            setAssessment(updated);
            setSuccessMessage(null);
            setPublishReport(null);
            setPublishFailure(null);
          }}
          onPublish={() => void handlePublish()}
          isPublishing={isPublishing}
          publishReport={publishReport}
          publishError={publishFailure}
        />
        </fieldset>
      </div>
    );
  }

  return (
    <AssessmentPageShell
      eyebrow="Assessment details"
      title="Edit assessment details"
      description="Update the details and questions before you publish this assessment."
      backHref="/workspace/assessments"
      backLabel="Back to assessments"
    >
      {content}
    </AssessmentPageShell>
  );
}
