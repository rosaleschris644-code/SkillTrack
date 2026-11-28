"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";

/** The panel remains mounted; below the container breakpoint it starts closed. */
export function FilterDisclosure({ activeCount, children, label = "Filters and sort" }: {
  activeCount: number;
  children: ReactNode;
  label?: string;
}) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="min-w-0">
      <Button type="button" variant="outline" className="filter-disclosure-trigger h-auto min-h-control max-w-full whitespace-normal text-left pointer-coarse:min-h-touch"
        aria-controls={id} aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>
        <SlidersHorizontal aria-hidden="true" />
        {label}{activeCount > 0 ? ` (${activeCount} active)` : ""}
        <ChevronDown aria-hidden="true" className={expanded ? "rotate-180" : undefined} />
      </Button>
      <div id={id} className="filter-disclosure-panel" data-expanded={expanded ? "" : undefined}>
        {children}
      </div>
    </div>
  );
}
