"use client";

import { BookPlus, LoaderCircle, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";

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
  listQuestionBankItems,
} from "@/lib/assessments/question-bank-client";
import type {
  QuestionBankDifficultyFilter,
  QuestionBankPage,
} from "@/lib/assessments/question-bank";
import type { QuestionRecord } from "@/lib/assessments/types";

type ListValue =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "loaded"; data: QuestionBankPage };

type ListState = {
  requestKey: string;
  value: ListValue;
};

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
  const [search, setSearch] = useState("");
  const [difficulty, setDifficulty] = useState<"" | QuestionBankDifficultyFilter>("");
  const [reloadKey, setReloadKey] = useState(0);
  const contextKey = `${assessmentId}:${curriculumSubjectId}`;
  const requestKey = `${contextKey}:${search}:${difficulty}:${reloadKey}`;
  const [listState, setListState] = useState<ListState>({
    requestKey,
    value: { kind: "loading" },
  });
  const [selection, setSelection] = useState<{
    contextKey: string;
    id: number | null;
  }>({ contextKey, id: null });
  const [insertState, setInsertState] = useState<{
    contextKey: string;
    generation: number;
    pending: boolean;
    message: string | null;
  }>({ contextKey, generation: 0, pending: false, message: null });
  const insertPendingRef = useRef(false);
  const insertControllerRef = useRef<AbortController | null>(null);
  const insertGenerationRef = useRef(0);
  const listGenerationRef = useRef(0);
  const selectedId = selection.contextKey === contextKey ? selection.id : null;
  const insertPending =
    insertState.contextKey === contextKey && insertState.pending;
  const insertMessage =
    insertState.contextKey === contextKey ? insertState.message : null;
  const visibleListState =
    listState.requestKey === requestKey
      ? listState.value
      : ({ kind: "loading" } as const);

  useEffect(() => {
    insertGenerationRef.current += 1;
    insertControllerRef.current?.abort();
    insertControllerRef.current = null;
    insertPendingRef.current = false;
  }, [assessmentId, curriculumSubjectId]);

  useEffect(() => {
    if (open) return;
    insertGenerationRef.current += 1;
    insertControllerRef.current?.abort();
    insertControllerRef.current = null;
    insertPendingRef.current = false;
  }, [open]);

  useEffect(() => () => {
    insertGenerationRef.current += 1;
    insertControllerRef.current?.abort();
  }, []);

  useEffect(() => {
    if (!open) return;
    const generation = listGenerationRef.current + 1;
    listGenerationRef.current = generation;
    const controller = new AbortController();
    listQuestionBankItems(
      {
        curriculum_subject_id: curriculumSubjectId,
        ...(search ? { q: search } : {}),
        ...(difficulty ? { difficulty } : {}),
        page: 1,
        page_size: 50,
      },
      controller.signal,
    ).then((result) => {
      if (controller.signal.aborted || generation !== listGenerationRef.current) return;
      setListState(
        {
          requestKey,
          value: result.ok
            ? { kind: "loaded", data: result.data }
            : { kind: "error", message: listError(result.status) },
        },
      );
    }).catch(() => {
      if (!controller.signal.aborted && generation === listGenerationRef.current) {
        setListState({
          requestKey,
          value: { kind: "error", message: listError(0) },
        });
      }
    });
    return () => {
      listGenerationRef.current += 1;
      controller.abort();
    };
  }, [curriculumSubjectId, difficulty, open, reloadKey, requestKey, search]);

  function resetSelectorState() {
    listGenerationRef.current += 1;
    insertGenerationRef.current += 1;
    insertControllerRef.current?.abort();
    insertControllerRef.current = null;
    insertPendingRef.current = false;
    setSelection({ contextKey, id: null });
    setInsertState({
      contextKey,
      generation: insertGenerationRef.current,
      pending: false,
      message: null,
    });
    setReloadKey((value) => value + 1);
  }

  function close({ force = false }: { force?: boolean } = {}) {
    if (insertPendingRef.current && !force) return;
    resetSelectorState();
    onOpenChange(false);
  }

  async function insertSelected() {
    if (selectedId === null || insertPendingRef.current) return;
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
        selectedId,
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

  const data =
    visibleListState.kind === "loaded" ? visibleListState.data : null;
  const filtered = Boolean(search || difficulty);

  return (
    <Dialog open={open && visible} onOpenChange={(nextOpen) => visible && !nextOpen && close()}>
      <DialogContent className="max-w-3xl" closeDisabled={insertPending}
        finalFocus={returnFocus ? (visible ? returnFocus : false) : undefined}>
        <DialogHeader>
          <DialogTitle>Add from Question Bank</DialogTitle>
          <DialogDescription>
            Choose one compatible question. SkillTrack will add an independent copy to this assessment.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <form
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
            onSubmit={(event) => {
              event.preventDefault();
              const nextSearch = searchDraft.trim();
              if (nextSearch === search) setReloadKey((value) => value + 1);
              else setSearch(nextSearch);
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
            <div className="sm:w-44">
              <Label htmlFor="bank-selector-difficulty">Difficulty</Label>
              <Select id="bank-selector-difficulty" value={difficulty} onChange={(event) => setDifficulty(event.target.value as "" | QuestionBankDifficultyFilter)} className="mt-2 h-11">
                <option value="">All difficulties</option>
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
                <option value="unspecified">Unspecified</option>
              </Select>
            </div>
          </form>

          {visibleListState.kind === "loading" ? <p role="status" className="mt-5 flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle aria-hidden="true" className="size-4 animate-spin" />Loading compatible questions…</p> : null}
          {visibleListState.kind === "error" ? <div role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200"><p>{visibleListState.message}</p><Button type="button" variant="outline" className="mt-3 h-11" onClick={() => setReloadKey((value) => value + 1)}>Try again</Button></div> : null}
          {data?.items.length === 0 ? <p className="mt-5 rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{filtered ? "No Question Bank items match this search or filter." : "No compatible Question Bank items yet."}</p> : null}
          {data && data.items.length > 0 ? (
            <fieldset className="mt-5">
              <legend className="sr-only">Compatible Question Bank items</legend>
              <ul className="max-h-[48vh] divide-y divide-border overflow-y-auto rounded-xl border border-border">
                {data.items.map((item) => (
                  <li key={item.id}>
                    <label className="flex min-h-14 cursor-pointer items-start gap-3 p-4 outline-none focus-within:ring-3 focus-within:ring-sky-500/30">
                        <input type="radio" name="bank-question" value={item.id} checked={selectedId === item.id} disabled={insertPending} onChange={() => setSelection({ contextKey, id: item.id })} className="mt-1 size-4 accent-sky-800" />
                      <span className="min-w-0 flex-1">
                        <span className="block break-words font-semibold leading-6">{item.prompt}</span>
                        <span className="mt-2 flex flex-wrap gap-2">
                          <Badge variant="outline">{difficultyLabel(item.difficulty)}</Badge>
                          <Badge variant="outline">{item.points} {item.points === 1 ? "point" : "points"}</Badge>
                          {item.skills.map((skill) => <Badge key={skill.id} variant="secondary">{skill.name}</Badge>)}
                        </span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          ) : null}
          {insertMessage ? <p role="alert" className="mt-4 text-sm text-red-700 dark:text-red-300">{insertMessage}</p> : null}
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="outline" className="h-11" disabled={insertPending} onClick={() => close()}>Cancel</Button>
          <Button type="button" className="h-11 bg-sky-900 text-white dark:bg-sky-500 dark:text-sky-950" disabled={selectedId === null || insertPending} onClick={() => void insertSelected()}>
            {insertPending ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : <BookPlus aria-hidden="true" className="size-4" />}
            {insertPending ? "Adding…" : "Add selected question"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
