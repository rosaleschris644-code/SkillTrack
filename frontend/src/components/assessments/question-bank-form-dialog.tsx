"use client";

import { Plus, Trash2 } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { FormEvent } from "react";

import { BankDetailPreview, isBankAccessDenied, matchesBankContent, validBankDetail } from "@/components/assessments/question-bank-workspace";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { loadSkillList } from "@/lib/academics/client";
import type { CurriculumSubjectRecord, SkillRecord } from "@/lib/academics/types";
import { createQuestionBankItem, getQuestionBankItem, updateQuestionBankItem } from "@/lib/assessments/question-bank-client";
import { normalizeBankText } from "@/lib/assessments/question-bank";
import type { QuestionBankCreateInput, QuestionBankDetail, QuestionBankDifficulty, QuestionBankMutableInput } from "@/lib/assessments/question-bank";

interface Choice {
  id: number;
  text: string;
  correct: boolean;
}

interface Values {
  offering: string;
  difficulty: QuestionBankDifficulty | "";
  prompt: string;
  explanation: string;
  points: string;
  choices: Choice[];
  skillIds: number[];
}

type Errors = Partial<Record<keyof Values, string>>;
type Recovery = { kind: "create"; input: QuestionBankCreateInput } |
  { kind: "edit"; input: QuestionBankMutableInput; observed?: QuestionBankDetail };

function valuesFor(item: QuestionBankDetail | null): Values {
  return {
    offering: item ? String(item.curriculum_subject.id) : "",
    difficulty: item?.difficulty ?? "",
    prompt: item?.prompt ?? "",
    explanation: item?.explanation ?? "",
    points: String(item?.points ?? 1),
    choices: item ? [...item.choices].sort((a, b) => a.position - b.position).map((choice) => ({
      id: choice.position, text: choice.text, correct: choice.is_correct,
    })) : [{ id: 1, text: "", correct: true }, { id: 2, text: "", correct: false }],
    skillIds: item?.skills.map((skill) => skill.id) ?? [],
  };
}

function bankRevisionInstant(value: string): bigint | null {
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!match || match[1].startsWith("0000")) return null;
  const wallTime = Date.parse(match[1] + "Z");
  const instant = Date.parse(match[1] + match[3]);
  // Date.parse can roll invalid calendar dates forward and discards fractional microseconds.
  if (!Number.isFinite(wallTime) || !Number.isFinite(instant) ||
    new Date(wallTime).toISOString().slice(0, 19) !== match[1]) return null;
  return BigInt(instant) * BigInt(1000) + BigInt((match[2] ?? "").padEnd(6, "0"));
}

function compareSavedRevision(original: QuestionBankDetail, observed: QuestionBankDetail): "same" | "newer" | null {
  const accepted = bankRevisionInstant(original.updated_at);
  const incoming = bankRevisionInstant(observed.updated_at);
  if (accepted === null || incoming === null || incoming < accepted) return null;
  if (incoming > accepted) return "newer";
  const sameContent = matchesBankContent(observed, {
    curriculum_subject_id: original.curriculum_subject.id,
    question_type: original.question_type,
    difficulty: original.difficulty,
    prompt: normalizeBankText(original.prompt),
    explanation: normalizeBankText(original.explanation),
    points: original.points,
    choices: [...original.choices].sort((a, b) => a.position - b.position)
      .map((choice) => ({ ...choice, text: normalizeBankText(choice.text) })),
    skill_ids: original.skills.map((skill) => skill.id),
  });
  return sameContent ? "same" : null;
}

interface Props {
  open: boolean;
  mode: "create" | "edit";
  item: QuestionBankDetail | null;
  offerings: CurriculumSubjectRecord[];
  availability: "loading" | "ready" | "partial" | "error";
  detailLoading?: boolean;
  detailError?: string | null;
  finalFocus: () => HTMLElement | null;
  onOpenChange: (open: boolean) => void;
  onRetryDetail?: () => void;
  onRetryOfferings: () => void;
  onDenied: (status: number) => void;
  isDenied: () => boolean;
  onSaved: (message: string) => void;
}

export function QuestionBankFormDialog({
  open, mode, item, offerings, availability, detailLoading, detailError, finalFocus,
  onOpenChange, onRetryDetail, onRetryOfferings, onDenied, isDenied, onSaved,
}: Props) {
  const [baseline, setBaseline] = useState(item);
  const [values, setValues] = useState(() => valuesFor(item));
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState<"saving" | "checking" | null>(null);
  const [recovery, setRecovery] = useState<Recovery | null>(null);
  const [discard, setDiscard] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [requestId] = useState(() => mode === "create" ? globalThis.crypto.randomUUID() : "");
  const [skillOptions, setSkillOptions] = useState<SkillRecord[]>([]);
  const [skillState, setSkillState] = useState<"idle" | "loading" | "loaded" | "error">(item ? "loading" : "idle");
  const [skillVersion, setSkillVersion] = useState(0);
  const skillRead = useRef<AbortController | null>(null);
  const operation = useRef<AbortController | null>(null);
  const nextChoiceId = useRef(values.choices.length + 1);
  const choiceInputs = useRef(new Map<number, HTMLInputElement>());
  const choiceFocus = useRef<number | null>(null);
  const summary = useRef<HTMLParagraphElement>(null);
  const keepEditing = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const prefix = useId();

  const dirty = JSON.stringify(values) !== JSON.stringify(valuesFor(baseline));
  const locked = Boolean(pending || recovery || discard || unavailable);
  const offering = offerings.find((option) => String(option.id) === values.offering && option.is_active);
  const incompatible = skillState === "loaded" ? values.skillIds.filter((id) => !skillOptions.some((skill) => skill.id === id)) : [];

  useEffect(() => {
    if (!open || !values.offering) return;
    const request = new AbortController();
    skillRead.current = request;
    const current = () => skillRead.current === request && !request.signal.aborted && !isDenied();
    void loadSkillList(request.signal, { curriculumSubjectId: Number(values.offering) }).then((result) => {
      if (!current()) return;
      if (result.ok) {
        setSkillOptions(result.data);
        setSkillState("loaded");
      } else if (isBankAccessDenied(result.status)) onDenied(result.status);
      else setSkillState("error");
    }).catch(() => { if (current()) setSkillState("error"); });
    return () => request.abort();
  }, [open, onDenied, isDenied, skillVersion, values.offering]);

  useLayoutEffect(() => () => operation.current?.abort(), []);

  useEffect(() => {
    if (!dirty && !recovery && !pending) return;
    const protect = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
  }, [dirty, pending, recovery]);

  useLayoutEffect(() => {
    if (choiceFocus.current !== null) {
      choiceInputs.current.get(choiceFocus.current)?.focus();
      choiceFocus.current = null;
    }
  }, [values.choices]);

  useLayoutEffect(() => {
    if (discard) keepEditing.current?.focus();
  }, [discard]);

  function report(text: string) {
    setMessage(text);
    window.requestAnimationFrame(() => summary.current?.focus());
  }

  function change<K extends keyof Values>(field: K, value: Values[K]) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
    setMessage("");
  }

  function selectOffering(value: string) {
    skillRead.current?.abort();
    setSkillOptions([]);
    setSkillState(value ? "loading" : "idle");
    setValues((current) => ({ ...current, offering: value, skillIds: [] }));
    setErrors((current) => ({ ...current, offering: undefined, skillIds: undefined }));
    setMessage("");
  }

  function validate(): QuestionBankMutableInput | null {
    const nextErrors: Errors = {};
    const prompt = normalizeBankText(values.prompt);
    const points = Number(values.points);
    const choices = values.choices.map((choice, index) => ({
      position: index + 1, text: normalizeBankText(choice.text), is_correct: choice.correct,
    }));
    if (!offering) nextErrors.offering = "Choose an active curriculum subject.";
    if (!prompt) nextErrors.prompt = "Enter a question prompt.";
    if (!/^\d+$/.test(values.points.trim()) || !Number.isInteger(points) || points < 1 || points > 100) {
      nextErrors.points = "Enter a whole number from 1 through 100.";
    }
    if (choices.length < 2) nextErrors.choices = "Add at least two answer choices.";
    else if (choices.some((choice) => !choice.text)) nextErrors.choices = "Enter text for every answer choice.";
    else if (choices.filter((choice) => choice.is_correct).length !== 1) nextErrors.choices = "Choose exactly one correct answer.";
    if (!values.skillIds.length) nextErrors.skillIds = "Choose at least one skill.";
    else if (skillState !== "loaded" || incompatible.length) nextErrors.skillIds = "Verify and select compatible active skills.";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      report("Please correct the highlighted fields.");
      return null;
    }
    return {
      curriculum_subject_id: Number(values.offering), question_type: "MCQ", difficulty: values.difficulty || null,
      prompt, explanation: normalizeBankText(values.explanation), points, choices, skill_ids: [...values.skillIds],
    };
  }

  function close() {
    if (operation.current || isDenied()) return;
    if (discard) { cancelDiscard(); return; }
    if (dirty || recovery) setDiscard(true);
    else onOpenChange(false);
  }

  function cancelDiscard() {
    setDiscard(false);
    window.requestAnimationFrame(() => cancelButton.current?.focus());
  }

  function succeeded(notice: string) {
    onSaved(notice);
    onOpenChange(false);
  }

  async function execute(intent: Recovery, check = false) {
    if (operation.current || isDenied()) return;
    const request = new AbortController();
    operation.current = request;
    setPending(check ? "checking" : "saving");
    setMessage("");
    const current = () => operation.current === request && !request.signal.aborted && !isDenied();
    const uncertain = (message?: string) => {
      setRecovery(intent);
      report(message ?? (intent.kind === "create"
        ? "The creation could not be confirmed. You can retry the exact request without changing the question."
        : "The update could not be confirmed. Check the saved question before making another change."));
    };
    let sent = false;
    try {
      if (intent.kind === "edit" && baseline) {
        const observation = await getQuestionBankItem(baseline.id, request.signal);
        if (!current()) return;
        if (isBankAccessDenied(observation.status)) { onDenied(observation.status); return; }
        if (!observation.ok || observation.status !== 200 ||
          !validBankDetail(observation.data, baseline.id) ||
          observation.data.creation_request_id !== baseline.creation_request_id) {
          if (observation.status === 404) {
            setUnavailable(true);
            report("This question is no longer available.");
          } else report("The saved question could not be verified. Try checking again.");
          return;
        }
        const revision = compareSavedRevision(baseline, observation.data);
        if (revision === null) {
          report(check
            ? "The saved revision is inconsistent. Check the saved question again to confirm the outcome."
            : "The saved revision could not be verified. Try again to check the saved question before updating.");
          return;
        }
        if (check && matchesBankContent(observation.data, intent.input)) {
          succeeded("The saved question matches your changes.");
          return;
        }
        if (check || revision === "newer") {
          setRecovery({ ...intent, observed: observation.data });
          report(check ? "The saved question differs from your changes. Review the saved version before deciding. The earlier request may still complete."
            : "The saved question changed. Review the saved version before deciding.");
          return;
        }
      }
      sent = true;
      const result = intent.kind === "create"
        ? await createQuestionBankItem(intent.input, request.signal)
        : await updateQuestionBankItem(baseline!.id, intent.input, request.signal);
      if (!current()) return;
      if (isBankAccessDenied(result.status)) { onDenied(result.status); return; }
      if (result.ok && result.status === (intent.kind === "create" ? 201 : 200) &&
        result.data.creation_request_id === (intent.kind === "create" ? intent.input.creation_request_id : baseline?.creation_request_id) &&
        (intent.kind === "create" || result.data.id === baseline?.id) && matchesBankContent(result.data, intent.input)) {
        if (intent.kind === "edit" && baseline && compareSavedRevision(baseline, result.data) === null) {
          uncertain("The update could not be confirmed because the returned revision is inconsistent. Check the saved question again.");
        } else {
          succeeded(intent.kind === "create" ? "Question created." : "Question updated.");
        }
      } else if (!result.ok && result.status === 400 && !recovery) {
        report("Please review the question and try again.");
      } else if (!result.ok && result.status === 404 && intent.kind === "edit") {
        setUnavailable(true);
        report("This question is no longer available.");
      } else if (!result.ok && result.status === 409 && intent.kind === "create") {
        setRecovery(intent);
        report("This creation request conflicts with an existing question. Inspect your saved questions before starting another creation.");
      } else uncertain();
    } catch {
      if (current()) {
        if (sent) uncertain();
        else report("The saved question could not be verified. Try checking again.");
      }
    } finally {
      if (current()) {
        operation.current = null;
        setPending(null);
      }
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (operation.current || locked || (mode === "edit" && !baseline)) return;
    const input = validate();
    if (!input) return;
    void execute(mode === "create" ? { kind: "create", input: { ...input, creation_request_id: requestId } } : { kind: "edit", input });
  }

  const fieldId = (field: keyof Values) => prefix + "-" + field;
  const errorText = (field: keyof Values) => errors[field] && <p id={fieldId(field)} className="mt-1 text-sm text-destructive">{errors[field]}</p>;
  const textareaClass = "mt-1 w-full resize-y rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";
  const contentReady = mode === "create" || Boolean(item);

  return (
    <Dialog open={open} onOpenChange={(value) => { if (!value) close(); }}>
      <DialogContent className="max-w-[1060px]" closeDisabled={Boolean(pending)} finalFocus={finalFocus}>
        <DialogHeader>
          <DialogTitle>{mode === "create" ? "New question" : "Edit question"}</DialogTitle>
          <DialogDescription>Multiple-choice question</DialogDescription>
        </DialogHeader>
        {!contentReady ? <>
          <DialogBody>{detailLoading ? <p role="status">Loading question…</p> : <p role="alert">{detailError}</p>}</DialogBody>
          <DialogFooter><Button variant="outline" onClick={close}>Cancel</Button>{onRetryDetail && <Button onClick={onRetryDetail}>Try again</Button>}</DialogFooter>
        </> : <form noValidate onSubmit={submit} className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <DialogBody className="min-h-0 flex-1">
            {message && <p ref={summary} tabIndex={-1} role="alert" className="mb-3 rounded-lg border border-border bg-muted/60 p-3">{message}</p>}
            {discard && <div className="mb-3 rounded-lg border border-border bg-muted/60 p-3" role="alert">
              <p className="font-semibold">{recovery ? "Leave without confirming the saved outcome?" : "Discard unsaved changes?"}</p>
              <p className="mt-1">{recovery ? "The earlier request may still complete. The mounted editor’s recovery state will be lost." : "Your edits in this dialog will be lost."}</p>
            </div>}
            {recovery?.kind === "edit" && recovery.observed && <details className="mb-3 rounded-lg border border-border p-3">
              <summary className="cursor-pointer font-semibold">Review current saved question</summary>
              <div className="mt-3"><BankDetailPreview item={recovery.observed} /></div>
            </details>}
            <fieldset disabled={locked} className="grid min-w-0 gap-5 min-[870px]:grid-cols-[minmax(0,1.85fr)_minmax(0,1fr)]">
              <legend className="sr-only">Question fields</legend>
              <div className="min-w-0 space-y-4">
                <div>
                  <Label htmlFor="question-bank-prompt">Question prompt</Label>
                  <textarea id="question-bank-prompt" value={values.prompt} onChange={(event) => change("prompt", event.target.value)}
                    aria-invalid={Boolean(errors.prompt)} aria-describedby={errors.prompt ? fieldId("prompt") : undefined} className={"min-h-24 " + textareaClass} />
                  {errorText("prompt")}
                </div>
                <fieldset aria-invalid={Boolean(errors.choices)} aria-describedby={errors.choices ? fieldId("choices") : undefined} className="min-w-0 rounded-lg border border-border p-3">
                  <legend className="px-1 font-semibold">Answer choices</legend>
                  <p className="mb-2 text-sm text-muted-foreground">{values.choices.some((choice) => choice.correct) ? "Select the correct answer." : "Select a replacement correct answer."}</p>
                  <div className="space-y-2">
                    {values.choices.map((choice, index) => <div key={choice.id} className="flex min-w-0 items-center gap-2">
                      <input type="radio" name="correct-choice" checked={choice.correct} aria-label={"Mark choice " + (index + 1) + " correct"}
                        onChange={() => change("choices", values.choices.map((entry) => ({ ...entry, correct: entry.id === choice.id })))}
                        className="size-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-ring" />
                      <Input ref={(node) => { if (node) choiceInputs.current.set(choice.id, node); else choiceInputs.current.delete(choice.id); }}
                        aria-label={"Choice " + (index + 1)} value={choice.text} className="min-w-0 flex-1"
                        onChange={(event) => change("choices", values.choices.map((entry) => entry.id === choice.id ? { ...entry, text: event.target.value } : entry))} />
                      <Button variant="ghost" size="icon" type="button" aria-label={"Remove choice " + (index + 1)} disabled={values.choices.length <= 2}
                        onClick={() => {
                          choiceFocus.current = (values.choices[index + 1] ?? values.choices[index - 1]).id;
                          change("choices", values.choices.filter((entry) => entry.id !== choice.id));
                        }}><Trash2 aria-hidden="true" /></Button>
                    </div>)}
                  </div>
                  {errorText("choices")}
                  <Button variant="outline" type="button" className="mt-2" onClick={() => {
                    const id = nextChoiceId.current++;
                    choiceFocus.current = id;
                    change("choices", [...values.choices, { id, text: "", correct: false }]);
                  }}><Plus aria-hidden="true" /> Add choice</Button>
                </fieldset>
                <div>
                  <Label htmlFor="question-bank-explanation">Explanation (optional)</Label>
                  <textarea id="question-bank-explanation" value={values.explanation} className={"min-h-20 " + textareaClass}
                    onChange={(event) => change("explanation", event.target.value)} />
                </div>
              </div>
              <div data-bank-academic className="min-w-0 space-y-3 rounded-lg border border-border bg-muted/20 p-3">
                <h3 className="font-semibold">Academic settings</h3>
                <div>
                  <Label htmlFor="question-bank-offering">Curriculum subject</Label>
                  <Select id="question-bank-offering" value={values.offering} onChange={(event) => selectOffering(event.target.value)}
                    aria-invalid={Boolean(errors.offering)} aria-describedby={errors.offering ? fieldId("offering") : undefined} className="mt-1">
                    <option value="">Choose grade and subject</option>
                    {values.offering && !offering && <option value={values.offering}>Saved curriculum subject unavailable</option>}
                    {offerings.filter((option) => option.is_active).map((option) => <option key={option.id} value={option.id}>{option.grade_level.name} · {option.subject.name} ({option.framework.code})</option>)}
                  </Select>
                  {availability === "loading" && <p className="mt-1 text-sm text-muted-foreground">Checking available subjects…</p>}
                  {(availability === "error" || (availability === "partial" && !offerings.length)) &&
                    <Button variant="outline" className="mt-1" type="button" onClick={onRetryOfferings}>Retry curriculum subjects</Button>}
                  {values.offering && !offering && <p className="mt-1 text-sm">Choose an active subject to save this question.</p>}
                  {errorText("offering")}
                </div>
                <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,5rem)] gap-2">
                  <div>
                    <Label htmlFor="question-bank-difficulty">Difficulty</Label>
                    <Select id="question-bank-difficulty" value={values.difficulty} className="mt-1"
                      onChange={(event) => change("difficulty", event.target.value as Values["difficulty"])}>
                      <option value="">Unspecified</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option>
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="question-bank-points">Points</Label>
                    <Input id="question-bank-points" type="number" min={1} max={100} value={values.points} className="mt-1"
                      aria-invalid={Boolean(errors.points)} aria-describedby={errors.points ? fieldId("points") : undefined} onChange={(event) => change("points", event.target.value)} />
                  </div>
                </div>
                {errorText("points")}
                <fieldset className="min-w-0" aria-invalid={Boolean(errors.skillIds)} aria-describedby={errors.skillIds ? fieldId("skillIds") : undefined}>
                  <legend className="font-semibold">Skills</legend>
                  {skillState === "idle" && <p className="mt-1 text-sm text-muted-foreground">Choose a curriculum subject first.</p>}
                  {skillState === "loading" && <p role="status" className="mt-1">Loading compatible skills…</p>}
                  {skillState === "error" && <div className="mt-1"><p role="alert">Compatible skills could not be loaded.</p>
                    <Button type="button" variant="outline" onClick={() => { setSkillState("loading"); setSkillVersion((version) => version + 1); }}>Retry skills</Button></div>}
                  {skillState === "loaded" && !skillOptions.length && <p className="mt-1 text-sm">No compatible skills are available for this curriculum subject.</p>}
                  {skillState === "loaded" && <div className="mt-1 grid gap-1">
                    {skillOptions.map((skill) => <label key={skill.id} className="flex min-h-9 items-start gap-2 rounded-md border border-border bg-background px-2 py-1.5 [overflow-wrap:anywhere]">
                      <input type="checkbox" className="mt-1 size-4 shrink-0 accent-primary" checked={values.skillIds.includes(skill.id)}
                        onChange={() => change("skillIds", values.skillIds.includes(skill.id) ? values.skillIds.filter((id) => id !== skill.id) : [...values.skillIds, skill.id])} />
                      {skill.name}
                    </label>)}
                  </div>}
                  {incompatible.length > 0 && <div className="mt-2 text-sm">
                    <p>Some saved skills are unavailable: {incompatible.map((id) => baseline?.skills.find((skill) => skill.id === id)?.name ?? id).join(" · ")}.</p>
                    <Button type="button" variant="outline" onClick={() => change("skillIds", values.skillIds.filter((id) => !incompatible.includes(id)))}>Remove unavailable skills</Button>
                  </div>}
                  {errorText("skillIds")}
                </fieldset>
              </div>
            </fieldset>
          </DialogBody>
          <DialogFooter>
            {discard ? <>
              <Button type="button" variant="outline" ref={keepEditing} onClick={cancelDiscard}>Keep editing</Button>
              <Button type="button" variant="destructive" onClick={() => onOpenChange(false)}>{recovery ? "Leave editor" : "Discard changes"}</Button>
            </> : <>
              <Button type="button" variant="outline" ref={cancelButton} disabled={Boolean(pending)} onClick={close}>Cancel</Button>
              {recovery?.kind === "create" && <Button type="button" disabled={Boolean(pending)} onClick={() => void execute(recovery)}>{pending ? "Saving…" : "Retry exact creation"}</Button>}
              {recovery?.kind === "edit" && !unavailable && (recovery.observed
                ? <Button type="button" onClick={() => {
                  setBaseline(recovery.observed!);
                  setRecovery(null);
                  report("Your edits were retained. Review them before saving against the version you just checked.");
                }}>Keep my edits for review</Button>
                : <Button type="button" disabled={Boolean(pending)} onClick={() => void execute(recovery, true)}>{pending ? "Checking…" : "Check saved question"}</Button>)}
              {!recovery && !unavailable && <Button type="submit" disabled={Boolean(pending) || skillState === "loading"}>{pending ? "Saving…" : mode === "create" ? "Create question" : "Save changes"}</Button>}
            </>}
          </DialogFooter>
        </form>}
      </DialogContent>
    </Dialog>
  );
}
