import { Badge } from "@/components/ui/badge";

export function AssessmentStatusBadge() {
  return (
    <Badge
      data-assessment-status="DRAFT"
      variant="outline"
      className="border-sky-200 bg-sky-50 font-semibold text-sky-800"
    >
      Draft
    </Badge>
  );
}
