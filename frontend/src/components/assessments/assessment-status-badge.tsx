import { Badge } from "@/components/ui/badge";

export function AssessmentStatusBadge() {
  return (
    <Badge
      data-assessment-status="DRAFT"
      variant="outline"
      className="border-sky-200 bg-sky-50 font-semibold text-sky-800 dark:border-sky-800/60 dark:bg-sky-950/40 dark:text-sky-300"
    >
      Draft
    </Badge>
  );
}
