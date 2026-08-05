import { Badge } from "@/components/ui/badge";

export function CurriculumStatusBadge({ isActive }: { isActive: boolean }) {
  return (
    <Badge
      variant={isActive ? "default" : "outline"}
      className={
        isActive
          ? "bg-emerald-100 text-emerald-900"
          : "border-slate-300 text-slate-600"
      }
    >
      {isActive ? "Active" : "Inactive"}
    </Badge>
  );
}
