"use client";

import { BookPlus, Check, LoaderCircle, Search } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  addQuestionFromBank,
  getQuestionBankItem,
  listQuestionBankItems,
} from "@/lib/assessments/question-bank-client";
import type {
  QuestionBankDetail,
  QuestionBankDifficultyFilter,
  QuestionBankListItem,
  QuestionBankPage,
} from "@/lib/assessments/question-bank";
import type { QuestionRecord } from "@/lib/assessments/types";

type ListValue =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "loaded"; data: QuestionBankPage };

type ListRequest = {
  contextKey: string;
  open: boolean;
  search: string;
  difficulty: "" | QuestionBankDifficultyFilter;
};
type Selection = { contextKey: string; item: QuestionBankListItem };
type PreviewRequest = { list: ListRequest; item: QuestionBankListItem };
type DetailOutcome =
  | { kind: "loaded"; detail: QuestionBankDetail; newer: boolean }
  | { kind: "unavailable" | "error" };

function isCompatibleBankItem(item: QuestionBankListItem, curriculumSubjectId: number) {
  return item.question_type === "MCQ" && item.curriculum_subject.id === curriculumSubjectId && item.curriculum_subject.is_active;
}

function compareBankUpdates(incoming: string, saved: string) {
  const elapsed = Date.parse(incoming) - Date.parse(saved);
  // Django can serialize microseconds, beyond Date.parse's millisecond precision.
  const micros = (value: string) => Number((value.match(/\.(\d+)/)?.[1] ?? "").padEnd(6, "0"));
  return Number.isFinite(elapsed) ? elapsed || micros(incoming) - micros(saved) : NaN;
}

function compareBankObservations(incoming: QuestionBankListItem, verified: QuestionBankListItem) {
  const order = compareBankUpdates(incoming.updated_at, verified.updated_at);
  const conflicts = incoming.prompt !== verified.prompt || incoming.points !== verified.points;
  return order > 0 || (order === 0 && !conflicts) ? order : null;
}

async function readBankDetail(verified: QuestionBankListItem, curriculumSubjectId: number, signal: AbortSignal): Promise<DetailOutcome> {
  try {
    const result = await getQuestionBankItem(verified.id, signal);
    if (!result.ok) return { kind: [401, 403, 404].includes(result.status) ? "unavailable" : "error" };
    const detail = result.data;
    if (detail.id !== verified.id || !isCompatibleBankItem(detail, curriculumSubjectId)) return { kind: "unavailable" };
    const order = compareBankObservations(detail, verified);
    return order === null ? { kind: "error" } : { kind: "loaded", detail, newer: order > 0 };
  } catch {
    return { kind: "error" };
  }
}

function listError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "Question Bank management is available only to teachers.";
  if (status === 503) return "SkillTrack is temporarily unavailable. Please try again.";
  return "We could not load compatible Question Bank items. Please try again.";
}

function insertError(status: number, code?: string): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "Only the Teacher who owns this draft can add a bank question.";
  if (status === 404) return "This draft or Question Bank item is no longer available.";
  if (code === "question_bank.assessment_not_draft") {
    return "Questions can be added only to draft assessments.";
  }
  if (code === "question_bank.curriculum_mismatch") {
    return "This question no longer matches the assessment curriculum.";
  }
  if (code === "question_bank.invalid_source") {
    return "This Question Bank item can no longer be added.";
  }
  if (status === 409) return "The assessment changed. Reload the draft and try again.";
  if (status === 503) return "SkillTrack is temporarily unavailable. Please try again.";
  return "We could not add this question. Please try again.";
}

function difficultyLabel(value: string | null): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : "Unspecified";
}

export function QuestionBankSelectorDialog({
  open,
  visible = true,
  returnFocus,
  assessmentId,
  curriculumSubjectId,
  onOpenChange,
  onInserted,
  onInsertStart,
  onInsertFailure,
}: {
  open: boolean;
  visible?: boolean;
  returnFocus?: React.RefObject<HTMLButtonElement | null>;
  assessmentId: number;
  curriculumSubjectId: number;
  onOpenChange: (open: boolean) => void;
  onInserted: (question: QuestionRecord) => void;
  onInsertStart?: () => boolean;
  onInsertFailure?: (uncertain: boolean) => void;
}) {
  const [searchDraft, setSearchDraft] = useState("");
  const contextKey = `${assessmentId}:${curriculumSubjectId}`;
  // The request object identifies one fetch, even when its parameters repeat.
  const [request, setRequest] = useState<ListRequest>({ contextKey, open, search: "", difficulty: "" });
  if (request.contextKey !== contextKey || request.open !== open) {
    setRequest({ ...request, contextKey, open });
  }
  const requestRef = useRef(request);
  const [listState, setListState] = useState<{ request: ListRequest; value: ListValue } | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const selectionRef = useRef<Selection | null>(null);
  const [previewRequest, setPreviewRequest] = useState<PreviewRequest | null>(null);
  const previewRequestRef = useRef<PreviewRequest | null>(null);
  const [previewResult, setPreviewResult] = useState<{ request: PreviewRequest; outcome: DetailOutcome } | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<{ list: ListRequest; selection: Selection; outcome: DetailOutcome } | null>(null);
  const [failedPreviews, setFailedPreviews] = useState<{ list: ListRequest; ids: ReadonlySet<number> } | null>(null);
  const failedPreviewsRef = useRef<typeof failedPreviews>(null);
  const [insertState, setInsertState] = useState<{
    contextKey: string;
    generation: number;
    pending: boolean;
    message: string | null;
  }>({ contextKey, generation: 0, pending: false, message: null });
  const insertPendingRef = useRef(false);
  const insertControllerRef = useRef<AbortController | null>(null);
  const insertGenerationRef = useRef(0);
  const previewHeadingRef = useRef<HTMLHeadingElement>(null);
  const previewTriggerRef = useRef<HTMLButtonElement | null>(null);
  const selected = selection?.contextKey === contextKey ? selection : null;
  const insertPending =
    insertState.contextKey === contextKey && insertState.pending;
  const insertMessage =
    insertState.contextKey === contextKey ? insertState.message : null;
  const visibleListState = open && listState?.request === request ? listState.value : ({ kind: "loading" } as const);
  const list = visibleListState.kind === "loaded" ? visibleListState.data : null;
  const listedSelection = list?.items.find((item) => item.id === selected?.item.id);
  // A fresh request can still return an older observation of the retained item.
  const rejectedRow = listedSelection && selected && compareBankObservations(listedSelection, selected.item) === null
    ? listedSelection : null;
  const data = list && rejectedRow ? { ...list, items: list.items.filter((item) => item !== rejectedRow) } : list;
  const selectedInResults = rejectedRow ? null : listedSelection;
  const outsideSelection = data && !selectedInResults ? selected : null;
  const outsideOutcome = selectedDetail?.list === request && selectedDetail.selection === selected ? selectedDetail.outcome : null;
  const previewItem = previewRequest?.list === request
    ? data?.items.find((item) => item.id === previewRequest.item.id)
    : undefined;
  const preview = previewItem && previewResult?.request === previewRequest ? previewResult.outcome : null;
  const failedSelectedPreview = selected && failedPreviews?.list === request && failedPreviews.ids.has(selected.item.id);
  const checkingSelection = (outsideSelection && !outsideOutcome) || (previewItem?.id === selected?.item.id && !!previewItem && !preview);
  const eligibleItem = selectedInResults ?? (outsideOutcome?.kind === "loaded" ? outsideOutcome.detail : null);
  const canInsert = Boolean(open && visible && eligibleItem && isCompatibleBankItem(eligibleItem, curriculumSubjectId) &&
    !failedSelectedPreview && !checkingSelection && !insertPending);

  function requestList(changes: Partial<Pick<ListRequest, "search" | "difficulty">> = {}) {
    const next = { ...requestRef.current, ...changes };
    if (requestRef.current === request && selected && selectionRef.current === selected &&
        eligibleItem && selected.item !== eligibleItem && isCompatibleBankItem(eligibleItem, curriculumSubjectId)) {
      chooseSelection({ contextKey, item: eligibleItem });
    }
    requestRef.current = next;
    setRequest(next);
  }

  function chooseSelection(next: Selection | null) {
    selectionRef.current = next;
    setSelection(next);
  }

  function openPreview(next: PreviewRequest | null) {
    previewRequestRef.current = next;
    setPreviewRequest(next);
  }

  useLayoutEffect(() => { requestRef.current = request; }, [request]);

  useLayoutEffect(() => {
    insertGenerationRef.current += 1;
    insertControllerRef.current?.abort();
    insertControllerRef.current = null;
    insertPendingRef.current = false;
  }, [assessmentId, curriculumSubjectId]);

  useLayoutEffect(() => {
    if (open) return;
    insertGenerationRef.current += 1;
    insertControllerRef.current?.abort();
    insertControllerRef.current = null;
    insertPendingRef.current = false;
  }, [open]);

  useLayoutEffect(() => () => {
    insertGenerationRef.current += 1;
    insertControllerRef.current?.abort();
  }, []);

  useEffect(() => {
    if (!request.open) return;
    const controller = new AbortController();
    listQuestionBankItems(
      {
        curriculum_subject_id: curriculumSubjectId,
        ...(request.search ? { q: request.search } : {}),
        ...(request.difficulty ? { difficulty: request.difficulty } : {}),
        page: 1,
        page_size: 50,
      },
      controller.signal,
    ).then((result) => {
      if (controller.signal.aborted || requestRef.current !== request) return;
      setListState(
        {
          request,
          value: result.ok
            ? { kind: "loaded", data: result.data }
            : { kind: "error", message: listError(result.status) },
        },
      );
    }).catch(() => {
      if (!controller.signal.aborted && requestRef.current === request) {
        setListState({
          request,
          value: { kind: "error", message: listError(0) },
        });
      }
    });
    return () => controller.abort();
  }, [curriculumSubjectId, request]);

  useEffect(() => {
    if (!request.open || !previewRequest || previewRequest.list !== request) return;
    const controller = new AbortController();
    const previousItem = previewRequest.item;
    void readBankDetail(previousItem, curriculumSubjectId, controller.signal).then((outcome) => {
      if (controller.signal.aborted || requestRef.current !== request || previewRequestRef.current !== previewRequest) return;
      if (outcome.kind === "loaded" && outcome.newer) {
        const detail = outcome.detail;
        // Keep the confirmed row after the Teacher closes or moves the preview.
        const item = { ...previousItem, prompt: detail.prompt, points: detail.points,
          difficulty: detail.difficulty, skills: detail.skills, curriculum_subject: detail.curriculum_subject,
          updated_at: detail.updated_at };
        setListState((state) => {
          if (state?.request !== request || state.value.kind !== "loaded") return state;
          const data = state.value.data;
          return { request, value: { kind: "loaded", data: {
            ...data, items: data.items.map((current) => current === previousItem ? item : current),
          } } };
        });
      }
      const previous = failedPreviewsRef.current;
      const ids = new Set(previous?.list === request ? previous.ids : []);
      if (outcome.kind === "loaded") ids.delete(previousItem.id);
      else ids.add(previousItem.id);
      const failures = { list: request, ids };
      failedPreviewsRef.current = failures;
      setFailedPreviews(failures);
      setPreviewResult({ request: previewRequest, outcome });
    });
    return () => controller.abort();
  }, [curriculumSubjectId, previewRequest, request]);

  useEffect(() => {
    if (!request.open || !outsideSelection) return;
    const controller = new AbortController();
    void readBankDetail(outsideSelection.item, curriculumSubjectId, controller.signal).then((outcome) => {
      if (controller.signal.aborted || requestRef.current !== request || selectionRef.current !== outsideSelection) return;
      setSelectedDetail({ list: request, selection: outsideSelection, outcome });
    });
    return () => controller.abort();
  }, [curriculumSubjectId, outsideSelection, request]);

  useLayoutEffect(() => {
    if (visible && previewItem) previewHeadingRef.current?.focus();
  }, [previewItem, visible]);

  function resetSelectorState() {
    insertGenerationRef.current += 1;
    insertControllerRef.current?.abort();
    insertControllerRef.current = null;
    insertPendingRef.current = false;
    chooseSelection(null);
    openPreview(null);
    setInsertState({
      contextKey,
      generation: insertGenerationRef.current,
      pending: false,
      message: null,
    });
    requestList();
  }

  function close({ force = false }: { force?: boolean } = {}) {
    if (insertPendingRef.current && !force) return;
    resetSelectorState();
    onOpenChange(false);
  }

  async function insertSelected() {
    if (!canInsert || !selected || insertPendingRef.current || requestRef.current !== request ||
        selectionRef.current !== selected) return;
    const inspecting = previewRequestRef.current;
    const failures = failedPreviewsRef.current;
    if ((inspecting?.list === request && inspecting.item.id === selected.item.id && previewResult?.request !== inspecting) ||
        (failures?.list === request && failures.ids.has(selected.item.id))) return;
    if (onInsertStart && !onInsertStart()) return;
    insertPendingRef.current = true;
    const generation = insertGenerationRef.current + 1;
    insertGenerationRef.current = generation;
    setInsertState({ contextKey, generation, pending: true, message: null });
    const controller = new AbortController();
    insertControllerRef.current = controller;
    try {
      const result = await addQuestionFromBank(
        assessmentId,
        selected.item.id,
        controller.signal,
      );
      if (controller.signal.aborted || generation !== insertGenerationRef.current) {
        return;
      }
      if (!result.ok) {
        const uncertain = result.status === 0 || result.status === 408 || result.status >= 500;
        onInsertFailure?.(uncertain);
        if (uncertain && onInsertFailure) {
          close({ force: true });
          return;
        }
        setInsertState({
          contextKey,
          generation,
          pending: false,
          message: insertError(result.status, result.error?.code),
        });
        return;
      }
      onInserted(result.data);
      close({ force: true });
    } catch {
      if (!controller.signal.aborted && generation === insertGenerationRef.current) {
        if (onInsertFailure) {
          onInsertFailure(true);
          close({ force: true });
          return;
        }
        setInsertState({
          contextKey,
          generation,
          pending: false,
          message: insertError(0),
        });
      }
    } finally {
      if (generation === insertGenerationRef.current) {
        insertControllerRef.current = null;
        insertPendingRef.current = false;
        setInsertState((current) =>
          current.contextKey === contextKey && current.generation === generation
            ? { ...current, pending: false }
            : current,
        );
      }
    }
  }

  const filtered = Boolean(request.search || request.difficulty);
  const selectedItem = eligibleItem ?? selected?.item;
  const selectionUnavailable = failedSelectedPreview || outsideOutcome?.kind === "unavailable" ||
    (eligibleItem && !isCompatibleBankItem(eligibleItem, curriculumSubjectId));

  return (
    <Dialog open={open && visible} onOpenChange={(nextOpen) => visible && !nextOpen && close()}>
      <DialogContent className="max-w-5xl [@container_dialog-viewport_(height_>=_15rem)]:overflow-hidden!" closeDisabled={insertPending}
        finalFocus={returnFocus ? (visible ? returnFocus : false) : undefined}>
        <DialogHeader>
          <DialogTitle>Add from Question Bank</DialogTitle>
          <DialogDescription>
            Choose one compatible multiple-choice question to copy into this draft.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <form
            className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(9rem,13rem)] sm:items-end"
            onSubmit={(event) => {
              event.preventDefault();
              requestList({ search: searchDraft.trim() });
            }}
          >
            <div className="min-w-0 flex-1">
              <Label htmlFor="bank-selector-search">Search questions</Label>
              <div className="relative mt-2">
                <Search aria-hidden="true" className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input id="bank-selector-search" type="search" value={searchDraft} onChange={(event) => setSearchDraft(event.target.value)} className="h-11 pl-9" />
              </div>
            </div>
            <Button type="submit" variant="outline" className="h-11">Search</Button>
            <div className="min-w-0">
              <Label htmlFor="bank-selector-difficulty">Difficulty</Label>
              <Select id="bank-selector-difficulty" value={request.difficulty} onChange={(event) => requestList({ difficulty: event.target.value as ListRequest["difficulty"] })} className="mt-2 h-11">
                <option value="">All difficulties</option>
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
                <option value="unspecified">Unspecified</option>
              </Select>
            </div>
          </form>

          {visibleListState.kind === "loading" ? <p role="status" className="mt-5 flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle aria-hidden="true" className="size-4 animate-spin" />Loading compatible questions…</p> : null}
          {visibleListState.kind === "error" ? <div role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200"><p>{visibleListState.message}</p><Button type="button" variant="outline" className="mt-3 h-11" onClick={() => requestList()}>Try again</Button></div> : null}
          {data?.items.length === 0 ? <p className="mt-5 rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{filtered ? "No Question Bank items match this search or filter." : "No compatible Question Bank items yet."}</p> : null}
          {data && data.items.length > 0 ? (
            <div className="mt-4 grid min-w-0 gap-4 min-[900px]:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
            <fieldset className="min-w-0">
              <legend className="sr-only">Compatible Question Bank items</legend>
              <p className="mb-2 text-sm font-medium text-muted-foreground">
                {data.items.length} {data.items.length === 1 ? "question" : "questions"} shown
                {data.total > data.items.length ? " · Refine the search to find more" : ""}
              </p>
              <ul className="space-y-2">
                {data.items.map((item) => (
                  <li key={item.id} className="min-w-0 rounded-lg border border-border bg-card has-checked:border-primary has-checked:bg-selection">
                    <label className="flex min-h-touch min-w-0 cursor-pointer items-start gap-3 rounded-lg px-3 pt-3 pb-2 has-disabled:cursor-not-allowed">
                      <input type="radio" name="bank-question" value={item.id} checked={selected?.item.id === item.id}
                        disabled={insertPending} aria-label={item.prompt}
                        onChange={() => chooseSelection({ contextKey, item })} className="peer sr-only" />
                      <span aria-hidden="true" className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border border-input bg-control text-transparent peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-card peer-disabled:opacity-60">
                        <Check className="size-3.5" strokeWidth={3} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block [overflow-wrap:anywhere] font-semibold leading-6">{item.prompt}</span>
                        <span className="mt-1.5 flex flex-wrap gap-1.5">
                          <Badge variant="outline">{difficultyLabel(item.difficulty)}</Badge>
                          <Badge variant="outline">{item.points} {item.points === 1 ? "point" : "points"}</Badge>
                          {item.skills.map((skill) => <Badge key={skill.id} variant="secondary" className="h-auto max-w-full whitespace-normal [overflow-wrap:anywhere]">{skill.name}</Badge>)}
                        </span>
                      </span>
                    </label>
                    <div className="flex justify-end px-2 pb-2">
                      <Button type="button" variant="ghost" size="sm" className="min-h-touch text-primary"
                        aria-label={`Preview ${item.prompt}`} aria-expanded={previewItem?.id === item.id}
                        onClick={(event) => {
                          previewTriggerRef.current = event.currentTarget;
                          if (previewItem?.id === item.id) previewHeadingRef.current?.focus();
                          else openPreview({ list: request, item });
                        }}>Preview</Button>
                    </div>
                  </li>
                ))}
              </ul>
            </fieldset>
            <section aria-labelledby="bank-question-preview" className={`${previewItem ? "" : "hidden min-[900px]:block"} -order-1 min-w-0 self-start rounded-lg border border-border bg-muted/30 p-3 min-[900px]:order-none min-[900px]:sticky min-[900px]:top-0 min-[900px]:max-h-[min(42dvh,32rem)] min-[900px]:overflow-auto sm:p-4`}>
              <div className="flex items-center justify-between gap-2">
                <h3 id="bank-question-preview" ref={previewHeadingRef} tabIndex={-1} className="font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">Question preview</h3>
                {previewItem ? <Button type="button" variant="ghost" size="sm" className="min-h-touch"
                  onClick={() => { openPreview(null); previewTriggerRef.current?.focus(); }}>Close preview</Button> : null}
              </div>
              {previewItem ? (
                <div className="mt-3 space-y-3 [overflow-wrap:anywhere]">
                  <p className="text-xs text-muted-foreground">Multiple Choice · {previewItem.curriculum_subject.subject.name} · {previewItem.curriculum_subject.grade_level.name}</p>
                  <p className="whitespace-pre-wrap font-medium">{preview?.kind === "loaded" ? preview.detail.prompt : previewItem.prompt}</p>
                  {!preview ? <p role="status" className="text-muted-foreground">Loading saved answer choices…</p> : preview.kind === "loaded" ? (
                    <>
                      <ol aria-label="Saved answer choices" className="list-decimal space-y-2 pl-6">
                        {[...preview.detail.choices].sort((left, right) => left.position - right.position).map((choice) => (
                          <li key={choice.position} className="whitespace-pre-wrap">
                            {choice.text}
                            {choice.is_correct ? <span className="ml-2 text-xs font-semibold text-primary"><Check aria-hidden="true" className="mr-1 inline size-3.5" />Correct answer</span> : null}
                          </li>
                        ))}
                      </ol>
                      {preview.detail.explanation ? <div className="border-t border-border pt-3">
                        <h4 className="mb-1 font-semibold">Explanation</h4>
                        <p className="whitespace-pre-wrap text-muted-foreground">{preview.detail.explanation}</p>
                      </div> : null}
                    </>
                  ) : <div role="alert">
                    <p>{preview.kind === "unavailable" ? "This question is no longer available for preview." : "We could not load the saved choices and explanation."}</p>
                    {preview.kind === "error" ? <Button type="button" variant="outline" size="sm" className="mt-2"
                      onClick={() => openPreview({ list: request, item: previewItem })}>Retry preview</Button> : null}
                  </div>}
                </div>
              ) : <p className="mt-2 text-muted-foreground">Open a preview to inspect its saved choices and explanation.</p>}
            </section>
            </div>
          ) : null}
          {insertMessage ? <p role="alert" className="mt-4 text-sm text-red-700 dark:text-red-300">{insertMessage}</p> : null}
        </DialogBody>
        <DialogFooter className="gap-2 max-sm:[&_button]:min-h-touch">
          <div className="min-w-0 basis-full text-sm sm:mr-auto sm:basis-0 sm:flex-1">
            <p aria-live="polite" className="text-muted-foreground">
              {selectedItem ? `1 selected · ${selectedItem.points} ${selectedItem.points === 1 ? "point" : "points"}` : "No question selected"}
              {selectionUnavailable ? " · Selection unavailable"
                : selected && (checkingSelection || visibleListState.kind === "loading") ? " · Checking selection…"
                : outsideOutcome?.kind === "error" ? " · Could not verify selection"
                : outsideSelection ? " · Outside current results" : ""}
            </p>
            {selectedItem ? <div className="flex min-w-0 items-center gap-2">
              <p className="min-w-0 truncate font-medium" title={selectedItem.prompt}>{selectedItem.prompt}</p>
              {outsideOutcome?.kind === "error" && !selectionUnavailable ? <Button type="button" variant="ghost" size="sm"
                disabled={insertPending} onClick={() => requestList()}>Retry selection check</Button> : null}
              <Button type="button" variant="ghost" size="sm" disabled={insertPending} onClick={() => chooseSelection(null)}>Clear selection</Button>
            </div> : null}
          </div>
          <Button type="button" variant="outline" className="h-11" disabled={insertPending} onClick={() => close()}>Cancel</Button>
          <Button type="button" className="h-11" disabled={!canInsert} onClick={() => void insertSelected()}>
            {insertPending ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : <BookPlus aria-hidden="true" className="size-4" />}
            {insertPending ? "Adding…" : "Add selected question"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
