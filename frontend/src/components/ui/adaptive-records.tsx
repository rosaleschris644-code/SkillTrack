import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

/** One DOM for the table and compact records, including all action buttons. */
export function AdaptiveRecords({
  children,
  label,
  density = "standard",
  embedded = false,
}: {
  children: ReactNode;
  label: string;
  density?: "standard" | "wide";
  embedded?: boolean;
}) {
  return (
    <div role="region" aria-label={label} className={cn("adaptive-records max-w-full", !embedded && "op-surface")}>
      <table role="table" data-record-density={density} className="w-full table-fixed text-left text-sm leading-5">
        {children}
      </table>
    </div>
  );
}

export function RecordField({ label, span, className, children, ...props }: ComponentProps<"td"> & {
  label?: string;
  span?: "full";
}) {
  return (
    <td {...props} role="cell" data-record-span={span} className={cn("break-words align-top [overflow-wrap:anywhere]", className)}>
      {label ? <span className="record-field-label">{label}</span> : null}
      {children}
    </td>
  );
}
