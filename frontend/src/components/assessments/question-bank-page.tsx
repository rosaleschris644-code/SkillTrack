"use client";

import { LoaderCircle, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { QuestionBankFormDialog } from "@/components/assessments/question-bank-form-dialog";
import { AssessmentPageShell } from "@/components/assessments/assessment-page-shell";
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
  loadCurriculumSubjectOfferingList,
  loadSkillList,
} from "@/lib/academics/client";
import type { CurriculumSubjectRecord, SkillRecord } from "@/lib/academics/types";
import {
  deleteQuestionBankItem,
  getQuestionBankItem,
  listQuestionBankItems,
} from "@/lib/assessments/question-bank-client";
import type {
  QuestionBankDetail,
  QuestionBankDifficultyFilter,
  QuestionBankListFilters,
  QuestionBankListItem,
  QuestionBankPage as QuestionBankPageData,
} from "@/lib/assessments/question-bank";

const PAGE_SIZE = 10;

interface Filters {
  grade: string;
  subject: string;
  skill: string;
  type: "" | "MCQ";
  difficulty: "" | QuestionBankDifficultyFilter;
}

const EMPTY_FILTERS: Filters = { grade: "", subject: "", skill: "", type: "", difficulty: "" };

function listError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "Question Bank management is available only to teachers.";
  if (status === 503) return "SkillTrack is temporarily unavailable. Please try again.";
  return "We could not load your Question Bank. Please try again.";
}

function detailError(status: number): string {
  if (status === 404) return "This question is no longer available.";
  return listError(status);
}

function displayDifficulty(value: QuestionBankListItem["difficulty"]): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : "Unspecified";
}

function uniqueById<T extends { id: number }>(items: T[]): T[] {
  return [...new Map(items.map((item) => [item.id, item])).values()];
}

export function QuestionBankPage() {
  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [listState, setListState] = useState<
    | { kind: "loading" }
    | { kind: "error"; message: string }
    | { kind: "loaded"; data: QuestionBankPageData }
  >({ kind: "loading" });
  const [offerings, setOfferings] = useState<CurriculumSubjectRecord[]>([]);
  const [skills, setSkills] = useState<SkillRecord[]>([]);
  const [filterDataError, setFilterDataError] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorMode, setEditorMode] = useState<"create" | "edit">("create");
  const [editId, setEditId] = useState<number | null>(null);
  const [editItem, setEditItem] = useState<QuestionBankDetail | null>(null);
  const [detailState, setDetailState] = useState<"idle" | "loading" | "error">("idle");
  const [detailMessage, setDetailMessage] = useState<string | null>(null);
  const detailControllerRef = useRef<AbortController | null>(null);
  const detailRequestGenerationRef = useRef(0);
  const [deleteItem, setDeleteItem] = useState<QuestionBankListItem | null>(null);
  const [deletePending, setDeletePending] = useState(false);
  const deletePendingRef = useRef(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      loadCurriculumSubjectOfferingList(controller.signal),
      loadSkillList(controller.signal),
    ]).then(([offeringResult, skillResult]) => {
      if (controller.signal.aborted) return;
      if (offeringResult.ok) setOfferings(offeringResult.data);
      if (skillResult.ok) setSkills(skillResult.data);
      setFilterDataError(!offeringResult.ok || !skillResult.ok);
    }).catch(() => {
      if (!controller.signal.aborted) setFilterDataError(true);
    });
    return () => controller.abort();
  }, []);

  const query = useMemo<QuestionBankListFilters>(() => ({
    ...(search ? { q: search } : {}),
    ...(filters.grade ? { grade_level_id: Number(filters.grade) } : {}),
    ...(filters.subject ? { subject_id: Number(filters.subject) } : {}),
    ...(filters.skill ? { skill_id: Number(filters.skill) } : {}),
    ...(filters.type ? { question_type: filters.type } : {}),
    ...(filters.difficulty ? { difficulty: filters.difficulty } : {}),
    page,
    page_size: PAGE_SIZE,
  }), [filters, page, search]);

  useEffect(() => {
    const controller = new AbortController();
    listQuestionBankItems(query, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setListState(result.ok ? { kind: "loaded", data: result.data } : { kind: "error", message: listError(result.status) });
      })
      .catch(() => {
        if (!controller.signal.aborted) setListState({ kind: "error", message: listError(0) });
      });
    return () => controller.abort();
  }, [query, reloadKey]);

  useEffect(() => () => {
    detailRequestGenerationRef.current += 1;
    detailControllerRef.current?.abort();
  }, []);

  const gradeOptions = useMemo(() => uniqueById(offerings.map((offering) => offering.grade_level)).sort((a, b) => a.position - b.position), [offerings]);
  const subjectOptions = useMemo(() => uniqueById(offerings.filter((offering) => !filters.grade || String(offering.grade_level.id) === filters.grade).map((offering) => offering.subject)).sort((a, b) => a.name.localeCompare(b.name)), [filters.grade, offerings]);
  const hasActiveFilters = Boolean(search || Object.values(filters).some(Boolean));
  const data = listState.kind === "loaded" ? listState.data : null;
  const maxPage = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;

  function changeFilter<K extends keyof Filters>(key: K, value: Filters[K]) {
    setListState({ kind: "loading" });
    setFilters((current) => {
      const next = { ...current, [key]: value };
      if (key === "grade" && current.subject) {
        const subjectsForNextGrade = uniqueById(
          offerings
            .filter((offering) => !value || String(offering.grade_level.id) === value)
            .map((offering) => offering.subject),
        );
        if (!subjectsForNextGrade.some((subject) => String(subject.id) === current.subject)) {
          next.subject = "";
        }
      }
      return next;
    });
    setPage(1);
    setNotice(null);
  }

  function openCreate() {
    invalidateDetailRequest();
    setEditorMode("create"); setEditId(null); setEditItem(null); setDetailState("idle"); setDetailMessage(null); setEditorOpen(true); setNotice(null);
  }

  function invalidateDetailRequest() {
    detailRequestGenerationRef.current += 1;
    detailControllerRef.current?.abort();
    detailControllerRef.current = null;
  }

  function loadDetail(itemId: number) {
    invalidateDetailRequest();
    const generation = detailRequestGenerationRef.current;
    setDetailState("loading"); setDetailMessage(null); setEditItem(null);
    const controller = new AbortController();
    detailControllerRef.current = controller;
    getQuestionBankItem(itemId, controller.signal).then((result) => {
      if (controller.signal.aborted || generation !== detailRequestGenerationRef.current) return;
      if (result.ok) { setEditItem(result.data); setDetailState("idle"); }
      else { setDetailMessage(detailError(result.status)); setDetailState("error"); }
    }).catch(() => {
      if (controller.signal.aborted || generation !== detailRequestGenerationRef.current) return;
      setDetailMessage(detailError(0)); setDetailState("error");
    });
  }

  function openEdit(itemId: number) {
    setEditorMode("edit"); setEditId(itemId); setEditorOpen(true); setNotice(null); loadDetail(itemId);
  }

  function handleEditorOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      setEditorOpen(true);
      return;
    }
    invalidateDetailRequest();
    setEditorOpen(false);
    setEditId(null);
    setEditItem(null);
    setDetailState("idle");
    setDetailMessage(null);
  }

  function submitSearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextSearch = searchDraft.trim();
    const queryWillChange = nextSearch !== search || page !== 1;
    setListState({ kind: "loading" });
    setSearch(nextSearch);
    setPage(1);
    setNotice(null);
    if (!queryWillChange) setReloadKey((current) => current + 1);
  }

  async function confirmDelete() {
    if (!deleteItem || deletePendingRef.current) return;
    deletePendingRef.current = true; setDeletePending(true); setDeleteError(null);
    try {
      const result = await deleteQuestionBankItem(deleteItem.id, new AbortController().signal);
      if (!result.ok) { setDeleteError(result.status === 404 ? "This question is no longer available." : "We could not delete this question. Please try again."); return; }
      setDeleteItem(null); setNotice("Question deleted.");
      if (data?.items.length === 1 && page > 1) {
        setListState({ kind: "loading" });
        setPage((current) => current - 1);
      }
      else setReloadKey((current) => current + 1);
    } catch { setDeleteError("We could not delete this question. Please try again."); }
    finally { deletePendingRef.current = false; setDeletePending(false); }
  }

  return (
    <AssessmentPageShell eyebrow="Assessment authoring" title="Question Bank" description="Create and manage reusable multiple-choice questions." backHref="/workspace" backLabel="Back to dashboard" compactHeader action={<Button type="button" className="h-11 bg-sky-900 px-5 text-white dark:bg-sky-500 dark:text-sky-950" onClick={openCreate}><Plus aria-hidden="true" />New question</Button>}>
      {notice ? <p role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">{notice}</p> : null}
      <section aria-label="Question Bank filters" className="rounded-2xl border border-sky-100 bg-card p-4 dark:border-sky-900/40">
        <form className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={submitSearch}>
          <div className="min-w-0 flex-1"><Label htmlFor="question-bank-search">Search questions</Label><div className="relative mt-2"><Search aria-hidden="true" className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" /><Input id="question-bank-search" type="search" value={searchDraft} placeholder="Search question prompts" onChange={(event) => setSearchDraft(event.target.value)} className="h-11 pl-9" /></div></div>
          <Button type="submit" variant="outline" className="h-11">Search</Button>
        </form>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div><Label htmlFor="question-bank-grade">Grade</Label><Select id="question-bank-grade" value={filters.grade} onChange={(event) => changeFilter("grade", event.target.value)} className="mt-2 h-11"><option value="">All grades</option>{gradeOptions.map((grade) => <option key={grade.id} value={grade.id}>{grade.name}</option>)}</Select></div>
          <div><Label htmlFor="question-bank-subject">Subject</Label><Select id="question-bank-subject" value={filters.subject} onChange={(event) => changeFilter("subject", event.target.value)} className="mt-2 h-11"><option value="">All subjects</option>{subjectOptions.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</Select></div>
          <div><Label htmlFor="question-bank-skill">Skill</Label><Select id="question-bank-skill" value={filters.skill} onChange={(event) => changeFilter("skill", event.target.value)} className="mt-2 h-11"><option value="">All skills</option>{skills.map((skill) => <option key={skill.id} value={skill.id}>{skill.name}</option>)}</Select></div>
          <div><Label htmlFor="question-bank-type-filter">Type</Label><Select id="question-bank-type-filter" value={filters.type} onChange={(event) => changeFilter("type", event.target.value as Filters["type"])} className="mt-2 h-11"><option value="">All types</option><option value="MCQ">Multiple choice</option></Select></div>
          <div><Label htmlFor="question-bank-difficulty-filter">Difficulty</Label><Select id="question-bank-difficulty-filter" value={filters.difficulty} onChange={(event) => changeFilter("difficulty", event.target.value as Filters["difficulty"])} className="mt-2 h-11"><option value="">All difficulties</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option><option value="unspecified">Unspecified</option></Select></div>
        </div>
        {filterDataError ? <p role="alert" className="mt-3 text-sm text-amber-800 dark:text-amber-300">Some filter options are unavailable. The question list can still be searched.</p> : null}
      </section>

      <section aria-labelledby="question-bank-list-heading" className="mt-5">
        <div className="flex items-center justify-between gap-3"><h2 id="question-bank-list-heading" className="text-lg font-semibold">Saved questions</h2>{data ? <p className="text-sm text-muted-foreground">{data.total} {data.total === 1 ? "question" : "questions"}</p> : null}</div>
        {listState.kind === "loading" ? <p role="status" className="mt-4 flex items-center gap-2 rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground"><LoaderCircle aria-hidden="true" className="size-4 animate-spin" />Loading questions…</p> : null}
        {listState.kind === "error" ? <div role="alert" className="mt-4 rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-900 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200"><p className="font-semibold">Questions unavailable</p><p className="mt-1">{listState.message}</p><Button type="button" variant="outline" className="mt-4 h-11" onClick={() => { setListState({ kind: "loading" }); setReloadKey((current) => current + 1); }}>Try again</Button></div> : null}
        {data?.items.length === 0 ? <div className="mt-4 rounded-2xl border border-dashed border-sky-200 bg-card p-8 text-center dark:border-sky-900/50"><h3 className="font-semibold">{hasActiveFilters ? "No questions match these filters." : "Your Question Bank is empty."}</h3><p className="mt-2 text-sm text-muted-foreground">{hasActiveFilters ? "Adjust the search or filters and try again." : "Create your first reusable multiple-choice question."}</p></div> : null}
        {data && data.items.length > 0 ? <ul className="mt-4 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">{data.items.map((item) => <li key={item.id}><article className="grid min-w-0 gap-4 p-4 sm:p-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center"><div className="min-w-0"><h3 className="break-words font-semibold leading-6">{item.prompt}</h3><p className="mt-1 text-sm text-muted-foreground">{item.curriculum_subject.grade_level.name} · {item.curriculum_subject.subject.name}</p><div className="mt-3 flex flex-wrap gap-2"><Badge variant="outline">Multiple choice</Badge><Badge variant="outline">{displayDifficulty(item.difficulty)}</Badge><Badge variant="outline">{item.points} {item.points === 1 ? "point" : "points"}</Badge>{item.skills.map((skill) => <Badge key={skill.id} variant="secondary">{skill.name}</Badge>)}</div></div><div className="flex flex-wrap gap-2 lg:justify-end"><Button type="button" variant="outline" className="h-11" onClick={() => openEdit(item.id)}><Pencil aria-hidden="true" />Edit <span className="sr-only">{item.prompt}</span></Button><Button type="button" variant="destructive" className="h-11" onClick={() => { setDeleteItem(item); setDeleteError(null); }}><Trash2 aria-hidden="true" />Delete <span className="sr-only">{item.prompt}</span></Button></div></article></li>)}</ul> : null}
        {data && data.total > 0 ? <nav aria-label="Question Bank pagination" className="mt-5 flex items-center justify-between gap-3"><Button type="button" variant="outline" className="h-11" disabled={page <= 1 || listState.kind === "loading"} onClick={() => { setListState({ kind: "loading" }); setPage((current) => Math.max(1, current - 1)); }}>Previous</Button><p className="text-sm text-muted-foreground">Page {page} of {maxPage}</p><Button type="button" variant="outline" className="h-11" disabled={page >= maxPage || listState.kind === "loading"} onClick={() => { setListState({ kind: "loading" }); setPage((current) => current + 1); }}>Next</Button></nav> : null}
      </section>

      {editorOpen ? <QuestionBankFormDialog key={`${editorMode}-${editItem?.id ?? "pending"}`} open mode={editorMode} item={editItem} offerings={offerings} detailLoading={detailState === "loading"} detailError={detailMessage} onRetryDetail={editId ? () => loadDetail(editId) : undefined} onOpenChange={handleEditorOpenChange} onSaved={(message) => { setNotice(message); setReloadKey((current) => current + 1); }} /> : null}
      <Dialog open={Boolean(deleteItem)} onOpenChange={(open) => { if (!open && !deletePending) setDeleteItem(null); }}><DialogContent closeDisabled={deletePending}><DialogHeader><DialogTitle>Delete question?</DialogTitle><DialogDescription>This removes the question from your Question Bank. Assessment copies already created elsewhere are not affected.</DialogDescription></DialogHeader><DialogBody>{deleteItem ? <p className="break-words text-sm font-medium">{deleteItem.prompt}</p> : null}{deleteError ? <p role="alert" className="mt-3 text-sm text-red-700">{deleteError}</p> : null}</DialogBody><DialogFooter><Button type="button" variant="outline" className="h-11" disabled={deletePending} onClick={() => setDeleteItem(null)}>Cancel</Button><Button type="button" variant="destructive" className="h-11" disabled={deletePending} onClick={() => void confirmDelete()}>{deletePending ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <Trash2 aria-hidden="true" />}{deletePending ? "Deleting…" : "Delete question"}</Button></DialogFooter></DialogContent></Dialog>
    </AssessmentPageShell>
  );
}
