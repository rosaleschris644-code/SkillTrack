"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { QuestionRecord, QuestionType } from "@/lib/assessments/types";

export const questionTypeLabel: Record<QuestionType, string> = {
  MCQ: "Multiple choice",
  TRUE_FALSE: "True / False",
  SHORT_ANSWER: "Short Answer",
  ENUMERATION: "Enumeration",
  ESSAY: "Essay",
};

export function AssessmentQuestionNavigator({
  questions, selectedId, issues, disabled, onSelect,
}: {
  questions: QuestionRecord[];
  selectedId: number | null;
  issues: ReadonlySet<number>;
  disabled: boolean;
  onSelect: (id: number) => void;
}) {
  const index = questions.findIndex((question) => question.id === selectedId);
  const previous = questions[index - 1];
  const next = index < 0 ? undefined : questions[index + 1];
  return (
    <nav aria-label="Question navigator" className="min-w-0">
      <div className="hidden rounded-xl border border-border bg-muted/30 p-2 lg:block">
        <p className="px-2 py-2 text-sm font-semibold">Saved questions <span className="text-muted-foreground">({questions.length})</span></p>
        <ol className="max-h-[min(65vh,40rem)] space-y-1 overflow-y-auto overscroll-contain pr-1">
          {questions.map((question) => (
            <li key={question.id}>
              <button type="button" aria-current={question.id === selectedId ? "true" : undefined}
                disabled={disabled} onClick={() => onSelect(question.id)}
                className={cn(
                  "w-full min-h-11 rounded-lg border border-transparent px-2 py-2 text-left text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60",
                  question.id === selectedId && "border-primary/45 bg-primary/10",
                )}>
                <span className="flex flex-wrap items-baseline justify-between gap-x-2">
                  <span className="font-semibold">Question {question.position}</span>
                  <span className="text-xs text-muted-foreground">{question.points} {question.points === 1 ? "pt" : "pts"}</span>
                </span>
                <span className="block truncate text-xs text-muted-foreground">{question.prompt}</span>
                <span className="text-xs text-muted-foreground">{questionTypeLabel[question.question_type]}</span>
                {issues.has(question.id) ? <span className="ml-2 text-xs font-medium text-destructive">Needs attention</span> : null}
              </button>
            </li>
          ))}
        </ol>
      </div>
      <div className="space-y-2 lg:hidden">
        <label htmlFor="assessment-question-jump" className="block text-sm font-medium">Jump to question</label>
        <select id="assessment-question-jump" value={selectedId ?? ""} disabled={disabled}
          onChange={(event) => onSelect(Number(event.target.value))}
          className="min-h-11 w-full min-w-0 truncate rounded-lg border border-input bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {index < 0 ? <option value="" disabled>Choose a saved question</option> : null}
          {questions.map((question) => (
            <option key={question.id} value={question.id}>
              {question.position}. {questionTypeLabel[question.question_type]} · {question.points} pts{issues.has(question.id) ? " · Needs attention" : ""}
            </option>
          ))}
        </select>
      </div>
      {index >= 0 ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <Button type="button" variant="outline" size="sm" className="min-h-11" disabled={disabled || !previous}
            onClick={() => previous && onSelect(previous.id)}>
            <ChevronLeft aria-hidden="true" /> Previous
          </Button>
          <span className="text-xs text-muted-foreground" role="status">{index + 1} of {questions.length}</span>
          <Button type="button" variant="outline" size="sm" className="min-h-11" disabled={disabled || !next}
            onClick={() => next && onSelect(next.id)}>
            Next <ChevronRight aria-hidden="true" />
          </Button>
        </div>
      ) : null}
    </nav>
  );
}
