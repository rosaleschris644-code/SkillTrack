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
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { loadSubjectList } from "@/lib/academics/client";
import type { SubjectRecord } from "@/lib/academics/types";

export function SubjectsSection() {
  const [search, setSearch] = useState("");
  const [includeInactive, setIncludeInactive] = useState(false);

  const { state, reload } = useCurriculumList<SubjectRecord>(
    includeInactive ? "with-inactive" : "active-only",
    (signal) => loadSubjectList({ includeInactive }, signal),
    describeCurriculumListError,
  );

  const visible = useMemo(() => {
    if (state.status !== "loaded") return [];
    const term = search.trim().toLowerCase();
    if (!term) return state.data;
    return state.data.filter(
      (subject) =>
        subject.name.toLowerCase().includes(term) ||
        (subject.parent_subject_name ?? "").toLowerCase().includes(term),
    );
  }, [search, state]);

  return (
    <section aria-labelledby="subjects-heading" className="space-y-4">
      <h2 id="subjects-heading" className="sr-only">
        Subjects
      </h2>
      <CurriculumListToolbar
        idPrefix="subjects"
        searchLabel="Search subjects"
        searchPlaceholder="Search by subject or parent name…"
        searchValue={search}
        onSearchChange={setSearch}
        includeInactive={includeInactive}
        onIncludeInactiveChange={setIncludeInactive}
        resultCount={state.status === "loaded" ? visible.length : null}
        resultNoun="subject"
      />

      {state.status === "loading" ? (
        <CurriculumListSkeleton label="Loading subjects." />
      ) : state.status === "error" ? (
        <CurriculumListErrorState message={state.message} onRetry={reload} />
      ) : visible.length === 0 ? (
        <CurriculumListEmptyState
          title="No subjects found."
          description={
            state.data.length === 0
              ? "No subjects have been configured yet."
              : "No subjects match your search."
          }
        />
      ) : (
        <ul className="space-y-2">
          {visible.map((subject) => (
            <li key={subject.id}>
              <Card className="rounded-xl border border-border p-0 shadow-none ring-0">
                <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate font-semibold text-foreground">
                        {subject.name}
                      </p>
                      <Badge variant="outline" className="shrink-0">
                        {subject.parent_subject === null ? "Root" : "Component"}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      Parent:{" "}
                      {subject.parent_subject_name ?? (
                        <span className="italic">None</span>
                      )}
                    </p>
                  </div>
                  <CurriculumStatusBadge isActive={subject.is_active} />
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
