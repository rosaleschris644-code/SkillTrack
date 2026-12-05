import { ArrowRight } from "lucide-react";

import { questionTypeLabel } from "@/components/assessments/assessment-question-navigator";
import { buttonVariants } from "@/components/ui/button";
import type { AssessmentDetail, QuestionType } from "@/lib/assessments/types";

const questionTypes = [
  { type: "MCQ", color: "bg-sky-700 dark:bg-sky-400" },
  { type: "TRUE_FALSE", color: "bg-cyan-600 dark:bg-cyan-300" },
  { type: "SHORT_ANSWER", color: "bg-teal-600 dark:bg-teal-400" },
  { type: "ENUMERATION", color: "bg-indigo-600 dark:bg-indigo-400" },
  { type: "ESSAY", color: "bg-violet-600 dark:bg-violet-400" },
] as const satisfies readonly { type: QuestionType; color: string }[];

const answerReviewLabels = {
  IMMEDIATE: "Immediate after submission",
  AFTER_CLOSE: "After assessment closes",
  HIDDEN: "Hidden",
} as const;

export function AssessmentReviewOverview({
  assessment,
  savedTracking,
  deliveryUnverified = false,
}: {
  assessment: AssessmentDetail;
  savedTracking: boolean | null;
  deliveryUnverified?: boolean;
}) {
  const composition = questionTypes.map(({ type, color }) => {
    const questions = assessment.questions.filter((question) => question.question_type === type);
    return {
      type, color, count: questions.length,
      points: questions.reduce((sum, question) => sum + question.points, 0),
    };
  });
  const hasQuestions = assessment.questions.length > 0;
  const questionPoints = composition.reduce((sum, group) => sum + group.points, 0);
  const deliverySettings = [
    { label: "Time limit", value: assessment.duration_minutes === null ? "Untimed" : `${assessment.duration_minutes} min` },
    { label: "Question and choice order", value: assessment.randomize_delivery_order ? "Randomized" : "Saved order" },
    { label: "Result release", value: assessment.result_release_mode === "IMMEDIATE" ? "Show results immediately" : "Release results after closing" },
    { label: "Correct-answer review", value: answerReviewLabels[assessment.answer_review_policy ?? "AFTER_CLOSE"] },
    { label: "Page-leave tracking", value: savedTracking === null ? "Saved setting unavailable" : savedTracking ? "On" : "Off" },
  ];
  const editLink = buttonVariants({ variant: "ghost", size: "sm", className: "min-h-11 max-w-full text-primary" });

  return (
    <div className="grid min-w-0 content-start gap-4">
      <section aria-labelledby="assessment-composition-heading"
        className="min-w-0 rounded-xl border border-sky-200 bg-sky-50/80 p-4 sm:p-5 dark:border-sky-900/65 dark:bg-sky-950/35">
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <h3 id="assessment-composition-heading" className="text-base font-semibold">Saved question mix</h3>
          <a href="#assessment-editor-questions" className={editLink}>
            Open Questions <ArrowRight aria-hidden="true" />
          </a>
        </div>
        {hasQuestions ? (
          <div aria-hidden="true" className="mt-2 flex h-2 overflow-hidden rounded-full">
            {composition.filter(({ count }) => count > 0).map(({ type, count, color }) => (
              <span key={type} className={color} style={{ flexGrow: count }} />
            ))}
          </div>
        ) : <p className="mt-2 text-sm text-muted-foreground">This draft has no saved questions.</p>}
        <ul aria-label="Question composition" className="mt-3 divide-y divide-sky-200/80 text-sm dark:divide-sky-900/70">
          {composition.map(({ type, count, points, color }) => (
            <li key={type} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
              <span className="flex items-center gap-2">
                <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${color}`} />
                {questionTypeLabel[type]}
              </span>
              <span className="text-muted-foreground tabular-nums">
                {count} {count === 1 ? "question" : "questions"} · {points} {points === 1 ? "pt" : "pts"}
              </span>
            </li>
          ))}
        </ul>
        {questionPoints !== assessment.total_points ? (
          <p className="mt-2 text-sm text-muted-foreground">
            Saved assessment total <strong className="text-foreground">{assessment.total_points}</strong> points.
            The breakdown uses the points on each saved question.
          </p>
        ) : null}
      </section>

      <section aria-labelledby="assessment-delivery-heading" className="op-surface min-w-0 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <h3 id="assessment-delivery-heading" className="text-base font-semibold">
            {deliveryUnverified ? "Last confirmed delivery settings" : "Delivery settings"}
          </h3>
          <a href="#assessment-editor-details" className={editLink}>
            Open Details <ArrowRight aria-hidden="true" />
          </a>
        </div>
        <dl className="mt-1 divide-y divide-border text-sm">
          {deliverySettings.map(({ label, value }) => (
            <div key={label} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3 py-2">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="break-words font-medium">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
