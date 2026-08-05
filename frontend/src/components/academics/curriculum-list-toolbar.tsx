import { Search } from "lucide-react";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function CurriculumListToolbar({
  idPrefix,
  searchLabel,
  searchPlaceholder,
  searchValue,
  onSearchChange,
  includeInactive,
  onIncludeInactiveChange,
  resultCount,
  resultNoun,
  children,
}: {
  idPrefix: string;
  searchLabel: string;
  searchPlaceholder: string;
  searchValue: string;
  onSearchChange: (value: string) => void;
  includeInactive: boolean;
  onIncludeInactiveChange: (value: boolean) => void;
  resultCount: number | null;
  resultNoun: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
        <div className="min-w-0 flex-1 sm:min-w-56">
          <Label htmlFor={`${idPrefix}-search`}>{searchLabel}</Label>
          <div className="relative mt-1.5">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              id={`${idPrefix}-search`}
              type="search"
              value={searchValue}
              placeholder={searchPlaceholder}
              onChange={(event) => onSearchChange(event.target.value)}
              className="pl-8"
            />
          </div>
        </div>
        {children}
        <label
          htmlFor={`${idPrefix}-include-inactive`}
          className="flex h-8 items-center gap-2 text-sm font-medium text-foreground select-none"
        >
          <Checkbox
            id={`${idPrefix}-include-inactive`}
            checked={includeInactive}
            onCheckedChange={onIncludeInactiveChange}
          />
          Include inactive records
        </label>
      </div>
      <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
        {resultCount === null
          ? "Loading…"
          : `${resultCount} ${resultCount === 1 ? resultNoun : `${resultNoun}s`} shown`}
      </p>
    </div>
  );
}
