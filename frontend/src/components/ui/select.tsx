import * as React from "react"
import { ChevronDownIcon } from "lucide-react"

import { cn } from "@/lib/utils"

/**
 * A thin, native <select> wrapper — deliberately not the full Base UI Select
 * primitive. Native <select> gives correct keyboard, screen-reader, and
 * mobile behavior for free for a bounded filter-dropdown use case, with far
 * less implementation surface than wiring up a floating popup/listbox.
 */
function Select({
  className,
  children,
  ...props
}: React.ComponentProps<"select">) {
  return (
    <div className="relative min-w-0">
      <select
        data-slot="select"
        className={cn(
          "min-h-control w-full min-w-0 appearance-none rounded-control border border-input bg-control px-3 py-1 pr-9 text-base leading-5 text-foreground transition-colors motion-reduce:transition-none outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background pointer-coarse:min-h-touch disabled:cursor-not-allowed disabled:bg-disabled-surface disabled:text-disabled-foreground aria-invalid:border-destructive md:pointer-fine:text-sm",
          className
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDownIcon
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
      />
    </div>
  )
}

export { Select }
