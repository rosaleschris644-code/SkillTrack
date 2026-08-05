"use client";

import { useMemo, useState } from "react";

import { CurriculumListToolbar } from "@/components/academics/curriculum-list-toolbar";
import {
  CurriculumListEmptyState,
  CurriculumListErrorState,
  CurriculumListSkeleton,
} from "@/components/academics/curriculum-list-states";
import { CurriculumStatusBadge } from "@/components/academics/curriculum-status-badge";
import {
  describeCurriculumListError,
  useCurriculumList,
} from "@/components/academics/use-curriculum-list";
import { Card, CardContent } from "@/components/ui/card";
import { loadGradeLevelList } from "@/lib/academics/client";
import type { GradeLevelRecord } from "@/lib/academics/types";

export function GradeLevelsSection() {
  const [search, setSearch] = useState("");
  const [includeInactive, setIncludeInactive] = useState(false);

  const { state, reload } = useCurriculumList<GradeLevelRecord>(
    includeInactive ? "with-inactive" : "active-only",
    (signal) => loadGradeLevelList({ includeInactive }, signal),
    describeCurriculumListError,
  );

  const visible = useMemo(() => {
    if (state.status !== "loaded") return [];
    const term = search.trim().toLowerCase();
    if (!term) return state.data;
    return state.data.filter((grade) =>
      grade.name.toLowerCase().includes(term),
    );
  }, [search, state]);

  return (
    <section aria-labelledby="grade-levels-heading" className="space-y-4">
      <h2 id="grade-levels-heading" className="sr-only">
        Grade levels
      </h2>
      <CurriculumListToolbar
        idPrefix="grade-levels"
        searchLabel="Search grade levels"
        searchPlaceholder="Search by name…"
        searchValue={search}
        onSearchChange={setSearch}
        includeInactive={includeInactive}
        onIncludeInactiveChange={setIncludeInactive}
        resultCount={state.status === "loaded" ? visible.length : null}
        resultNoun="grade level"
      />

      {state.status === "loading" ? (
        <CurriculumListSkeleton label="Loading grade levels." />
      ) : state.status === "error" ? (
        <CurriculumListErrorState message={state.message} onRetry={reload} />
      ) : visible.length === 0 ? (
        <CurriculumListEmptyState
          title="No grade levels found."
          description={
            state.data.length === 0
              ? "No grade levels have been configured yet."
              : "No grade levels match your search."
          }
        />
      ) : (
        <ul className="space-y-2">
          {visible.map((grade) => (
            <li key={grade.id}>
              <Card className="rounded-xl border border-border p-0 shadow-none ring-0">
                <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-foreground">
                      {grade.name}
                    </p>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      Position {grade.position}
                    </p>
                  </div>
                  <CurriculumStatusBadge isActive={grade.is_active} />
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
