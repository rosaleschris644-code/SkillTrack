import { Badge } from "@/components/ui/badge";

export function CurriculumStatusBadge({ isActive }: { isActive: boolean }) {
  return (
    <Badge
      variant={isActive ? "default" : "outline"}
      className={
        isActive
          ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-200"
          : "border-border text-muted-foreground"
      }
    >
      {isActive ? "Active" : "Inactive"}
    </Badge>
  );
}
