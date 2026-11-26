"use client";

import {
  CircleAlert,
  CircleCheck,
  LoaderCircle,
  RotateCw,
  Sparkles,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  approveRecommendation,
  approveRecommendationWithEdits,
  approveSubmissionRecommendation,
  approveSubmissionRecommendationWithEdits,
  generateRecommendation,
  generateSubmissionRecommendation,
  loadTeacherRecommendation,
  loadTeacherSubmissionRecommendation,
  regenerateTeacherRecommendation,
  rejectRecommendation,
  rejectSubmissionRecommendation,
} from "@/lib/assessments/client";
import type {
  RecommendationApiError,
  RecommendationContent,
  TeacherRecommendation,
} from "@/lib/assessments/types";

const TEXTAREA_CLASS =
  "mt-2 w-full rounded-xl border border-input bg-transparent px-3 py-2 text-sm text-foreground outline-none transition focus-visible:border-sky-500 focus-visible:ring-3 focus-visible:ring-sky-500/20 disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-70 dark:bg-input/30";

const KNOWN_RECOMMENDATION_ERROR_CODES = new Set([
  "recommendation.already_exists",
  "recommendation.invalid_transition",
  "recommendation.invalid_content",
  "recommendation.invalid",
  "recommendation.changed",
  "recommendation.regeneration_failed",
  "assessment.archived",
]);

function panelLoadError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "Recommendations are available only to teachers and administrators.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not load this recommendation. Please try again.";
}

function actionErrorMessage(
  status: number,
  error: RecommendationApiError | null,
): string {
  if (error && KNOWN_RECOMMENDATION_ERROR_CODES.has(error.code)) {
    return error.detail;
  }
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "You do not have permission to manage this recommendation.";
  }
  if (status === 404) return "This result is no longer available.";
  if (status === 503) {
    return "We could not save this recommendation review because SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not complete this action. Please try again.";
}

function sourceLabel(source: TeacherRecommendation["source"]): string {
  return { GEMINI: "Gemini", GROQ: "Groq", CEREBRAS: "Cerebras", CLOUDFLARE: "Cloudflare", RULE_BASED: "Rule-based fallback" }[source];
}

interface EditableContent {
  summary: string;
  strengths: string;
  focusAreas: string;
  recommendedActions: string;
}

function toEditable(content: RecommendationContent): EditableContent {
  return {
    summary: content.summary,
    strengths: content.strengths.join("\n"),
    focusAreas: content.focus_areas.join("\n"),
    recommendedActions: content.recommended_actions.join("\n"),
  };
}

function linesToList(value: string): string[] {
  return value
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function toContent(form: EditableContent): RecommendationContent {
  return {
    summary: form.summary.trim(),
    strengths: linesToList(form.strengths),
    focus_areas: linesToList(form.focusAreas),
    recommended_actions: linesToList(form.recommendedActions),
  };
}

type Phase =
  | { kind: "loading" }
  | { kind: "unavailable"; message: string }
  | { kind: "none" }
  | { kind: "ready"; recommendation: TeacherRecommendation };

type MutationKind = "generate" | "regenerate" | "approve" | "approve-edit" | "reject";

interface TeacherRecommendationPanelProps {
  mutationsAllowed: boolean;
  assessmentId: number;
  assignmentId?: number;
  submissionId?: number;
}

export function TeacherRecommendationPanel(props: TeacherRecommendationPanelProps) {
  return <RecommendationPanelData key={`${props.assessmentId}:${props.assignmentId}:${props.submissionId}`} {...props} />;
}

function RecommendationPanelData({
  mutationsAllowed,
  assessmentId,
  assignmentId,
  submissionId,
}: TeacherRecommendationPanelProps) {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [mutationPending, setMutationPending] = useState<MutationKind | null>(
    null,
  );
  const [actionError, setActionError] = useState<string | null>(null);
  const [regenerationNotice, setRegenerationNotice] = useState(false);
  const mountedRef = useRef(true);
  const activeMutation = useRef<AbortController | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      activeMutation.current?.abort();
    };
  }, []);

  async function reload(controller: AbortController) {
    let result;
    try {
      result = submissionId
        ? await loadTeacherSubmissionRecommendation(
            assessmentId,
            submissionId,
            controller.signal,
          )
        : await loadTeacherRecommendation(
            assessmentId,
            assignmentId as number,
            controller.signal,
          );
    } catch (reason: unknown) {
      // An aborted signal is an intentional cancellation (unmount, ID
      // change, or a caller starting a fresh request), not a failure — it
      // must resolve normally rather than reject, so every caller of
      // `reload` (including bare `void reload(controller)` call sites)
      // never has to attach its own AbortError-only catch handler.
      if (reason instanceof DOMException && reason.name === "AbortError") {
        return;
      }
      throw reason;
    }
    if (controller.signal.aborted || !mountedRef.current) {
      return;
    }
    if (result.ok) {
      setPhase({ kind: "ready", recommendation: result.data });
    } else if (result.status === 404) {
      setPhase({ kind: "none" });
    } else {
      setPhase({ kind: "unavailable", message: panelLoadError(result.status) });
    }
  }

  useEffect(() => {
    const controller = new AbortController();

    // Inlined as a `.then()` callback (rather than `void reload(controller)`)
    // so the state update happens in response to the fetch's own external
    // callback, not synchronously in the effect body.
    void (submissionId
      ? loadTeacherSubmissionRecommendation(
          assessmentId,
          submissionId,
          controller.signal,
        )
      : loadTeacherRecommendation(
          assessmentId,
          assignmentId as number,
          controller.signal,
        ))
      .then((result) => {
        if (controller.signal.aborted || !mountedRef.current) {
          return;
        }
        if (result.ok) {
          setPhase({ kind: "ready", recommendation: result.data });
        } else if (result.status === 404) {
          setPhase({ kind: "none" });
        } else {
          setPhase({
            kind: "unavailable",
            message: panelLoadError(result.status),
          });
        }
      })
      .catch((reason: unknown) => {
        // The cleanup below aborts this request on unmount or on every
        // assessmentId/assignmentId change (including React Strict Mode's
        // deliberate mount/cleanup/mount cycle in development); that abort
        // rejects this promise and must be treated as a normal, silent
        // cancellation rather than an unhandled error.
        if (
          controller.signal.aborted ||
          (reason instanceof DOMException && reason.name === "AbortError")
        ) {
          return;
        }
        if (mountedRef.current) {
          setPhase({ kind: "unavailable", message: panelLoadError(0) });
        }
      });

    return () => controller.abort();
  }, [assessmentId, assignmentId, submissionId]);

  function beginMutation(kind: MutationKind) {
    if (!mutationsAllowed || activeMutation.current) return null;
    const controller = new AbortController();
    activeMutation.current = controller;
    setMutationPending(kind);
    setActionError(null);
    setRegenerationNotice(false);
    return controller;
  }

  function finishMutation(controller: AbortController) {
    if (activeMutation.current !== controller) return;
    activeMutation.current = null;
    if (mountedRef.current) setMutationPending(null);
  }

  async function handleGenerate() {
    const controller = beginMutation("generate");
    if (!controller) return;
    try {
      const result = submissionId
        ? await generateSubmissionRecommendation(
            assessmentId,
            submissionId,
            controller.signal,
          )
        : await generateRecommendation(
            assessmentId,
            assignmentId as number,
            controller.signal,
          );
      if (!mountedRef.current) return;
      if (result.ok) {
        setPhase({ kind: "ready", recommendation: result.data });
      } else {
        setActionError(actionErrorMessage(result.status, result.error));
        if (result.error?.code === "recommendation.already_exists") {
          await reload(controller);
        }
      }
    } catch (reason: unknown) {
      if (reason instanceof DOMException && reason.name === "AbortError") {
        return;
      }
      if (mountedRef.current) {
        setActionError(actionErrorMessage(0, null));
      }
    } finally {
      finishMutation(controller);
    }
  }

  async function handleRegenerate() {
    if (phase.kind !== "ready" || phase.recommendation.status !== "PENDING_TEACHER_REVIEW") return;
    const controller = beginMutation("regenerate");
    if (!controller) return;
    const fallback = "We could not regenerate this recommendation. Your current draft is still shown.";
    try {
      const result = await regenerateTeacherRecommendation(
        assessmentId, submissionId ? { submissionId } : { assignmentId: assignmentId as number }, controller.signal,
      );
      if (controller.signal.aborted) return;
      if (result.ok && result.data.id === phase.recommendation.id && result.data.status === "PENDING_TEACHER_REVIEW") {
        setPhase({ kind: "ready", recommendation: result.data });
        setRegenerationNotice(true);
      } else {
        setActionError(!result.ok && (result.error || [401, 403, 404].includes(result.status))
          ? actionErrorMessage(result.status, result.error)
          : fallback);
      }
    } catch {
      if (!controller.signal.aborted) setActionError(fallback);
    } finally {
      finishMutation(controller);
    }
  }

  async function handleApprove(content: RecommendationContent | null) {
    const controller = beginMutation(content ? "approve-edit" : "approve");
    if (!controller) return;
    try {
      const result = submissionId
        ? content
          ? await approveSubmissionRecommendationWithEdits(
              assessmentId,
              submissionId,
              content,
              controller.signal,
            )
          : await approveSubmissionRecommendation(
              assessmentId,
              submissionId,
              controller.signal,
            )
        : content
          ? await approveRecommendationWithEdits(
              assessmentId,
              assignmentId as number,
              content,
              controller.signal,
            )
          : await approveRecommendation(
              assessmentId,
              assignmentId as number,
              controller.signal,
            );
      if (!mountedRef.current) return;
      if (result.ok) {
        setPhase({ kind: "ready", recommendation: result.data });
      } else {
        setActionError(actionErrorMessage(result.status, result.error));
        if (result.error?.code === "recommendation.invalid_transition") {
          await reload(controller);
        }
      }
    } catch (reason: unknown) {
      if (reason instanceof DOMException && reason.name === "AbortError") {
        return;
      }
      if (mountedRef.current) {
        setActionError(actionErrorMessage(0, null));
      }
    } finally {
      finishMutation(controller);
    }
  }

  async function handleReject() {
    const controller = beginMutation("reject");
    if (!controller) return;
    try {
      const result = submissionId
        ? await rejectSubmissionRecommendation(
            assessmentId,
            submissionId,
            controller.signal,
          )
        : await rejectRecommendation(
            assessmentId,
            assignmentId as number,
            controller.signal,
          );
      if (!mountedRef.current) return;
      if (result.ok) {
        setPhase({ kind: "ready", recommendation: result.data });
      } else {
        setActionError(actionErrorMessage(result.status, result.error));
        if (result.error?.code === "recommendation.invalid_transition") {
          await reload(controller);
        }
      }
    } catch (reason: unknown) {
      if (reason instanceof DOMException && reason.name === "AbortError") {
        return;
      }
      if (mountedRef.current) {
        setActionError(actionErrorMessage(0, null));
      }
    } finally {
      finishMutation(controller);
    }
  }

  const mutating = mutationPending !== null;

  if (phase.kind === "loading") {
    return (
      <section
        aria-labelledby="recommendation-panel-heading"
        className="mt-6 rounded-2xl border border-sky-100 bg-card p-5 sm:p-6 dark:border-sky-900/40"
      >
        <h2
          id="recommendation-panel-heading"
          className="text-lg font-semibold text-foreground"
        >
          Recommendation review
        </h2>
        <div
          role="status"
          aria-live="polite"
          className="mt-4 flex items-center gap-2 text-sm text-muted-foreground"
        >
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin text-sky-700 dark:text-sky-300" />
          Loading recommendation.
        </div>
      </section>
    );
  }

  if (phase.kind === "unavailable") {
    return (
      <section
        aria-labelledby="recommendation-panel-heading"
        className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-5 sm:p-6 dark:border-amber-900/50 dark:bg-amber-950/30"
      >
        <h2
          id="recommendation-panel-heading"
          className="text-lg font-semibold text-amber-950 dark:text-amber-100"
        >
          Recommendation review
        </h2>
        <p
          role="alert"
          className="mt-2 flex items-start gap-2 text-sm leading-6 text-amber-950 dark:text-amber-100"
        >
          <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {phase.message}
        </p>
        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={() => {
            const controller = new AbortController();
            setPhase({ kind: "loading" });
            void reload(controller);
          }}
          className="mt-4 h-11 rounded-xl border-amber-300 bg-white px-4 text-amber-950 hover:bg-amber-100 dark:border-amber-900/50 dark:bg-card dark:text-amber-200 dark:hover:bg-amber-950/40"
        >
          <RotateCw aria-hidden="true" className="size-4" />
          Try again
        </Button>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="recommendation-panel-heading"
      className="mt-6 rounded-2xl border border-sky-100 bg-card p-5 sm:p-6 dark:border-sky-900/40"
    >
      <h2
        id="recommendation-panel-heading"
        className="flex items-center gap-2 text-lg font-semibold text-foreground"
      >
        <Sparkles aria-hidden="true" className="size-5 text-sky-800 dark:text-sky-300" />
        Recommendation review
      </h2>

      {actionError ? (
        <p
          role="alert"
          aria-live="assertive"
          className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-900 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200"
        >
          <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {actionError}
        </p>
      ) : null}
      <p role="status" className={mutationPending === "regenerate" || regenerationNotice ? "mt-3 text-sm text-muted-foreground" : "sr-only"}>
        {mutationPending === "regenerate" ? "Regenerating recommendation. The current draft is kept until a replacement is ready."
          : regenerationNotice ? "Recommendation regenerated. Review the new draft before approving it." : null}
      </p>

      {phase.kind === "none" ? (
        <div className="mt-4">
          <p className="text-sm leading-6 text-muted-foreground">
            No recommendation has been generated for this result yet.
            Generating one does not make it visible to the student — you
            must review and approve it first.
          </p>
          {mutationsAllowed ? <Button
            type="button"
            size="lg"
            disabled={mutating}
            onClick={() => void handleGenerate()}
            className="mt-4 h-11 rounded-xl bg-sky-900 px-5 text-white hover:bg-sky-800 dark:bg-sky-500 dark:text-sky-950 dark:hover:bg-sky-400"
          >
            {mutationPending === "generate" ? (
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
            ) : (
              <Sparkles aria-hidden="true" className="size-4" />
            )}
            {mutationPending === "generate"
              ? "Generating..."
              : "Generate recommendation"}
          </Button> : null}
        </div>
      ) : null}

      {phase.kind === "ready" ? (
        <RecommendationReview
          key={`${phase.recommendation.id}:${phase.recommendation.updated_at}`}
          mutationsAllowed={mutationsAllowed}
          recommendation={phase.recommendation}
          mutating={mutating}
          mutationPending={mutationPending}
          onApprove={() => void handleApprove(null)}
          onSaveEditsAndApprove={(content) => void handleApprove(content)}
          onReject={() => void handleReject()}
          onRegenerate={() => void handleRegenerate()}
        />
      ) : null}
    </section>
  );
}

interface RecommendationReviewProps {
  mutationsAllowed: boolean;
  recommendation: TeacherRecommendation;
  mutating: boolean;
  mutationPending: MutationKind | null;
  onApprove: () => void;
  onSaveEditsAndApprove: (content: RecommendationContent) => void;
  onReject: () => void;
  onRegenerate: () => void;
}

/**
 * Keyed to the saved recommendation revision; failed regeneration keeps the
 * same key and therefore preserves unsaved edits.
 */
function RecommendationReview({
  mutationsAllowed,
  recommendation,
  mutating,
  mutationPending,
  onApprove,
  onSaveEditsAndApprove,
  onReject,
  onRegenerate,
}: RecommendationReviewProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState<EditableContent>(() =>
    toEditable(recommendation.generated_content),
  );
  const [confirmingReject, setConfirmingReject] = useState(false);
  const [confirmingRegeneration, setConfirmingRegeneration] = useState(false);

  if (recommendation.status === "APPROVED" && recommendation.final_content) {
    const content = recommendation.final_content;
    return (
      <div className="mt-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge
            variant="outline"
            className="border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200"
          >
            <CircleCheck aria-hidden="true" className="size-3" />
            {recommendation.is_teacher_revised
              ? "Teacher revised"
              : "Teacher reviewed"}
          </Badge>
        </div>
        <ContentSummary content={content} />
      </div>
    );
  }

  if (recommendation.status === "REJECTED") {
    return (
      <div className="mt-4">
        <Badge
          variant="outline"
          className="border-border bg-muted text-muted-foreground"
        >
          Rejected — not shown to the student
        </Badge>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          This recommendation was reviewed and rejected. It will not be shown
          to the student. Rejection is final for this result in this
          version.
        </p>
      </div>
    );
  }

  // PENDING_TEACHER_REVIEW
  const content = recommendation.generated_content;
  return (
      <div className="mt-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge
          variant="outline"
          className="border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200"
        >
          Needs teacher review
        </Badge>
      </div>
      <p className="mt-2 text-xs leading-5 text-muted-foreground">
        Generated with {sourceLabel(recommendation.source)}. Review it before
        approving; it is not visible to the student yet.
      </p>

      {!mutationsAllowed ? <ContentSummary content={content} /> : !isEditing ? (
        <>
          <ContentSummary content={content} />
          <div
            role="group"
            aria-label="Recommendation review actions"
            className="mt-5 flex flex-wrap gap-3"
          >
            <Button
              type="button"
              size="lg"
              disabled={mutating}
              onClick={onApprove}
              className="h-11 rounded-xl bg-sky-900 px-5 text-white hover:bg-sky-800 dark:bg-sky-500 dark:text-sky-950 dark:hover:bg-sky-400"
            >
              {mutationPending === "approve" ? (
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <CircleCheck aria-hidden="true" className="size-4" />
              )}
              Approve
            </Button>
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={mutating}
              onClick={() => setIsEditing(true)}
              className="h-11 rounded-xl border-sky-200 bg-white px-5 text-sky-900 hover:bg-sky-50 dark:border-sky-800/60 dark:bg-card dark:text-sky-200 dark:hover:bg-sky-950/40"
            >
              Edit before approving
            </Button>
            <Button type="button" variant="outline" size="lg" disabled={mutating || confirmingReject} onClick={onRegenerate}>
              <RotateCw aria-hidden="true" className={mutationPending === "regenerate" ? "size-4 animate-spin" : "size-4"} />
              Regenerate
            </Button>
            {!confirmingReject ? (
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled={mutating}
                onClick={() => setConfirmingReject(true)}
                className="h-11 rounded-xl border-red-200 bg-white px-5 text-red-800 hover:bg-red-50 dark:border-red-900/50 dark:bg-card dark:text-red-300 dark:hover:bg-red-950/40"
              >
                Reject
              </Button>
            ) : (
              <div
                role="group"
                aria-label="Confirm rejection"
                className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 dark:border-red-900/50 dark:bg-red-950/30"
              >
                <span className="text-sm text-red-900 dark:text-red-200">
                  Reject this recommendation? This cannot be undone.
                </span>
                <Button
                  type="button"
                  size="sm"
                  disabled={mutating}
                  onClick={onReject}
                  className="h-9 rounded-lg bg-red-800 px-3 text-white hover:bg-red-900 dark:bg-red-600 dark:hover:bg-red-500"
                >
                  {mutationPending === "reject" ? (
                    <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
                  ) : (
                    "Confirm reject"
                  )}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={mutating}
                  onClick={() => setConfirmingReject(false)}
                  className="h-9 rounded-lg border-slate-200 bg-white px-3 text-slate-700 hover:bg-slate-50 dark:border-input dark:bg-input/30 dark:text-foreground dark:hover:bg-input/50"
                >
                  Cancel
                </Button>
              </div>
            )}
          </div>
        </>
      ) : (
        <>
        <EditForm
          form={editForm}
          mutating={mutating}
          savingLabel={mutationPending === "approve-edit"}
          onChange={setEditForm}
          onCancel={() => {
            setIsEditing(false);
            setConfirmingRegeneration(false);
            setEditForm(toEditable(recommendation.generated_content));
          }}
          onSaveAndApprove={() => onSaveEditsAndApprove(toContent(editForm))}
        />
        {confirmingRegeneration ? (
          <div role="group" aria-label="Confirm regeneration" className="mt-4 flex flex-wrap items-center gap-2">
            <p className="text-sm text-muted-foreground">A new draft will replace your unsaved edits if regeneration succeeds.</p>
            <Button type="button" variant="outline" disabled={mutating} onClick={() => {
              setConfirmingRegeneration(false);
              onRegenerate();
            }}>Regenerate and replace edits</Button>
            <Button type="button" variant="ghost" disabled={mutating} onClick={() => setConfirmingRegeneration(false)}>Keep editing</Button>
          </div>
        ) : (
          <Button type="button" variant="outline" className="mt-4" disabled={mutating} onClick={() => {
            const saved = toEditable(content);
            if (Object.keys(saved).some((key) => saved[key as keyof EditableContent] !== editForm[key as keyof EditableContent])) {
              setConfirmingRegeneration(true);
            } else {
              onRegenerate();
            }
          }}>Regenerate</Button>
        )}
        </>
      )}
    </div>
  );
}

function ContentSummary({ content }: { content: RecommendationContent }) {
  return (
    <div className="mt-3 space-y-4">
      <p className="text-sm leading-6 text-foreground">{content.summary}</p>
      {content.strengths.length > 0 ? (
        <div>
          <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Strengths
          </h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-foreground">
            {content.strengths.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {content.focus_areas.length > 0 ? (
        <div>
          <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Focus areas
          </h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-foreground">
            {content.focus_areas.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <div>
        <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          Recommended actions
        </h3>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-foreground">
          {content.recommended_actions.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function EditForm({
  form,
  mutating,
  savingLabel,
  onChange,
  onCancel,
  onSaveAndApprove,
}: {
  form: EditableContent;
  mutating: boolean;
  savingLabel: boolean;
  onChange: (form: EditableContent) => void;
  onCancel: () => void;
  onSaveAndApprove: () => void;
}) {
  const summaryValid = form.summary.trim().length > 0;
  const actionsValid = linesToList(form.recommendedActions).length > 0;
  const canSave = summaryValid && actionsValid && !mutating;

  return (
    <form
      className="mt-3 space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSave) {
          onSaveAndApprove();
        }
      }}
    >
      <div>
        <Label htmlFor="recommendation-summary">Summary</Label>
        <textarea
          id="recommendation-summary"
          rows={2}
          maxLength={400}
          disabled={mutating}
          value={form.summary}
          onChange={(event) =>
            onChange({ ...form, summary: event.target.value })
          }
          className={TEXTAREA_CLASS}
        />
        {!summaryValid ? (
          <p role="alert" className="mt-1 text-xs text-red-700 dark:text-red-300">
            Summary must not be empty.
          </p>
        ) : null}
      </div>

      <div>
        <Label htmlFor="recommendation-strengths">
          Strengths (up to 3, one per line)
        </Label>
        <textarea
          id="recommendation-strengths"
          rows={3}
          disabled={mutating}
          value={form.strengths}
          onChange={(event) =>
            onChange({ ...form, strengths: event.target.value })
          }
          className={TEXTAREA_CLASS}
        />
      </div>

      <div>
        <Label htmlFor="recommendation-focus-areas">
          Focus areas (up to 3, one per line)
        </Label>
        <textarea
          id="recommendation-focus-areas"
          rows={3}
          disabled={mutating}
          value={form.focusAreas}
          onChange={(event) =>
            onChange({ ...form, focusAreas: event.target.value })
          }
          className={TEXTAREA_CLASS}
        />
      </div>

      <div>
        <Label htmlFor="recommendation-actions">
          Recommended actions (1 to 3, one per line)
        </Label>
        <textarea
          id="recommendation-actions"
          rows={3}
          disabled={mutating}
          value={form.recommendedActions}
          onChange={(event) =>
            onChange({ ...form, recommendedActions: event.target.value })
          }
          className={TEXTAREA_CLASS}
        />
        {!actionsValid ? (
          <p role="alert" className="mt-1 text-xs text-red-700 dark:text-red-300">
            At least one recommended action is required.
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-3">
        <Button
          type="submit"
          size="lg"
          disabled={!canSave}
          className="h-11 rounded-xl bg-sky-900 px-5 text-white hover:bg-sky-800 dark:bg-sky-500 dark:text-sky-950 dark:hover:bg-sky-400"
        >
          {savingLabel ? (
            <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
          ) : (
            <CircleCheck aria-hidden="true" className="size-4" />
          )}
          Save edits and approve
        </Button>
        <Button
          type="button"
          variant="outline"
          size="lg"
          disabled={mutating}
          onClick={onCancel}
          className="h-11 rounded-xl border-slate-200 bg-white px-5 text-slate-700 hover:bg-slate-50 dark:border-input dark:bg-input/30 dark:text-foreground dark:hover:bg-input/50"
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
