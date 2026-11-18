"use client";

import { CircleAlert, CircleCheck, LoaderCircle, RotateCw } from "lucide-react";
import Link from "next/link";
import { useContext, useEffect, useRef, useState } from "react";
import { AuthContext } from "@/components/auth/auth-provider";
import type { AssignmentOverrides } from "@/lib/assessments/types";

import { AssessmentPageShell } from "@/components/assessments/assessment-page-shell";
import { AssignStudentForm } from "@/components/assessments/assign-student-form";
import { AssignClassesForm } from "@/components/assessments/assign-classes-form";
import { TeacherAssignmentList } from "@/components/assessments/teacher-assignment-list";
import { Button } from "@/components/ui/button";
import { loadStudentPicker } from "@/lib/accounts/client";
import type { StudentPickerRecord } from "@/lib/accounts/types";
import {
  assignStudentToAssessment,
  assignClassesToAssessment,
  grantAssessmentRetake,
  loadAssignableAssessments,
  loadTeacherAssignments,
  parseAssessmentRouteId,
  unassignStudentFromAssessment,
} from "@/lib/assessments/client";
import type {
  AssignableAssessmentListItem,
  AssignStudentInput,
  AssignmentApiError,
  ClassAssignmentInput,
  TeacherAssignmentListItem,
} from "@/lib/assessments/types";

const KNOWN_ASSIGNMENT_ERROR_CODES = new Set([
  "assessment.not_published",
  "student.ineligible",
  "assignment.invalid",
  "assignment.already_exists",
  "assignment.has_submission",
  "assignment.retake_invalid_transition",
]);

const BACK_LINK_CLASS =
  "mt-5 inline-flex min-h-11 items-center justify-center rounded-xl border border-amber-300 bg-white px-4 text-sm font-semibold text-amber-950 outline-none transition hover:bg-amber-100 focus-visible:ring-3 focus-visible:ring-amber-500/30 dark:border-amber-900/50 dark:bg-card dark:text-amber-200 dark:hover:bg-amber-950/40";

function assignmentsLoadError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "Managing assignments is available only to teachers and administrators.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not load this assessment's assignments. Please try again.";
}

function metadataLoadError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "You do not have permission to confirm this assessment's status.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable.";
  }
  return "We could not confirm this assessment's current status.";
}

function studentsLoadError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "The student picker is available only to teachers and administrators.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not load active students. Please try again.";
}

function actionErrorMessage(
  status: number,
  error: AssignmentApiError | null,
): string {
  if (error && KNOWN_ASSIGNMENT_ERROR_CODES.has(error.code)) {
    return error.detail;
  }
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "You do not have permission to manage this assessment's assignments.";
  }
  if (status === 404) return "This assessment is no longer available.";
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not complete this action. Please try again.";
}

type Phase =
  | { kind: "loading" }
  | { kind: "not-found" }
  | { kind: "error"; message: string }
  | { kind: "ready"; assignments: TeacherAssignmentListItem[] };

// Metadata (whether this assessment is still one of the actor's own
// PUBLISHED, assignable assessments) is ancillary to the assignment list: a
// metadata failure must never be mistaken for "no longer assignable", and
// must never hide an already-loaded assignment list.
type MetadataState =
  | { kind: "loading" }
  | { kind: "available"; assessment: AssignableAssessmentListItem }
  | { kind: "not-assignable" }
  | { kind: "error"; message: string };

type StudentsState =
  | { kind: "loading" }
  | { kind: "available"; students: StudentPickerRecord[] }
  | { kind: "error"; message: string };

type RefreshOutcome =
  | { kind: "success"; assignments: TeacherAssignmentListItem[] }
  | { kind: "not-found" }
  | { kind: "failed" };

interface AssessmentAssignmentDetailPageProps {
  assessmentId: string;
}

export function AssessmentAssignmentDetailPage({
  assessmentId,
}: AssessmentAssignmentDetailPageProps) {
  return <AssessmentAssignmentDetail key={assessmentId} assessmentId={assessmentId} />;
}

function AssessmentAssignmentDetail({
  assessmentId: rawAssessmentId,
}: AssessmentAssignmentDetailPageProps) {
  const assessmentId = parseAssessmentRouteId(rawAssessmentId);
  const auth = useContext(AuthContext);
  const [pendingOverrides, setPendingOverrides] = useState(false);
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [metadataState, setMetadataState] = useState<MetadataState>({
    kind: "loading",
  });
  const [studentsState, setStudentsState] = useState<StudentsState>({
    kind: "loading",
  });
  const [requestVersion, setRequestVersion] = useState(0);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingAssign, setPendingAssign] = useState(false);
  const [pendingClasses, setPendingClasses] = useState(false);
  const [classFormResetVersion, setClassFormResetVersion] = useState(0);
  const [pendingUnassignId, setPendingUnassignId] = useState<number | null>(
    null,
  );
  const [pendingRetakeId, setPendingRetakeId] = useState<number | null>(null);
  const [retakeConfirmationId, setRetakeConfirmationId] = useState<
    number | null
  >(null);
  const [assignFormResetVersion, setAssignFormResetVersion] = useState(0);
  const generationRef = useRef(0);
  const mountedRef = useRef(true);
  const mutationRef = useRef<AbortController | null>(null);
  const classSuccessFeedback = useRef<HTMLDivElement>(null);
  const focusClassSuccess = useRef(false);

  const mutationPending =
    pendingOverrides || pendingClasses || pendingAssign || pendingUnassignId !== null || pendingRetakeId !== null;

  useEffect(() => {
    if (mutationPending || !focusClassSuccess.current) return;
    focusClassSuccess.current = false;
    const feedback = classSuccessFeedback.current;
    if (feedback?.isConnected && document.activeElement === document.body) feedback.focus({ preventScroll: true });
  }, [mutationPending, actionMessage]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      mutationRef.current?.abort();
    };
  }, []);

  /**
   * Event-driven retry: resets every loading-related state to its initial
   * value and then bumps `requestVersion`, so the loading effect below never
   * needs to set state synchronously in its own body. The initial mount
   * already starts in these same "loading" states via `useState`.
   */
  function retryLoad() {
    if (mutationRef.current) return;
    setPhase({ kind: "loading" });
    setMetadataState({ kind: "loading" });
    setStudentsState({ kind: "loading" });
    setActionMessage(null);
    setActionError(null);
    setRequestVersion((value) => value + 1);
  }

  useEffect(() => {
    if (!assessmentId) {
      return;
    }

    const controller = new AbortController();
    const generation = generationRef.current + 1;
    generationRef.current = generation;

    // The assignment list is authoritative for the main page phase. Metadata
    // and the student picker are ancillary: Promise.allSettled ensures a
    // rejected ancillary request cannot reject the whole load or hide a
    // successfully loaded assignment list.
    void Promise.allSettled([
      loadTeacherAssignments(assessmentId, controller.signal),
      loadAssignableAssessments(controller.signal),
      loadStudentPicker(controller.signal),
    ]).then(([assignmentsSettled, metadataSettled, studentsSettled]) => {
      if (controller.signal.aborted || generationRef.current !== generation) {
        return;
      }

      if (assignmentsSettled.status === "rejected") {
        setPhase({ kind: "error", message: assignmentsLoadError(0) });
      } else {
        const assignmentsResult = assignmentsSettled.value;
        if (!assignmentsResult.ok) {
          setPhase(
            assignmentsResult.status === 404
              ? { kind: "not-found" }
              : {
                  kind: "error",
                  message: assignmentsLoadError(assignmentsResult.status),
                },
          );
        } else {
          setPhase({ kind: "ready", assignments: assignmentsResult.data });
        }
      }

      if (metadataSettled.status === "rejected") {
        setMetadataState({ kind: "error", message: metadataLoadError(0) });
      } else if (!metadataSettled.value.ok) {
        setMetadataState({
          kind: "error",
          message: metadataLoadError(metadataSettled.value.status),
        });
      } else {
        const found =
          metadataSettled.value.data.find(
            (item) => item.id === assessmentId,
          ) ?? null;
        setMetadataState(
          found ? { kind: "available", assessment: found } : { kind: "not-assignable" },
        );
      }

      if (studentsSettled.status === "rejected") {
        setStudentsState({ kind: "error", message: studentsLoadError(0) });
      } else if (!studentsSettled.value.ok) {
        setStudentsState({
          kind: "error",
          message: studentsLoadError(studentsSettled.value.status),
        });
      } else {
        setStudentsState({
          kind: "available",
          students: studentsSettled.value.data,
        });
      }
    });

    return () => controller.abort();
  }, [assessmentId, requestVersion]);

  /**
   * Refreshes the assignment list authoritatively and classifies its own
   * outcome, so a refresh failure that follows a confirmed successful
   * mutation is never mistaken for the mutation itself having failed.
   */
  async function refreshAssignments(
    controller: AbortController,
    preserveOnNotFound = false,
  ): Promise<RefreshOutcome | null> {
    if (!assessmentId) return null;

    try {
      const result = await loadTeacherAssignments(assessmentId, controller.signal);
      if (controller.signal.aborted || !mountedRef.current) return null;

      if (result.ok) {
        setPhase({ kind: "ready", assignments: result.data });
        return { kind: "success", assignments: result.data };
      }
      if (result.status === 404) {
        if (preserveOnNotFound) return { kind: "failed" };
        setPhase({ kind: "not-found" });
        return { kind: "not-found" };
      }
      return { kind: "failed" };
    } catch (reason: unknown) {
      if (
        controller.signal.aborted ||
        (reason instanceof DOMException && reason.name === "AbortError")
      ) {
        return null;
      }
      return { kind: "failed" };
    }
  }

  // A synchronous shared lock also prevents dispatches before React rerenders.
  function beginMutation() {
    if (!assessmentId || mutationRef.current) return null;
    const controller = new AbortController();
    mutationRef.current = controller;
    return controller;
  }

  async function saveOverrides(assignment: TeacherAssignmentListItem, value: AssignmentOverrides): Promise<boolean> {
    if (auth?.user?.role !== "TEACHER") return false;
    const controller = beginMutation();
    if (!controller) return false;
    setPendingOverrides(true); setActionError(null); setRetakeConfirmationId(null);
    try {
      const response = await fetch(`/api/assessments/${assessmentId}/assignments/${assignment.id}`, {
        method: "PATCH", credentials: "same-origin", cache: "no-store", signal: controller.signal,
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(value),
      });
      if (controller.signal.aborted || !mountedRef.current) return false;
      if (!response.ok) return false;
      const payload: unknown = await response.json();
      if (!payload || typeof payload !== "object" || !("updated" in payload) || payload.updated !== true) return false;
      const refreshed = await refreshAssignments(controller, true);
      if (controller.signal.aborted || !mountedRef.current) return false;
      setActionMessage(refreshed?.kind === "success" ? "Student exceptions saved." : "Student exceptions saved; refresh the assignment list to confirm the displayed rules.");
      return refreshed?.kind === "success";
    } catch { return false; }
    finally {
      if (mutationRef.current === controller) mutationRef.current = null;
      if (mountedRef.current) setPendingOverrides(false);
    }
  }

  async function handleAssignClasses(input: ClassAssignmentInput) {
    if (!assessmentId || metadataState.kind !== "available") return;
    const controller = beginMutation();
    if (!controller) return;
    setPendingClasses(true); setActionMessage(null); setActionError(null);
    try {
      const result = await assignClassesToAssessment(assessmentId, input, controller.signal);
      if (!mountedRef.current || controller.signal.aborted) return;
      if (result.ok) {
        focusClassSuccess.current = true;
        setActionMessage(`${result.data.class_assignments_created} ${result.data.class_assignments_created === 1 ? "class" : "classes"} assigned to ${result.data.student_assignments_created} ${result.data.student_assignments_created === 1 ? "student" : "students"}.`);
        setClassFormResetVersion((value) => value + 1);
        const refresh = await refreshAssignments(controller, true);
        if (!mountedRef.current || controller.signal.aborted) return;
        if (refresh?.kind === "failed") setActionError("Class assignment succeeded, but the visible assignment list could not be refreshed. Reload the page to see the latest list.");
      } else {
        const message = result.error?.detail ?? (result.status === 404
          ? "This assessment or a selected class is no longer available."
          : actionErrorMessage(result.status, null));
        setActionError(result.status >= 500
          ? `${message} We could not confirm class assignment. Reload the assignment list before trying again.`
          : `${message} No classes were assigned.`);
        if (result.error?.code === "class_assignment.assessment_not_published") setMetadataState({ kind: "not-assignable" });
      }
    } catch (reason: unknown) {
      if (!controller.signal.aborted && mountedRef.current && !(reason instanceof DOMException && reason.name === "AbortError")) {
        // A lost response does not prove that the atomic backend operation failed.
        setActionError("We could not confirm class assignment. Reload the assignment list before trying again.");
      }
    } finally {
      if (mutationRef.current === controller) mutationRef.current = null;
      if (mountedRef.current && !controller.signal.aborted) setPendingClasses(false);
    }
  }

  async function handleAssign(input: AssignStudentInput) {
    if (!assessmentId || mutationPending) return;
    const controller = beginMutation();
    if (!controller) return;

    setPendingAssign(true);
    setActionMessage(null);
    setActionError(null);

    try {
      const result = await assignStudentToAssessment(
        assessmentId,
        input,
        controller.signal,
      );
      if (!mountedRef.current) return;

      if (result.ok) {
        // The mutation is confirmed successful regardless of what the
        // follow-up refresh does, so the form's selection resets now.
        setAssignFormResetVersion((value) => value + 1);
        const refresh = await refreshAssignments(controller);
        if (!mountedRef.current) return;
        if (refresh?.kind === "failed") {
          setActionError(
            "The student was assigned, but the visible assignment list could not be refreshed. Reload the page to see the latest list.",
          );
        } else {
          setActionMessage("Student assigned.");
        }
        return;
      }

      // The mutation itself failed: report its fixed detail and, for the
      // two cases where the server state may have moved on regardless,
      // refresh the assignment list without letting that refresh's own
      // outcome overwrite or hide this conflict message.
      setActionError(actionErrorMessage(result.status, result.error));
      if (result.error?.code === "assignment.already_exists") {
        await refreshAssignments(controller);
      }
      if (result.error?.code === "assessment.not_published") {
        setMetadataState({ kind: "not-assignable" });
        await refreshAssignments(controller);
      }
    } catch (reason: unknown) {
      if (reason instanceof DOMException && reason.name === "AbortError") {
        return;
      }
      if (mountedRef.current) {
        setActionError(actionErrorMessage(0, null));
      }
    } finally {
      if (mutationRef.current === controller) mutationRef.current = null;
      if (mountedRef.current) {
        setPendingAssign(false);
      }
    }
  }

  async function handleUnassign(assignment: TeacherAssignmentListItem) {
    if (!assessmentId || mutationPending) return;
    const controller = beginMutation();
    if (!controller) return;

    setPendingUnassignId(assignment.id);
    setActionMessage(null);
    setActionError(null);

    try {
      const result = await unassignStudentFromAssessment(
        assessmentId,
        assignment.id,
        controller.signal,
      );
      if (!mountedRef.current) return;

      if (result.ok) {
        const refresh = await refreshAssignments(controller);
        if (!mountedRef.current) return;
        if (refresh?.kind === "failed") {
          setActionError(
            "The student was unassigned, but the visible assignment list could not be refreshed. Reload the page to see the latest list.",
          );
        } else {
          setActionMessage("Student unassigned.");
        }
        return;
      }

      setActionError(actionErrorMessage(result.status, result.error));
      if (result.error?.code === "assignment.has_submission") {
        await refreshAssignments(controller);
      }
    } catch (reason: unknown) {
      if (reason instanceof DOMException && reason.name === "AbortError") {
        return;
      }
      if (mountedRef.current) {
        setActionError(actionErrorMessage(0, null));
      }
    } finally {
      if (mutationRef.current === controller) mutationRef.current = null;
      if (mountedRef.current) {
        setPendingUnassignId(null);
      }
    }
  }

  async function handleGrantRetake(assignment: TeacherAssignmentListItem) {
    if (!assessmentId || mutationPending) return;
    const controller = beginMutation();
    if (!controller) return;

    setPendingRetakeId(assignment.id);
    setActionMessage(null);
    setActionError(null);

    try {
      const result = await grantAssessmentRetake(
        assessmentId,
        assignment.id,
        controller.signal,
      );
      if (!mountedRef.current) return;

      setRetakeConfirmationId(null);
      if (result.ok) {
        const refresh = await refreshAssignments(controller);
        if (!mountedRef.current) return;
        if (refresh?.kind === "failed") {
          setActionError(
            "The retake was granted, but the visible assignment list could not be refreshed. Reload the page to see the latest list.",
          );
        } else {
          setActionMessage("Retake granted.");
        }
        return;
      }

      setActionError(actionErrorMessage(result.status, result.error));
      if (
        result.error?.code === "assignment.retake_invalid_transition" ||
        result.status === 404
      ) {
        await refreshAssignments(controller);
      }
    } catch (reason: unknown) {
      if (reason instanceof DOMException && reason.name === "AbortError") {
        return;
      }
      if (mountedRef.current) {
        setActionError(actionErrorMessage(0, null));
      }
    } finally {
      if (mutationRef.current === controller) mutationRef.current = null;
      if (mountedRef.current) {
        setPendingRetakeId(null);
      }
    }
  }

  let content: React.ReactNode;
  if (!assessmentId) {
    content = (
      <section
        data-assignment-detail-unavailable
        role="alert"
        className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
      >
        <div className="flex items-start gap-3">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div>
            <h2 className="font-semibold">Assessment unavailable</h2>
            <p className="mt-1 text-sm leading-6">
              This assessment is unavailable or no longer assignable.
            </p>
          </div>
        </div>
        <Link href="/workspace/assessments" className={BACK_LINK_CLASS}>
          Back to assessments
        </Link>
      </section>
    );
  } else if (phase.kind === "loading") {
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
        Loading assignments.
      </div>
    );
  } else if (phase.kind === "not-found") {
    content = (
      <section
        data-assignment-detail-unavailable
        role="alert"
        className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
      >
        <div className="flex items-start gap-3">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div>
            <h2 className="font-semibold">Assessment unavailable</h2>
            <p className="mt-1 text-sm leading-6">
              This assessment is unavailable or you do not own it.
            </p>
          </div>
        </div>
        <Link href="/workspace/assessments" className={BACK_LINK_CLASS}>
          Back to assessments
        </Link>
      </section>
    );
  } else if (phase.kind === "error") {
    content = (
      <section
        data-assignment-detail-unavailable
        role="alert"
        className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
      >
        <div className="flex items-start gap-3">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div>
            <h2 className="font-semibold">Assignments unavailable</h2>
            <p className="mt-1 text-sm leading-6">{phase.message}</p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={() => retryLoad()}
          className="mt-5 h-11 rounded-xl border-amber-300 bg-white px-4 text-amber-950 hover:bg-amber-100 dark:border-amber-900/50 dark:bg-card dark:text-amber-200 dark:hover:bg-amber-950/40"
        >
          <RotateCw aria-hidden="true" className="size-4" />
          Try again
        </Button>
      </section>
    );
  } else {
    const assignedStudentIds = new Set(
      phase.assignments.map((assignment) => assignment.student_id),
    );
    const assignmentAllowed = metadataState.kind === "available";
    const studentsLoading = studentsState.kind === "loading";
    const studentsErrorMessage =
      studentsState.kind === "error" ? studentsState.message : null;
    const availableStudents =
      studentsState.kind === "available"
        ? studentsState.students.filter(
            (student) => !assignedStudentIds.has(student.id),
          )
        : null;

    const disabledReason =
      metadataState.kind === "not-assignable"
        ? "This assessment is no longer available for new assignments."
        : metadataState.kind === "error"
          ? "New assignments are disabled until the assessment's status can be confirmed. Retry using the banner above."
          : "Checking whether this assessment is still assignable...";

    content = (
      <div className="grid gap-6">
        {actionMessage ? (
          <div
            ref={classSuccessFeedback}
            tabIndex={-1}
            role="status"
            aria-live="polite"
            className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200"
          >
            <CircleCheck aria-hidden="true" className="size-5 shrink-0" />
            {actionMessage}
          </div>
        ) : null}
        {actionError ? (
          <div
            role="alert"
            aria-live="assertive"
            className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-900 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200"
          >
            <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
            {actionError}
          </div>
        ) : null}

        {metadataState.kind === "not-assignable" ? (
          <div
            role="status"
            className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
          >
            Assignment management is read-only for this assessment. Existing
            assignments remain available below.
          </div>
        ) : metadataState.kind === "error" ? (
          <div
            role="alert"
            aria-live="assertive"
            className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
          >
            <p>
              We could not confirm whether this assessment can still receive
              new assignments: {metadataState.message} New assignments are
              disabled until this is retried. Existing assignments below are
              unaffected.
            </p>
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={() => retryLoad()}
              className="mt-3 h-11 rounded-xl border-amber-300 bg-white px-4 text-amber-950 hover:bg-amber-100 dark:border-amber-900/50 dark:bg-card dark:text-amber-200 dark:hover:bg-amber-950/40"
            >
              <RotateCw aria-hidden="true" className="size-4" />
              Retry
            </Button>
          </div>
        ) : null}

        <AssignClassesForm
          key={`classes-${classFormResetVersion}`}
          assignmentDisabled={!assignmentAllowed}
          disabledReason={disabledReason}
          controlsDisabled={mutationPending}
          isSubmitting={pendingClasses}
          onAssign={(input) => void handleAssignClasses(input)}
        />

        <TeacherAssignmentList
          onSaveOverrides={auth?.user?.role === "TEACHER" ? saveOverrides : undefined}
          assignments={phase.assignments}
          pendingUnassignId={pendingUnassignId}
          pendingRetakeId={pendingRetakeId}
          retakeConfirmationId={retakeConfirmationId}
          controlsDisabled={mutationPending}
          assignmentAllowed={assignmentAllowed}
          onUnassign={(assignment) => void handleUnassign(assignment)}
          onRequestRetake={(assignment) =>
            setRetakeConfirmationId(assignment.id)
          }
          onConfirmRetake={(assignment) => void handleGrantRetake(assignment)}
          onCancelRetake={() => setRetakeConfirmationId(null)}
        />

        <AssignStudentForm
          key={`student-${assignFormResetVersion}`}
          availableStudents={availableStudents}
          studentsLoading={studentsLoading}
          studentsError={studentsErrorMessage}
          assignmentDisabled={!assignmentAllowed}
          disabledReason={disabledReason}
          controlsDisabled={mutationPending}
          isSubmitting={pendingAssign}
          onAssign={(input) => void handleAssign(input)}
        />
      </div>
    );
  }

  const metadataAssessment =
    metadataState.kind === "available" ? metadataState.assessment : null;
  const title =
    phase.kind === "ready"
      ? (metadataAssessment?.title ?? `Assessment #${assessmentId} assignments`)
      : "Assessment assignments";
  const description = metadataAssessment
    ? `Manage which active students are assigned to "${metadataAssessment.title}".`
    : "Manage the students assigned to this assessment.";

  return (
    <AssessmentPageShell
      eyebrow="Manage assignments"
      title={title}
      description={description}
      backHref="/workspace/assessments"
      backLabel="Back to assessments"
    >
      {content}
    </AssessmentPageShell>
  );
}
