"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  normalizedRecommendation,
  sameRecommendationContent,
  useRecommendationReview,
} from "@/components/assessments/use-recommendation-review";
import {
  parseRecommendationContent,
  RECOMMENDATION_MAX_ITEM_LENGTH,
  RECOMMENDATION_MAX_SUMMARY_LENGTH,
  trimRecommendationText,
  type RecommendationContent,
  type TeacherRecommendation,
  type TeacherResultDetail,
} from "@/lib/assessments/types";

const groupLabels = { strengths: "Strengths", focus_areas: "Focus areas", recommended_actions: "Recommended actions" } as const;
type Group = keyof typeof groupLabels;
const groups = Object.keys(groupLabels) as Group[];
const sourceLabels: Record<TeacherRecommendation["source"], string> = {
  GEMINI: "Gemini", GROQ: "Groq", CEREBRAS: "Cerebras", CLOUDFLARE: "Cloudflare Workers AI",
  RULE_BASED: "Rule-based fallback",
};
const progressLabels = {
  load: "Loading recommendation.",
  verify: "Checking the saved draft before sending your decision.",
  check: "Checking the saved recommendation.",
  generate: "Generating a recommendation draft.",
  regenerate: "Regenerating recommendation. The current draft stays visible until a replacement is saved.",
  approve: "Saving approval.",
  reject: "Saving rejection.",
} as const;
const fieldClass = "w-full min-w-0 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-70";

type Item = { id: number; text: string };
type Draft = {
  summary: string;
  lists: Record<Group, Item[]>;
  base: TeacherRecommendation;
  replacementCount: number;
};
type Confirmation =
  | { kind: "approve"; reviewed: TeacherRecommendation; content: RecommendationContent }
  | { kind: "reject"; reviewed: TeacherRecommendation }
  | { kind: "regenerate"; reviewed: TeacherRecommendation };

function draftContent(draft: Draft): RecommendationContent {
  return {
    summary: draft.summary,
    strengths: draft.lists.strengths.map(({ text }) => text),
    focus_areas: draft.lists.focus_areas.map(({ text }) => text),
    recommended_actions: draft.lists.recommended_actions.map(({ text }) => text),
  };
}

function textLength(value: string) {
  return Array.from(trimRecommendationText(value)).length;
}

function ContentSummary({ content }: { content: RecommendationContent }) {
  return (
    <div className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
      <p className="text-sm leading-6 whitespace-pre-line">{content.summary}</p>
      <div className="grid min-w-0 gap-3 @min-[32rem]/review-content:grid-cols-2">
        {groups.map((group) => content[group].length > 0 && (
          <div key={group} className={group === "recommended_actions" ? "@min-[32rem]/review-content:col-span-2" : undefined}>
            <h4 className="text-sm font-semibold">{groupLabels[group]}</h4>
            <ul className="mt-1 list-disc space-y-1 ps-5 text-sm leading-5">
              {content[group].map((item, index) => <li key={index} className="whitespace-pre-line">{item}</li>)}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

function RecommendationEvidence({ result }: { result: TeacherResultDetail }) {
  const { earned_points: earned, total_points: total, percentage, skill_breakdown: skills } = result;
  const validScore = Number.isFinite(earned) && Number.isFinite(total) && total > 0 && earned >= 0 && earned <= total;
  return (
    <aside aria-labelledby="recommendation-evidence" className="min-w-0 self-start rounded-lg border border-border bg-muted/35 p-3 sm:p-4 [overflow-wrap:anywhere]">
      <h3 id="recommendation-evidence" className="text-sm font-semibold">Performance evidence</h3>
      <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        <div>
          <dt className="text-xs text-muted-foreground">Saved score</dt>
          <dd className="font-semibold tabular-nums">{validScore ? [earned, total].join(" of ") : "Unavailable"}</dd>
        </div>
        {percentage !== null && Number.isInteger(percentage) && percentage >= 0 && percentage <= 100 && (
          <div>
            <dt className="text-xs text-muted-foreground">Percentage</dt>
            <dd className="font-semibold tabular-nums">{percentage}%</dd>
          </div>
        )}
      </dl>
      {skills.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">No skill evidence is available.</p> : (
        <details open className="mt-3 border-t border-border pt-2">
          <summary className="cursor-pointer rounded text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring">Saved skill evidence</summary>
          <ul className="mt-1 divide-y divide-border text-sm">
            {skills.map((skill) => (
              <li key={skill.skill_id} className="py-2">
                <div className="font-medium">{skill.skill_name}</div>
                <div className="text-xs leading-5 text-muted-foreground">
                  {skill.earned} of {skill.possible} points · {skill.level}
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}
    </aside>
  );
}

function Editor({ draft, disabled, setDraft, addItem, onReview, onCancel }: {
  draft: Draft;
  disabled: boolean;
  setDraft: (value: Draft) => void;
  addItem: () => Item;
  onReview: (content: RecommendationContent) => void;
  onCancel: () => void;
}) {
  const summaryLength = textLength(draft.summary);
  const summaryInvalid = summaryLength < 1 || summaryLength > RECOMMENDATION_MAX_SUMMARY_LENGTH;
  const formRef = useRef<HTMLFormElement>(null);
  const nextField = useRef<string | null>(null);

  useLayoutEffect(() => {
    if (!nextField.current) return;
    formRef.current?.querySelector<HTMLElement>("#" + nextField.current)?.focus();
    nextField.current = null;
  });

  function setItems(group: Group, items: Item[]) {
    setDraft({ ...draft, lists: { ...draft.lists, [group]: items } });
  }

  function verify(form: HTMLFormElement) {
    const reviewed = parseRecommendationContent(normalizedRecommendation(draftContent(draft)));
    if (reviewed) onReview(reviewed);
    else form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }

  return (
    <form ref={formRef} className="space-y-4" onSubmit={(event) => { event.preventDefault(); verify(event.currentTarget); }}>
      <p className="text-sm font-medium">Unsaved teacher edits</p>
      <div>
        <label htmlFor="recommendation-summary" className="text-sm font-medium">Summary</label>
        <textarea id="recommendation-summary" rows={3} value={draft.summary} className={fieldClass}
          disabled={disabled} aria-invalid={summaryInvalid} aria-describedby="recommendation-summary-length"
          onChange={(event) => setDraft({ ...draft, summary: event.target.value })} />
        <p id="recommendation-summary-length" className="text-xs text-muted-foreground">
          {summaryLength} / {RECOMMENDATION_MAX_SUMMARY_LENGTH} characters
          {summaryLength === 0 && " · Enter a summary."}
          {summaryLength > RECOMMENDATION_MAX_SUMMARY_LENGTH && " · Shorten the summary."}
        </p>
      </div>
      <div className="grid min-w-0 gap-4 @min-[32rem]/review-content:grid-cols-2">
        {groups.map((group) => {
          const entries = draft.lists[group];
          const required = group === "recommended_actions";
          const label = groupLabels[group];
          const addId = "recommendation-add-" + group;
          return (
            <fieldset key={group} disabled={disabled}
              className={required ? "min-w-0 space-y-2 @min-[32rem]/review-content:col-span-2" : "min-w-0 space-y-2"}>
              <legend className="text-sm font-semibold">{label} <span className="font-normal text-muted-foreground">({entries.length}/3)</span></legend>
              {entries.map((entry, index) => {
                const id = "recommendation-entry-" + entry.id;
                const length = textLength(entry.text);
                return (
                  <div key={entry.id} className="space-y-1">
                    <label htmlFor={id} className="text-xs font-medium">{label} {index + 1}</label>
                    <textarea id={id} className={fieldClass} rows={2} value={entry.text}
                      aria-invalid={length < 1 || length > RECOMMENDATION_MAX_ITEM_LENGTH} aria-describedby={id + "-length"}
                      onChange={(event) => setItems(group, entries.map((item) => item.id === entry.id
                        ? { ...item, text: event.target.value } : item))} />
                    <div className="flex flex-wrap items-center justify-between gap-x-2">
                      <p id={id + "-length"} className="text-xs text-muted-foreground">
                        {length} / {RECOMMENDATION_MAX_ITEM_LENGTH} characters
                        {length === 0 && " · Enter text or remove the entry."}
                        {length > RECOMMENDATION_MAX_ITEM_LENGTH && " · Shorten the entry."}
                      </p>
                      <Button type="button" variant="ghost" className="min-h-11" aria-label={"Remove " + label.toLowerCase() + " " + (index + 1)}
                        onClick={() => {
                          const neighbor = entries[index + 1] ?? entries[index - 1];
                          nextField.current = neighbor ? "recommendation-entry-" + neighbor.id : addId;
                          setItems(group, entries.filter((item) => item.id !== entry.id));
                        }}>Remove</Button>
                    </div>
                  </div>
                );
              })}
              {required && entries.length === 0 && <p className="text-xs text-muted-foreground">Add at least one recommended action.</p>}
              <Button id={addId} type="button" variant="outline" className="min-h-11" disabled={entries.length === 3}
                aria-invalid={required && entries.length === 0}
                onClick={() => {
                  const entry = addItem();
                  nextField.current = "recommendation-entry-" + entry.id;
                  setItems(group, [...entries, entry]);
                }}>Add {label.toLowerCase().replace(/s$/, "")}</Button>
            </fieldset>
          );
        })}
      </div>
      {!disabled && <div className="flex flex-wrap gap-2">
        <Button type="submit" size="lg">Review approval</Button>
        <Button type="button" variant="outline" size="lg" onClick={onCancel}>Cancel editing</Button>
      </div>}
    </form>
  );
}

type PanelProps = {
  result: TeacherResultDetail;
  mutationsAllowed: boolean;
  onResultUnavailable: (status: number) => void;
  onCheckLifecycle: () => void;
  isResultAccessDenied?: () => boolean;
};

export function TeacherRecommendationPanel(props: PanelProps) {
  const { result, mutationsAllowed } = props;
  const review = useRecommendationReview(props);
  const [edited, setDraft] = useState<Draft | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const nextItem = useRef(0);
  const section = useRef<HTMLElement>(null);
  const focusNext = useRef<string | null>(null);
  const confirmationAction = useRef<HTMLButtonElement | null>(null);
  const confirmationCancel = useRef<HTMLButtonElement>(null);
  const focusedActionRemoved = useRef(false);
  const rememberConfirmationAction = useCallback((button: HTMLButtonElement | null) => {
    if (!button && confirmationAction.current === document.activeElement) {
      focusedActionRemoved.current = true;
    }
    confirmationAction.current = button;
  }, []);
  const recommendation = review.recommendation;
  const pending = recommendation?.status === "PENDING_TEACHER_REVIEW";
  const draft = pending && edited?.replacementCount === review.replacementCount ? edited : null;
  const dirty = !!draft && !sameRecommendationContent(draftContent(draft), draft.base.generated_content);
  const changedDraft = !!draft && draft.base !== recommendation;
  const canChange = mutationsAllowed && !review.operation && !review.unresolved && review.readState !== "failed";
  const student = [result.student_first_name, result.student_last_name].map((name) => name.trim()).filter(Boolean).join(" ") || result.student_username;
  const { active, pending: pendingOperation } = review;

  useLayoutEffect(() => {
    if (focusedActionRemoved.current) {
      focusedActionRemoved.current = false;
      const cancel = confirmationCancel.current;
      if (!mutationsAllowed && document.activeElement === document.body &&
        cancel?.isConnected && !cancel.disabled && (cancel.checkVisibility?.() ?? true)) {
        cancel.focus();
      }
    }
    if (!focusNext.current) return;
    const target = section.current?.querySelector<HTMLElement>(focusNext.current);
    if (!target) return;
    focusNext.current = null;
    target.focus();
  });

  useEffect(() => {
    const allowDeparture = () => {
      if (active.current && (dirty || confirmation || pendingOperation.current || review.operation !== "load")) return false;
      if (pendingOperation.current) return window.confirm("Leave before checking the saved recommendation? The earlier action may still complete.");
      if (dirty) return window.confirm("Discard your unsaved recommendation edits and leave?");
      if (confirmation) return window.confirm("Leave this recommendation review without confirming?");
      return true;
    };
    const unload = (event: BeforeUnloadEvent) => {
      if (dirty || confirmation || pendingOperation.current || (active.current && review.operation !== "load")) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    const click = (event: MouseEvent) => {
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey ||
        !(event.target instanceof Element)) return;
      const link = event.target.closest<HTMLAnchorElement>("a[href]");
      if (!link || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
      const next = new URL(link.href, location.href);
      if (next.origin !== location.origin || (next.pathname === location.pathname && next.search === location.search)) return;
      if (!allowDeparture()) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    const navigation = (window as Window & { navigation?: EventTarget }).navigation;
    const traverse = (event: Event) => {
      if ((event as Event & { navigationType?: string }).navigationType === "traverse" &&
        event.cancelable && !allowDeparture()) event.preventDefault();
    };
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", click, true);
    navigation?.addEventListener("navigate", traverse);
    return () => {
      window.removeEventListener("beforeunload", unload);
      document.removeEventListener("click", click, true);
      navigation?.removeEventListener("navigate", traverse);
    };
  }, [active, pendingOperation, dirty, confirmation, review.operation]);

  function startEditing(saved: TeacherRecommendation) {
    const content = saved.generated_content;
    const items = (list: string[]) => list.map((text) => ({ id: ++nextItem.current, text }));
    focusNext.current = "#recommendation-summary";
    setDraft({
      summary: content.summary,
      lists: {
        strengths: items(content.strengths),
        focus_areas: items(content.focus_areas),
        recommended_actions: items(content.recommended_actions),
      },
      base: saved, replacementCount: review.replacementCount,
    });
  }

  function openConfirmation(value: Confirmation) {
    focusNext.current = "#recommendation-decision";
    setConfirmation(value);
  }

  function cancelConfirmation() {
    focusNext.current = canChange
      ? (draft ? "#recommendation-summary" : '[data-recommendation-action="' + confirmation?.kind + '"]')
      : "#recommendation-review";
    setConfirmation(null);
  }

  function confirmDecision() {
    if (!canChange || !confirmation || confirmation.reviewed !== recommendation) return;
    focusNext.current = "#recommendation-review";
    setConfirmation(null);
    void review.mutate(confirmation);
  }

  const status = recommendation?.status;
  return (
    <section ref={section} aria-labelledby="recommendation-review" className="@container mt-4 min-w-0 rounded-xl border border-border bg-card">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3 md:px-5">
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <h2 id="recommendation-review" tabIndex={-1} className="scroll-mt-4 rounded text-lg font-semibold focus-visible:outline-2 focus-visible:outline-ring">Recommendation review</h2>
          <p className="text-sm text-muted-foreground">{student} · Attempt {result.attempt_number} · {result.is_official ? "Official result" : "Historical attempt"}</p>
        </div>
        {status && <Badge variant="outline" className={pending ? "border-primary/30 bg-primary/5 text-primary" : undefined}>
          {pending ? "Needs teacher review" : status === "APPROVED" ? "Approved" : "Rejected"}
        </Badge>}
      </header>
      <div className="grid min-w-0 gap-4 p-4 @min-[47rem]:grid-cols-[minmax(0,3fr)_minmax(0,7fr)] md:p-5">
        <RecommendationEvidence result={result} />
        <div className="@container/review-content min-w-0 space-y-3">
          {review.operation && <p role="status" className="text-sm text-muted-foreground">{progressLabels[review.operation]}</p>}
          {review.notice && <p role="status" className="rounded-lg border border-border bg-muted/50 p-3 text-sm">{review.notice}</p>}
          {review.unresolved && <div className="space-y-2">
            <p className="text-sm text-muted-foreground">Review the authoritative saved state before any further changes.</p>
            <Button type="button" variant="outline" size="lg" disabled={!!review.operation} onClick={() => void review.checkSaved()}>Check saved recommendation</Button>
          </div>}
          {review.readState === "failed" && !review.unresolved && <div className="space-y-2">
            <p role="alert" className="text-sm">The saved recommendation is unavailable.</p>
            <Button type="button" variant="outline" size="lg" disabled={!!review.operation} onClick={review.retry}>Retry recommendation read</Button>
          </div>}
          {review.readState === "empty" && !review.unresolved && <div className="space-y-3">
            <h3 className="text-base font-semibold">No recommendation has been generated for this result.</h3>
            <p className="text-sm text-muted-foreground">Generation creates a draft for your review and approval.</p>
            {mutationsAllowed && <Button type="button" size="lg" disabled={!!review.operation} onClick={() => void review.mutate({ kind: "generate" })}>Generate recommendation</Button>}
          </div>}
          {review.readState === "ready" && recommendation && (
            <>
              <p className="text-xs text-muted-foreground">Source · {sourceLabels[recommendation.source]}</p>
              {status === "APPROVED" && recommendation.final_content && <>
                <p className="text-sm font-medium">{recommendation.is_teacher_revised ? "Teacher revised" : "Teacher reviewed"}</p>
                <ContentSummary content={recommendation.final_content} />
                <p className="text-sm text-muted-foreground">Recipient visibility follows official-result, release, and report eligibility.</p>
              </>}
              {status === "REJECTED" && <p className="text-sm">The recommendation was rejected. The decision is final and the recommendation remains unavailable to recipients.</p>}
              {pending && <>
                {confirmation && confirmation.reviewed === recommendation ? (
                  <section aria-labelledby="recommendation-decision" className="space-y-3 rounded-lg border border-primary/30 bg-muted/30 p-3">
                    <h3 id="recommendation-decision" tabIndex={-1} className="rounded font-semibold focus-visible:outline-2 focus-visible:outline-ring">
                      {confirmation.kind === "approve" ? "Confirm approval" : confirmation.kind === "reject" ? "Confirm rejection" : "Replace pending draft"}
                    </h3>
                    <p className="text-sm font-medium">{student} · Attempt {result.attempt_number}</p>
                    {confirmation.kind === "approve" && <>
                      <ContentSummary content={confirmation.content} />
                      <p className="text-sm text-muted-foreground">Approval is final. Recipient visibility follows official-result, release, and report eligibility.</p>
                    </>}
                    {confirmation.kind === "reject" && <p className="text-sm text-muted-foreground">Rejection is final. This recommendation will remain unavailable to recipients.</p>}
                    {confirmation.kind === "regenerate" && <p className="text-sm text-muted-foreground">A successful replacement will discard your unsaved edits and require fresh review.</p>}
                    <div className="flex flex-wrap gap-2">
                      {mutationsAllowed && <Button ref={rememberConfirmationAction} type="button" size="lg" variant={confirmation.kind === "reject" ? "destructive" : "default"} disabled={!canChange} onClick={confirmDecision}>
                        {confirmation.kind === "approve" ? "Confirm approve" : confirmation.kind === "reject" ? "Confirm reject" : "Regenerate and replace edits"}
                      </Button>}
                      <Button ref={confirmationCancel} type="button" size="lg" variant="outline" onClick={cancelConfirmation}>{draft ? "Keep editing" : "Cancel"}</Button>
                    </div>
                  </section>
                ) : (
                  <>
                    {!draft || changedDraft ? <div className="space-y-2">
                      <h3 className="text-base font-semibold">Saved generated draft</h3>
                      <ContentSummary content={recommendation.generated_content} />
                      <p className="text-sm text-muted-foreground">This draft awaits teacher review before it can be available to eligible recipients.</p>
                    </div> : null}
                    {changedDraft && <div className="space-y-2 rounded-lg border border-border p-3">
                      <p className="text-sm">Your edits were made against an earlier draft. Compare them with the saved revision before continuing.</p>
                      {mutationsAllowed && <div className="flex flex-wrap gap-2">
                        <Button type="button" size="lg" variant="outline" disabled={!canChange} onClick={() => setDraft({ ...draft, base: recommendation })}>Keep edits for this revision</Button>
                        <Button type="button" size="lg" variant="outline" disabled={!canChange} onClick={() => startEditing(recommendation)}>Edit saved revision instead</Button>
                      </div>}
                    </div>}
                    {draft && <Editor
                      draft={draft} setDraft={setDraft} disabled={!canChange || changedDraft}
                      addItem={() => ({ id: ++nextItem.current, text: "" })}
                      onReview={(content) => openConfirmation({ kind: "approve", reviewed: recommendation, content })}
                      onCancel={() => {
                        if (dirty && !window.confirm("Discard your unsaved recommendation edits?")) return;
                        focusNext.current = '[data-recommendation-action="edit"]';
                        setDraft(null);
                      }}
                    />}
                    {mutationsAllowed && !review.unresolved && <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                      {!draft && <>
                        <Button data-recommendation-action="approve" type="button" size="lg" disabled={!canChange} onClick={() => {
                          const content = normalizedRecommendation(recommendation.generated_content);
                          openConfirmation({ kind: "approve", reviewed: recommendation, content });
                        }}>Review &amp; approve</Button>
                        <Button data-recommendation-action="edit" type="button" size="lg" variant="outline"
                          disabled={!canChange} onClick={() => startEditing(recommendation)}>Edit before approving</Button>
                      </>}
                      <Button data-recommendation-action="regenerate" type="button" size="lg" variant="outline" disabled={!canChange}
                        onClick={() => {
                          const intent = { kind: "regenerate", reviewed: recommendation } as const;
                          if (dirty) openConfirmation(intent);
                          else void review.mutate(intent);
                        }}>Regenerate</Button>
                      {!draft && <Button data-recommendation-action="reject" type="button" size="lg" variant="ghost" disabled={!canChange}
                        onClick={() => openConfirmation({ kind: "reject", reviewed: recommendation })}>Review rejection</Button>}
                    </div>}
                  </>
                )}
              </>}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
