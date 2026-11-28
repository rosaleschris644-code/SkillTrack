import { Badge } from "@/components/ui/badge";

export function CurriculumStatusBadge({ isActive }: { isActive: boolean }) {
  return (
    <Badge
      variant="outline"
      className={
        isActive
          ? "border-transparent bg-success-surface text-success"
          : "border-transparent bg-neutral-surface text-neutral-foreground"
      }
    >
      {isActive ? "Active" : "Inactive"}
    </Badge>
  );
}
