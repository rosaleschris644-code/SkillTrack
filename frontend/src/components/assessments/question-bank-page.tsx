"use client";

import Link from "next/link";
import { ArrowLeft, Ellipsis, Plus, Search } from "lucide-react";
import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";

import { AuthContext } from "@/components/auth/auth-provider";
import { QuestionBankFormDialog } from "@/components/assessments/question-bank-form-dialog";
import { BankDetailPreview, bankDifficulty, isBankAccessDenied, validBankDetail } from "@/components/assessments/question-bank-workspace";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { loadCurriculumSubjectOfferingList, loadSkillList } from "@/lib/academics/client";
import type { CurriculumSubjectRecord, SkillRecord } from "@/lib/academics/types";
import { deleteQuestionBankItem, getQuestionBankItem, listQuestionBankItems } from "@/lib/assessments/question-bank-client";
import { normalizeBankText } from "@/lib/assessments/question-bank";
import type { QuestionBankDetail, QuestionBankDifficultyFilter, QuestionBankListFilters, QuestionBankListItem, QuestionBankPage as ListPage } from "@/lib/assessments/question-bank";
import styles from "./question-bank-page.module.css";

const PAGE_SIZE = 10;
const EMPTY_FILTERS = { grade: "", subject: "", skill: "", type: "", difficulty: "" };
type Filter = keyof typeof EMPTY_FILTERS;
type ListState = { ready: ListPage } | { error: string } | null;
type DetailState = { ready: QuestionBankDetail } | { error: string; retry: boolean } | null;
type Overlay = { kind: "create" } | { kind: "preview" | "edit" | "delete"; id: number; prompt: string };

function uniqueById<T extends { id: number }>(items: T[]) {
  return [...new Map(items.map((item) => [item.id, item])).values()];
}

export function QuestionBankPage() {
  const auth = useContext(AuthContext);
  if (auth?.status !== "authenticated" || auth.isLoggingOut || auth.user?.role !== "TEACHER") return null;
  return <QuestionBankWorkspace key={auth.user.id} />;
}

function QuestionBankWorkspace() {
  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");
  const [searchError, setSearchError] = useState(false);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [list, setList] = useState<ListState>(null);
  const [offerings, setOfferings] = useState<CurriculumSubjectRecord[]>([]);
  const [skills, setSkills] = useState<SkillRecord[]>([]);
  const [metadataKey, setMetadataKey] = useState(0);
  const [metadata, setMetadata] = useState<"loading" | "ready" | "partial" | "error">("loading");
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [detail, setDetail] = useState<DetailState>(null);
  const [deleteState, setDeleteState] = useState<"idle" | "pending" | "recovery" | "checking" | "error">("idle");
  const [deleteMessage, setDeleteMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [denied, setDenied] = useState<number | null>(null);
  const accessLost = useRef(false);
  const listVersion = useRef(0);
  const metadataRead = useRef<AbortController | null>(null);
  const detailRead = useRef<AbortController | null>(null);
  const deleteOperation = useRef<AbortController | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const isDenied = useCallback(() => accessLost.current, []);

  const deny = useCallback((status: number) => {
    accessLost.current = true;
    listVersion.current += 1;
    metadataRead.current?.abort();
    detailRead.current?.abort();
    deleteOperation.current?.abort();
    setOverlay(null);
    setDetail(null);
    setList(null);
    setOfferings([]);
    setSkills([]);
    setNotice("");
    setDenied(status);
  }, []);

  useEffect(() => {
    if (denied) heading.current?.focus();
  }, [denied]);

  useLayoutEffect(() => () => {
    listVersion.current += 1;
    metadataRead.current?.abort();
    detailRead.current?.abort();
    deleteOperation.current?.abort();
  }, []);

  useEffect(() => {
    if (accessLost.current) return;
    const request = new AbortController();
    metadataRead.current = request;
    const receive = async <T,>(read: Promise<{ ok: true; data: T } | { ok: false; status: number }>, accept: (data: T) => void) => {
      try {
        const result = await read;
        if (request.signal.aborted || accessLost.current) return false;
        if (result.ok) { accept(result.data); return true; }
        if (isBankAccessDenied(result.status)) deny(result.status);
      } catch { /* Keep filter data independently available. */ }
      return false;
    };
    void Promise.all([
      receive(loadCurriculumSubjectOfferingList(request.signal), setOfferings),
      receive(loadSkillList(request.signal), setSkills),
    ]).then(([hasOfferings, hasSkills]) => {
      if (!request.signal.aborted && !accessLost.current) {
        setMetadata(hasOfferings && hasSkills ? "ready" : hasOfferings || hasSkills ? "partial" : "error");
      }
    });
    return () => request.abort();
  }, [deny, metadataKey]);

  const query = useMemo<QuestionBankListFilters>(() => ({
    ...(search ? { q: search } : {}),
    ...(filters.grade ? { grade_level_id: Number(filters.grade) } : {}),
    ...(filters.subject ? { subject_id: Number(filters.subject) } : {}),
    ...(filters.skill ? { skill_id: Number(filters.skill) } : {}),
    ...(filters.type ? { question_type: "MCQ" } : {}),
    ...(filters.difficulty ? { difficulty: filters.difficulty as QuestionBankDifficultyFilter } : {}),
    page,
    page_size: PAGE_SIZE,
  }), [filters, page, search]);

  useEffect(() => {
    if (accessLost.current) return;
    const request = new AbortController();
    const version = listVersion.current;
    const current = () => !accessLost.current && !request.signal.aborted && version === listVersion.current;
    const unavailable = "We could not load your Question Bank. Please try again.";
    void listQuestionBankItems(query, request.signal).then((result) => {
      if (!current()) return;
      if (!result.ok) {
        if (isBankAccessDenied(result.status)) deny(result.status);
        else setList({ error: result.status === 503 ? "SkillTrack is temporarily unavailable. Please try again." : unavailable });
        return;
      }
      const data = result.data;
      const lastPage = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
      const remaining = Math.max(0, data.total - (page - 1) * PAGE_SIZE);
      if (result.status !== 200 || data.page !== page || data.page_size !== PAGE_SIZE ||
        data.items.length > Math.min(PAGE_SIZE, remaining) ||
        new Set(data.items.map((item) => item.id)).size !== data.items.length ||
        (remaining > 0 && data.items.length === 0)) {
        setList({ error: "The question list could not be verified. Please try again." });
      } else if (page > lastPage) {
        listVersion.current += 1;
        setPage(lastPage);
      } else {
        setList({ ready: data });
      }
    }).catch(() => {
      if (current()) setList({ error: unavailable });
    });
    return () => request.abort();
  }, [deny, page, query, reload]);

  const grades = uniqueById(offerings.map((offering) => offering.grade_level)).sort((a, b) => a.position - b.position);
  const subjectsFor = (grade: string) => uniqueById(offerings
    .filter((offering) => !grade || String(offering.grade_level.id) === grade)
    .map((offering) => offering.subject)).sort((a, b) => a.name.localeCompare(b.name));

  function refreshList(nextPage = page) {
    listVersion.current += 1;
    setList(null);
    setPage(nextPage);
    setReload((value) => value + 1);
  }

  function changeFilter(key: Filter, value: string) {
    if (value === filters[key]) return;
    const next = { ...filters, [key]: value };
    if (key === "grade" && next.subject && offerings.length > 0 &&
      !subjectsFor(value).some((item) => String(item.id) === next.subject)) next.subject = "";
    setFilters(next);
    setNotice("");
    refreshList(1);
  }

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    const value = normalizeBankText(searchDraft);
    if ([...value].length > 200) { setSearchError(true); return; }
    setSearch(value);
    setNotice("");
    refreshList(1);
  }

  function clearFilters() {
    setSearchDraft("");
    setSearch("");
    setSearchError(false);
    setFilters(EMPTY_FILTERS);
    setNotice("");
    refreshList(1);
  }

  function retryMetadata() {
    metadataRead.current?.abort();
    setMetadata("loading");
    setMetadataKey((key) => key + 1);
  }

  function loadDetail(id: number) {
    detailRead.current?.abort();
    const request = new AbortController();
    detailRead.current = request;
    setDetail(null);
    const current = () => detailRead.current === request && !request.signal.aborted && !accessLost.current;
    const unavailable = { error: "The question could not be verified. Please try again.", retry: true };
    void getQuestionBankItem(id, request.signal).then((result) => {
      if (!current()) return;
      if (result.ok && result.status === 200 && validBankDetail(result.data, id)) setDetail({ ready: result.data });
      else if (isBankAccessDenied(result.status)) deny(result.status);
      else if (result.status === 404) setDetail({ error: "This question is no longer available.", retry: true });
      else setDetail(unavailable);
    }).catch(() => { if (current()) setDetail(unavailable); });
  }

  function openItem(kind: "preview" | "edit" | "delete", item: QuestionBankListItem, trigger?: HTMLElement) {
    if (accessLost.current || deleteOperation.current) return;
    if (trigger) opener.current = trigger;
    setOverlay({ kind, id: item.id, prompt: item.prompt });
    setNotice("");
    if (kind === "delete") {
      setDeleteState("idle");
      setDeleteMessage("");
    } else loadDetail(item.id);
  }

  function closeOverlay() {
    if (deleteOperation.current) return;
    detailRead.current?.abort();
    setOverlay(null);
    setDetail(null);
  }

  const returnFocus = () => accessLost.current ? heading.current : opener.current?.isConnected ? opener.current : searchInput.current;

  async function runDelete(check: boolean) {
    if (overlay?.kind !== "delete" || deleteOperation.current || accessLost.current) return;
    const { id } = overlay;
    const request = new AbortController();
    deleteOperation.current = request;
    setDeleteState(check ? "checking" : "pending");
    setDeleteMessage("");
    const current = () => deleteOperation.current === request && !request.signal.aborted && !accessLost.current;
    const uncertain = "The deletion could not be confirmed. Check the saved question before deciding what to do next.";
    try {
      const result = await (check ? getQuestionBankItem(id, request.signal) : deleteQuestionBankItem(id, request.signal));
      if (!current()) return;
      if (isBankAccessDenied(result.status)) { deny(result.status); return; }
      if ((result.ok && result.status === 204 && !check) || (!result.ok && result.status === 404)) {
        setOverlay(null);
        setNotice(result.status === 204 ? "Question deleted." : "This question is no longer available.");
        refreshList();
      } else if (check && result.ok && result.status === 200 && result.data && validBankDetail(result.data, id)) {
        setDeleteState("idle");
        setDeleteMessage("The question was available when checked. The earlier request may still complete.");
      } else if (!check && !result.ok && result.status === 400) {
        setDeleteState("error");
        setDeleteMessage("The deletion was rejected.");
      } else {
        setDeleteState("recovery");
        setDeleteMessage(uncertain);
      }
    } catch {
      if (current()) {
        setDeleteState("recovery");
        setDeleteMessage(uncertain);
      }
    } finally {
      if (deleteOperation.current === request) deleteOperation.current = null;
    }
  }

  if (denied) return <section className="rounded-xl border border-border bg-card p-5" role="alert">
    <h1 ref={heading} tabIndex={-1} className="text-xl font-semibold">Question Bank unavailable</h1>
    <p className="mt-1 text-muted-foreground">{denied === 401 ? "Your session has expired. Sign in again." : "You do not have access to this Question Bank."}</p>
  </section>;

  const data = list && "ready" in list ? list.ready : null;
  const selected = detail && "ready" in detail ? detail.ready : null;
  const detailError = detail && "error" in detail ? detail.error : null;
  const maxPage = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  const hasFilters = Boolean(search || Object.values(filters).some(Boolean));
  const deleteBusy = deleteState === "pending" || deleteState === "checking";

  function filterControl(key: Filter, label: string, all: string, options: { id: number | string; name: string }[]) {
    const id = "question-bank-" + key;
    return <div className="min-w-0">
      <Label htmlFor={id}>{label}</Label>
      <Select id={id} value={filters[key]} onChange={(event) => changeFilter(key, event.target.value)} className="mt-1">
        <option value="">{all}</option>
        {filters[key] && !options.some((item) => String(item.id) === filters[key]) &&
          <option value={filters[key]}>Previously selected {label.toLowerCase()}</option>}
        {options.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </Select>
    </div>;
  }

  return (
    <div className={`@container min-w-0 space-y-4 ${styles.workspace}`}>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-page-heading">Question Bank</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">Create and manage reusable multiple-choice questions.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/workspace" className={buttonVariants({ variant: "ghost", size: "sm" })}>
            <ArrowLeft aria-hidden="true" /> Back to dashboard
          </Link>
          <Button type="button" onClick={(event) => { opener.current = event.currentTarget; setOverlay({ kind: "create" }); setNotice(""); }}>
            <Plus aria-hidden="true" /> New question
          </Button>
        </div>
      </header>
      {notice && <p className="rounded-lg border border-border bg-card px-3 py-2 text-sm" role="status">{notice}</p>}
      <section aria-label="Question Bank filters" className="rounded-xl border border-border bg-card p-3">
        <div className="grid items-end gap-2 @min-[67rem]:grid-cols-[minmax(17rem,3fr)_minmax(0,7fr)] @min-[67rem]:gap-3">
          <form onSubmit={submitSearch} className="flex min-w-0 items-end gap-2">
            <div className="min-w-0 flex-1">
              <Label htmlFor="question-bank-search">Search questions or explanations</Label>
              <Input id="question-bank-search" ref={searchInput} type="search" value={searchDraft} onChange={(event) => { setSearchDraft(event.target.value); setSearchError(false); }}
                aria-invalid={searchError} aria-describedby={searchError ? "question-bank-search-error" : undefined} className="mt-1" />
            </div>
            <Button variant="outline" type="submit"><Search aria-hidden="true" /> Search</Button>
          </form>
          <div className="grid min-w-0 grid-cols-2 items-end gap-2 @min-[42rem]:grid-cols-[repeat(4,minmax(0,1fr))_auto]">
            {filterControl("grade", "Grade", "All grades", grades)}
            {filterControl("subject", "Subject", "All subjects", subjectsFor(filters.grade))}
            {filterControl("skill", "Skill", "All skills", skills)}
            {filterControl("difficulty", "Difficulty", "All difficulties", ["easy", "medium", "hard", "unspecified"].map((id) => ({ id, name: bankDifficulty(id) })))}
            <details className="col-span-2 min-w-0 @min-[42rem]:relative @min-[42rem]:col-span-1">
              <summary className="w-fit cursor-pointer rounded-control px-2 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring @min-[42rem]:min-h-control">More filters{filters.type ? " (1 applied)" : ""}</summary>
              <div className="mt-1 max-w-72 @min-[42rem]:absolute @min-[42rem]:right-0 @min-[42rem]:z-10 @min-[42rem]:w-48 @min-[42rem]:rounded-lg @min-[42rem]:border @min-[42rem]:border-border @min-[42rem]:bg-popover @min-[42rem]:p-3 @min-[42rem]:shadow-md">{filterControl("type", "Type", "All types", [{ id: "MCQ", name: "Multiple choice" }])}</div>
            </details>
          </div>
        </div>
        {searchError && <p id="question-bank-search-error" role="alert" className="mt-1 text-sm text-destructive">Use up to 200 characters.</p>}
        {(hasFilters || searchDraft) && <Button type="button" variant="ghost" className="mt-1" onClick={clearFilters}>Clear filters</Button>}
        {metadata === "loading" && <p className="mt-1 text-sm text-muted-foreground">Loading filter options…</p>}
        {(metadata === "partial" || metadata === "error") && <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <p role="alert">{metadata === "partial" ? "Some filter options are unavailable." : "Filter options are unavailable."} You can still search questions.</p>
          <Button type="button" variant="outline" onClick={retryMetadata}>Retry filter options</Button>
        </div>}
      </section>
      <section aria-labelledby="question-bank-list-heading">
        <div className="flex flex-wrap items-center justify-between gap-2 py-1">
          <h2 id="question-bank-list-heading" className="text-base font-semibold">Saved questions</h2>
          {data && <p className="text-sm text-muted-foreground">{data.total} {data.total === 1 ? "question" : "questions"}{hasFilters ? " matching" : ""}</p>}
        </div>
        {!list && <p role="status" className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">Loading questions…</p>}
        {list && "error" in list && <div role="alert" className="rounded-lg border border-border bg-card p-4 text-sm">
          <p className="font-semibold">Questions unavailable</p><p>{list.error}</p>
          <Button type="button" variant="outline" className="mt-2" onClick={() => refreshList()}>Try again</Button>
        </div>}
        {data?.items.length === 0 && <div className="rounded-lg border border-dashed border-border bg-card p-6">
          <h3 className="font-semibold">{hasFilters ? "No questions match these filters." : "Your Question Bank is empty."}</h3>
          <p className="text-sm text-muted-foreground">{hasFilters ? "Adjust the search or filters and try again." : "Create your first reusable multiple-choice question."}</p>
        </div>}
        {data && data.items.length > 0 && <div className="rounded-xl border border-border bg-card">
          <table role="table" aria-label="Saved questions" className="block w-full table-fixed @min-[43rem]:table">
            <thead role="rowgroup" className="sr-only @min-[43rem]:not-sr-only @min-[43rem]:table-header-group">
              <tr role="row" className="border-b border-border bg-muted/40 text-left text-sm text-muted-foreground">
                <th scope="col" className="px-3 py-2 @min-[67rem]:w-[53%]">Question and skills</th>
                <th scope="col" className="w-[20%] px-2 py-2 @min-[67rem]:w-auto">Grade and subject</th>
                <th scope="col" className="w-28 px-2 py-2 @min-[67rem]:w-[11%]">Difficulty</th>
                <th scope="col" className="w-14 px-1 py-2 text-right @min-[67rem]:w-[7%]">Points</th>
                <th scope="col" className="w-[6.5rem] px-2 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody role="rowgroup" className="block divide-y divide-border @min-[43rem]:table-row-group">
              {data.items.map((item) => {
                const { grade_level, subject, framework } = item.curriculum_subject;
                return <tr role="row" key={item.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-2 p-3 text-sm @min-[43rem]:table-row @min-[43rem]:p-0">
                  <td role="cell" className="col-span-2 min-w-0 @min-[43rem]:px-3 @min-[43rem]:py-2.5">
                    <h3 className="font-semibold">
                      <button type="button" className="rounded-sm text-left text-primary underline-offset-4 [overflow-wrap:anywhere] hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                        onClick={(event) => openItem("preview", item, event.currentTarget)}>{item.prompt}</button>
                    </h3>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground [overflow-wrap:anywhere]">{item.skills.map((skill) => skill.name).join(" · ")}</p>
                  </td>
                  <td role="cell" className="min-w-0 [overflow-wrap:anywhere] @min-[43rem]:px-2 @min-[43rem]:py-2.5">
                    <span>{grade_level.name} · {subject.name}</span><span className="block text-xs text-muted-foreground">{framework.code}</span>
                  </td>
                  <td role="cell" className="text-right @min-[43rem]:px-2 @min-[43rem]:py-2.5 @min-[43rem]:text-left"><span className="sr-only">Difficulty: </span>{bankDifficulty(item.difficulty)}</td>
                  <td role="cell" className="tabular-nums @min-[43rem]:px-1 @min-[43rem]:py-2.5 @min-[43rem]:text-right">{item.points}<span className="@min-[43rem]:sr-only"> {item.points === 1 ? "point" : "points"}</span></td>
                  <td role="cell" className="@min-[43rem]:px-2 @min-[43rem]:py-2.5">
                    <div className="flex justify-end gap-1">
                      <Button type="button" size="sm" variant="outline" onClick={(event) => openItem("edit", item, event.currentTarget)}>Edit <span className="sr-only">{item.prompt}</span></Button>
                      <DropdownMenu>
                        <DropdownMenuTrigger render={<Button type="button" size="icon-sm" variant="ghost" aria-label={"Actions for " + item.prompt}
                          onClick={(event) => { opener.current = event.currentTarget; }}
                          onKeyDown={(event) => { opener.current = event.currentTarget; }} />}><Ellipsis aria-hidden="true" /></DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem variant="destructive" onClick={() => openItem("delete", item)}>Delete <span className="sr-only">{item.prompt}</span></DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>}
        {data && data.total > 0 && <nav aria-label="Question Bank pagination" className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <Button variant="outline" type="button" disabled={page <= 1} onClick={() => refreshList(page - 1)}>Previous</Button>
          <p className="text-center text-sm text-muted-foreground">Page {page} of {maxPage}<span className="block text-xs">{(page - 1) * PAGE_SIZE + 1}–{(page - 1) * PAGE_SIZE + data.items.length} of {data.total}</span></p>
          <Button variant="outline" type="button" disabled={page >= maxPage} onClick={() => refreshList(page + 1)}>Next</Button>
        </nav>}
      </section>
      {(overlay?.kind === "create" || overlay?.kind === "edit") && <QuestionBankFormDialog key={overlay.kind === "edit" ? selected?.id ?? "loading" : "create"}
        open mode={overlay.kind} item={overlay.kind === "edit" ? selected : null} offerings={offerings} availability={metadata}
        detailLoading={overlay.kind === "edit" && !detail} detailError={detailError}
        onRetryDetail={overlay.kind === "edit" && detail && "error" in detail && detail.retry ? () => loadDetail(overlay.id) : undefined}
        onRetryOfferings={retryMetadata}
        onOpenChange={(value) => { if (!value) closeOverlay(); }} finalFocus={returnFocus} onDenied={deny} isDenied={isDenied}
        onSaved={(message) => { setNotice(message); refreshList(); }} />}
      {overlay?.kind === "preview" && <Dialog open onOpenChange={(value) => { if (!value) closeOverlay(); }}>
        <DialogContent className="max-w-3xl" finalFocus={returnFocus}>
          <DialogHeader><DialogTitle>Question preview</DialogTitle><DialogDescription>Saved multiple-choice question</DialogDescription></DialogHeader>
          <DialogBody>{selected ? <BankDetailPreview item={selected} /> : detailError ? <p role="alert">{detailError}</p> : <p role="status">Loading question…</p>}</DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={closeOverlay}>Close preview</Button>
            {detailError && detail && "error" in detail && detail.retry && <Button onClick={() => loadDetail(overlay.id)}>Try again</Button>}
            {selected && <Button onClick={() => openItem("edit", selected)}>Edit question</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>}
      {overlay?.kind === "delete" && <Dialog open onOpenChange={(value) => { if (!value) closeOverlay(); }}>
        <DialogContent closeDisabled={deleteBusy} finalFocus={returnFocus}>
          <DialogHeader><DialogTitle>Delete question?</DialogTitle><DialogDescription>This permanently removes the question from your Question Bank. Existing assessment copies are not affected.</DialogDescription></DialogHeader>
          <DialogBody><p className="font-medium [overflow-wrap:anywhere]">{overlay.prompt}</p>{deleteMessage && <p role="alert" className="mt-2">{deleteMessage}</p>}</DialogBody>
          <DialogFooter><Button variant="outline" disabled={deleteBusy} onClick={closeOverlay}>Cancel</Button>
            {deleteState === "recovery" || deleteState === "checking"
              ? <Button disabled={deleteBusy} onClick={() => void runDelete(true)}>{deleteBusy ? "Checking…" : "Check saved question"}</Button>
              : <Button variant="destructive" disabled={deleteBusy} onClick={() => void runDelete(false)}>{deleteBusy ? "Deleting…" : "Delete question"}</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>}
    </div>
  );
}
