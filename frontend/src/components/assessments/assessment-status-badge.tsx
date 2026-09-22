import { Badge } from "@/components/ui/badge";
import type { AssessmentStatus } from "@/lib/assessments/types";

const STATUS_LABELS: Record<AssessmentStatus, string> = {
  DRAFT: "Draft",
  FOR_REVIEW: "For review",
  APPROVED: "Approved",
  PUBLISHED: "Published",
  CLOSED: "Closed",
  ARCHIVED: "Archived",
};

const STATUS_STYLES: Record<AssessmentStatus, string> = {
  DRAFT:
    "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/60 dark:bg-sky-950/40 dark:text-sky-300",
  FOR_REVIEW:
    "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200",
  APPROVED:
    "border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-900/50 dark:bg-indigo-950/40 dark:text-indigo-200",
  PUBLISHED:
    "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200",
  CLOSED:
    "border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-200",
  ARCHIVED:
    "border-slate-300 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-950/40 dark:text-slate-300",
};

export function AssessmentStatusBadge({ status }: { status: AssessmentStatus }) {
  return (
    <Badge
      data-assessment-status={status}
      variant="outline"
      className={`font-semibold ${STATUS_STYLES[status]}`}
    >
      {STATUS_LABELS[status]}
    </Badge>
  );
}
