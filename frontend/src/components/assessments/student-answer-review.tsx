"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { parseAnswerReview, type AnswerReview } from "@/lib/assessments/answer-review";

export function StudentAnswerReview({ assignmentId, submissionId }: { assignmentId: number; submissionId: number }) {
  return <Review key={`${assignmentId}:${submissionId}`} assignmentId={assignmentId} submissionId={submissionId} />;
}
function Review({ assignmentId, submissionId }: { assignmentId: number; submissionId: number }) {
  const [state, setState] = useState<"idle" | "loading" | "error" | AnswerReview>("idle");
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  async function load() {
    if (controller.current && !controller.current.signal.aborted && state === "loading") return;
    controller.current?.abort();
    const request = new AbortController(); controller.current = request;
    setState("loading");
    try {
      const response = await fetch(`/api/assessments/assigned/${assignmentId}/answer-review`, {
        method: "GET", credentials: "same-origin", cache: "no-store", signal: request.signal,
      });
      const data = response.ok ? parseAnswerReview(await response.json(), assignmentId) : null;
      if (!request.signal.aborted) setState(data && (!data.available || data.submission_id === submissionId) ? data : "error");
    } catch { if (!request.signal.aborted) setState("error"); }
  }
  return <section aria-label="Correct-answer review" className="mt-5 space-y-3 rounded-xl border border-border bg-card p-5">
    <h2 className="font-semibold">Correct-answer review</h2>
    <p className="text-sm text-muted-foreground">Availability depends on Teacher policy, result release, completed grading and remaining attempts.</p>
    {typeof state === "string" ? <>
      {state === "loading" ? <p role="status">Loading review…</p> : null}
      {state === "error" ? <p role="alert">Review could not be loaded. Refresh your result or try again.</p> : null}
      <Button type="button" variant="outline" disabled={state === "loading"} onClick={() => void load()}>View answer review</Button>
    </> : !state.available ? <p role="status">Correct-answer review is not currently available.</p> :
      <ol className="space-y-4">{state.questions.map((question) => <li key={question.question_id} className="space-y-2 border-t border-border pt-3 [overflow-wrap:anywhere]">
        <h3 className="font-semibold whitespace-pre-wrap">{question.prompt}</h3>
        <p>Your submitted answer: {question.submitted.filter(Boolean).join("; ") || "No answer"}</p>
        {question.correct.length ? <div>Correct / accepted answers:<ul className="list-inside list-disc">{question.correct.map((group, index) => <li key={index}>{group.join(" / ")}</li>)}</ul></div>
          : <p className="text-sm text-muted-foreground">No single answer key. See your finalized Teacher feedback.</p>}
      </li>)}</ol>}
  </section>;
}
