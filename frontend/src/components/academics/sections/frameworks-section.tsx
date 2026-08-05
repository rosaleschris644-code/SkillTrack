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
import { loadCurriculumFrameworkList } from "@/lib/academics/client";
import type { CurriculumFrameworkRecord } from "@/lib/academics/types";

export function FrameworksSection() {
  const [search, setSearch] = useState("");
  const [includeInactive, setIncludeInactive] = useState(false);

  const { state, reload } = useCurriculumList<CurriculumFrameworkRecord>(
    includeInactive ? "with-inactive" : "active-only",
    (signal) => loadCurriculumFrameworkList({ includeInactive }, signal),
    describeCurriculumListError,
  );

  const visible = useMemo(() => {
    if (state.status !== "loaded") return [];
    const term = search.trim().toLowerCase();
    if (!term) return state.data;
    return state.data.filter(
      (framework) =>
        framework.code.toLowerCase().includes(term) ||
        framework.name.toLowerCase().includes(term),
    );
  }, [search, state]);

  return (
    <section aria-labelledby="frameworks-heading" className="space-y-4">
      <h2 id="frameworks-heading" className="sr-only">
        Curriculum frameworks
      </h2>
      <CurriculumListToolbar
        idPrefix="frameworks"
        searchLabel="Search frameworks"
        searchPlaceholder="Search by code or name…"
        searchValue={search}
        onSearchChange={setSearch}
        includeInactive={includeInactive}
        onIncludeInactiveChange={setIncludeInactive}
        resultCount={state.status === "loaded" ? visible.length : null}
        resultNoun="framework"
      />

      {state.status === "loading" ? (
        <CurriculumListSkeleton label="Loading curriculum frameworks." />
      ) : state.status === "error" ? (
        <CurriculumListErrorState message={state.message} onRetry={reload} />
      ) : visible.length === 0 ? (
        <CurriculumListEmptyState
          title="No curriculum frameworks found."
          description={
            state.data.length === 0
              ? "No curriculum frameworks have been configured yet."
              : "No frameworks match your search."
          }
        />
      ) : (
        <ul className="space-y-2">
          {visible.map((framework) => (
            <li key={framework.id}>
              <Card className="rounded-xl border border-border p-0 shadow-none ring-0">
                <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-foreground">
                      {framework.name}
                    </p>
                    <p className="mt-0.5 font-mono text-sm text-muted-foreground">
                      {framework.code}
                    </p>
                  </div>
                  <CurriculumStatusBadge isActive={framework.is_active} />
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
