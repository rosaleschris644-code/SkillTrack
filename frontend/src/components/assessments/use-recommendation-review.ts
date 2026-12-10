"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

import {
  approveSubmissionRecommendationWithEdits,
  generateSubmissionRecommendation,
  loadTeacherSubmissionRecommendation,
  loadTeacherSubmissionResultDetail,
  regenerateTeacherRecommendation,
  rejectSubmissionRecommendation,
  type RecommendationResult,
} from "@/lib/assessments/client";
import { matchesResultIdentity } from "@/lib/assessments/teacher-grading-result";
import {
  parseTeacherRecommendation,
  recommendationTimestamp,
  trimRecommendationText,
  type RecommendationContent,
  type TeacherRecommendation,
  type TeacherResultDetail,
} from "@/lib/assessments/types";

type Decision =
  | { kind: "approve"; reviewed: TeacherRecommendation; content: RecommendationContent }
  | { kind: "reject"; reviewed: TeacherRecommendation }
  | { kind: "regenerate"; reviewed: TeacherRecommendation };
type Intent = { kind: "generate" } | Decision;
type Operation = Intent["kind"] | "load" | "verify" | "check";
type ReadState = "loading" | "failed" | "empty" | "ready";
type Evidence =
  | { kind: "ready"; value: TeacherRecommendation }
  | { kind: "empty" | "failed" | "access" };

export function isFinalizedRecommendationResult(result: TeacherResultDetail) {
  return !result.grading_pending && (result.status === "SCORED" || result.status === "RESULT_PUBLISHED");
}

export function normalizedRecommendation(content: RecommendationContent): RecommendationContent {
  return {
    summary: trimRecommendationText(content.summary),
    strengths: content.strengths.map(trimRecommendationText),
    focus_areas: content.focus_areas.map(trimRecommendationText),
    recommended_actions: content.recommended_actions.map(trimRecommendationText),
  };
}

export function sameRecommendationContent(a: RecommendationContent, b: RecommendationContent) {
  return JSON.stringify(normalizedRecommendation(a)) === JSON.stringify(normalizedRecommendation(b));
}

function sameTimestamp(a: string | null, b: string | null) {
  return a === b || (a !== null && b !== null && recommendationTimestamp(a) === recommendationTimestamp(b));
}

function matchesRevision(a: TeacherRecommendation, b: TeacherRecommendation) {
  return a.id === b.id && sameTimestamp(a.updated_at, b.updated_at) &&
    a.status === b.status && a.source === b.source &&
    sameRecommendationContent(a.generated_content, b.generated_content) &&
    a.is_teacher_revised === b.is_teacher_revised && sameTimestamp(a.reviewed_at, b.reviewed_at) &&
    (a.final_content === null || b.final_content === null
      ? a.final_content === b.final_content
      : sameRecommendationContent(a.final_content, b.final_content));
}

function isNewer(a: TeacherRecommendation, b: TeacherRecommendation) {
  return Number(recommendationTimestamp(a.updated_at)) > Number(recommendationTimestamp(b.updated_at));
}

function canAccept(previous: TeacherRecommendation | null, next: TeacherRecommendation) {
  if (!previous) return true;
  if (previous.id !== next.id || !sameTimestamp(previous.created_at, next.created_at)) return false;
  if (matchesRevision(previous, next)) return true;
  return previous.status === "PENDING_TEACHER_REVIEW" && isNewer(next, previous);
}

function receiptMatches(intent: Intent, value: TeacherRecommendation) {
  if (intent.kind === "generate") return value.status === "PENDING_TEACHER_REVIEW";
  if (!canAccept(intent.reviewed, value) || !isNewer(value, intent.reviewed)) return false;
  if (intent.kind === "regenerate") return value.status === "PENDING_TEACHER_REVIEW";
  if (intent.kind === "reject") return value.status === "REJECTED";
  return value.status === "APPROVED" && value.final_content !== null &&
    sameRecommendationContent(value.final_content, intent.content);
}

function definiteFailure(response: Extract<RecommendationResult<TeacherRecommendation>, { ok: false }>) {
  if (response.status === 429) return "The request limit was reached. Wait before starting another action.";
  if (response.status === 409 && response.error?.code === "assessment.archived") {
    return "This assessment is archived. Recommendation changes are unavailable.";
  }
  if (response.status !== 400) return null;
  switch (response.error?.code) {
    case "recommendation.regeneration_failed":
      return "The replacement could not be generated. Your current draft and edits are still available.";
    case "recommendation.invalid_content":
      return "The content was rejected. Review your entries before confirming again.";
    case "recommendation.invalid":
      return "The recommendation request was rejected.";
    default:
      return null;
  }
}

type Options = {
  result: TeacherResultDetail;
  mutationsAllowed: boolean;
  onResultUnavailable: (status: number) => void;
  onCheckLifecycle: () => void;
  isResultAccessDenied?: () => boolean;
};

export function useRecommendationReview({ result, mutationsAllowed, onResultUnavailable, onCheckLifecycle, isResultAccessDenied }: Options) {
  const { assessment_id: assessmentId, id: submissionId } = result;
  const [readState, setReadState] = useState<ReadState>("loading");
  const [recommendation, setRecommendation] = useState<TeacherRecommendation | null>(null);
  const [operation, setOperation] = useState<Operation | null>("load");
  const [notice, setNotice] = useState("");
  const [unresolved, setUnresolved] = useState<Intent | null>(null);
  const [replacementCount, setReplacementCount] = useState(0);
  const active = useRef<AbortController | null>(null);
  const observed = useRef<TeacherRecommendation | null>(null);
  const pending = useRef<Intent | null>(null);
  const context = useRef({ result, mutationsAllowed, onResultUnavailable, onCheckLifecycle });
  const accessLost = useRef(false);

  useLayoutEffect(() => {
    context.current = { result, mutationsAllowed, onResultUnavailable, onCheckLifecycle };
  }, [result, mutationsAllowed, onResultUnavailable, onCheckLifecycle]);

  // The parent can receive an access denial before React unmounts this workspace.
  const current = (request: AbortController) =>
    active.current === request && !request.signal.aborted && !isResultAccessDenied?.();

  function clearAccess(status: number) {
    accessLost.current = true;
    observed.current = null;
    pending.current = null;
    setRecommendation(null);
    setUnresolved(null);
    setReadState("failed");
    setNotice(status === 401 ? "Your session has expired. Sign in again." : "This result is unavailable.");
    context.current.onResultUnavailable(status);
  }

  function adopt(next: TeacherRecommendation) {
    const previous = observed.current;
    const accepted = previous && matchesRevision(previous, next) ? previous : next;
    observed.current = accepted;
    setRecommendation(accepted);
    setReadState("ready");
  }

  async function read(request: AbortController): Promise<Evidence> {
    const response = await loadTeacherSubmissionRecommendation(assessmentId, submissionId, request.signal);
    if (!current(request)) return { kind: "failed" };
    if (response.ok) {
      const value = parseTeacherRecommendation(response.data);
      return value && canAccept(observed.current, value) ? { kind: "ready", value } : { kind: "failed" };
    }
    if (response.status === 401 || response.status === 403) {
      clearAccess(response.status);
      return { kind: "access" };
    }
    if (response.status !== 404) return { kind: "failed" };

    // An exact recommendation 404 does not establish that the result is still accessible.
    const exact = await loadTeacherSubmissionResultDetail(assessmentId, submissionId, request.signal);
    if (!current(request)) return { kind: "failed" };
    if (exact.ok && matchesResultIdentity(context.current.result, exact.data) &&
      isFinalizedRecommendationResult(exact.data)) {
      return observed.current ? { kind: "failed" } : { kind: "empty" };
    }
    if (exact.ok || [401, 403, 404].includes(exact.status)) {
      clearAccess(exact.ok ? 404 : exact.status);
      return { kind: "access" };
    }
    return { kind: "failed" };
  }

  function finish(request: AbortController) {
    if (!current(request)) return;
    active.current = null;
    setOperation(null);
  }

  function begin(next: Operation) {
    if (active.current || accessLost.current || isResultAccessDenied?.()) return null;
    const request = new AbortController();
    active.current = request;
    setOperation(next);
    setNotice("");
    return request;
  }

  async function load(request: AbortController) {
    try {
      const evidence = await read(request);
      if (!current(request)) return;
      if (evidence.kind === "ready") adopt(evidence.value);
      else if (evidence.kind === "empty") setReadState("empty");
      else if (evidence.kind === "failed") setReadState("failed");
    } catch {
      if (current(request)) setReadState("failed");
    } finally {
      finish(request);
    }
  }

  useEffect(() => {
    const request = new AbortController();
    active.current = request;
    queueMicrotask(() => {
      if (current(request)) void load(request);
    });
    return () => {
      active.current?.abort();
      active.current = null;
    };
    // The caller keys the workspace to the accepted result and the authenticated actor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assessmentId, submissionId]);

  function recover(intent: Intent) {
    pending.current = intent;
    setUnresolved(intent);
    setNotice("The outcome could not be confirmed. Check the saved recommendation before making another decision.");
  }

  async function mutate(intent: Intent) {
    if (!context.current.mutationsAllowed || pending.current) return;
    if (intent.kind === "generate" ? readState !== "empty" :
      !observed.current || observed.current.status !== "PENDING_TEACHER_REVIEW" ||
      !matchesRevision(intent.reviewed, observed.current)) return;
    const preflight = intent.kind === "approve" || intent.kind === "reject";
    const request = begin(preflight ? "verify" : intent.kind);
    if (!request) return;

    let dispatched = false;
    try {
      if (preflight) {
        const evidence = await read(request);
        if (!current(request) || evidence.kind === "access") return;
        if (evidence.kind !== "ready") {
          setNotice("The saved draft could not be verified. Review it and confirm again after a successful check.");
          return;
        }
        if (!matchesRevision(intent.reviewed, evidence.value)) {
          adopt(evidence.value);
          setNotice("The saved recommendation changed. Review the current revision before making a new decision.");
          return;
        }
        if (!context.current.mutationsAllowed) {
          setNotice("Assessment status must be confirmed before saving a decision.");
          return;
        }
        setOperation(intent.kind);
      }
      dispatched = true;
      let receipt: RecommendationResult<TeacherRecommendation>;
      switch (intent.kind) {
        case "generate":
          receipt = await generateSubmissionRecommendation(assessmentId, submissionId, request.signal);
          break;
        case "regenerate":
          receipt = await regenerateTeacherRecommendation(assessmentId, { submissionId }, request.signal);
          break;
        case "approve":
          receipt = await approveSubmissionRecommendationWithEdits(assessmentId, submissionId, intent.content, request.signal);
          break;
        case "reject":
          receipt = await rejectSubmissionRecommendation(assessmentId, submissionId, request.signal);
      }
      if (!current(request)) return;
      if (receipt.ok) {
        const value = parseTeacherRecommendation(receipt.data);
        if (!value || !receiptMatches(intent, value)) {
          recover(intent);
          return;
        }
        adopt(value);
        if (intent.kind === "regenerate") {
          setReplacementCount((count) => count + 1);
          setNotice("Recommendation regenerated. Review the replacement draft before deciding.");
        }
        return;
      }
      if (receipt.status === 401 || receipt.status === 403) {
        clearAccess(receipt.status);
        return;
      }
      const message = definiteFailure(receipt);
      if (message) {
        setNotice(message);
        if (receipt.error?.code === "assessment.archived") context.current.onCheckLifecycle();
        return;
      }
      recover(intent);
      if (receipt.status === 409) {
        setNotice("The saved recommendation conflicted with this action. Check the current saved recommendation before continuing.");
      }
      if (receipt.status === 404) {
        // Check the existing exact read contract before continuing to show protected evidence.
        const evidence = await read(request);
        if (current(request) && evidence.kind === "failed") setReadState("failed");
      }
    } catch {
      if (!current(request)) return;
      if (dispatched) recover(intent);
      else setNotice("The saved draft could not be checked. No decision was sent.");
    } finally {
      finish(request);
    }
  }

  async function checkSaved() {
    const intent = pending.current;
    if (!intent) return;
    const request = begin("check");
    if (!request) return;
    const unavailable = "The saved recommendation could not be verified. Check again when available.";
    try {
      const evidence = await read(request);
      if (!current(request) || evidence.kind === "access") return;
      if (evidence.kind === "failed") {
        setNotice(unavailable);
        return;
      }
      pending.current = null;
      setUnresolved(null);
      if (evidence.kind === "empty") {
        setReadState("empty");
        setNotice("No recommendation was found at the time of this check. The earlier request may still complete.");
      } else if (evidence.kind === "ready") {
        adopt(evidence.value);
        const status = evidence.value.status;
        if (status === "PENDING_TEACHER_REVIEW") {
          setNotice("The saved recommendation is pending. Review the current draft before making a fresh decision. The earlier request may still complete.");
        } else if (status === "APPROVED" && intent.kind === "approve" && evidence.value.final_content &&
          !sameRecommendationContent(evidence.value.final_content, intent.content)) {
          setNotice("The saved approval contains different content from the decision you attempted. The saved content is shown.");
        } else {
          setNotice(status === "APPROVED" ? "The saved recommendation is approved." : "The saved recommendation is rejected.");
        }
      }
    } catch {
      if (current(request)) setNotice(unavailable);
    } finally {
      finish(request);
    }
  }

  return {
    recommendation, readState, operation, notice, unresolved, replacementCount,
    active, pending, mutate, checkSaved,
    retry() {
      const request = begin("load");
      if (request) void load(request);
    },
  };
}
