"use client";

import { Pencil, Plus } from "lucide-react";
import { useState } from "react";

import {
  CurriculumListEmptyState,
  CurriculumListErrorState,
  CurriculumListSkeleton,
} from "@/components/academics/curriculum-list-states";
import { CurriculumStatusBadge } from "@/components/academics/curriculum-status-badge";
import {
  CURRICULUM_PANEL_SURFACE,
} from "@/components/academics/curriculum-surfaces";
import {
  CurriculumPrimaryButton,
  MutationSuccessBanner,
  SKY_SECONDARY_ACTION_COLORS,
} from "@/components/academics/mutation-form-helpers";
import { TeachingClassFormDialog } from "@/components/academics/teaching-class-form-dialog";
import { useCurriculumList } from "@/components/academics/use-curriculum-list";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { loadTeachingClasses } from "@/lib/academics/client";
import type { TeachingClassRecord } from "@/lib/academics/types";
import { cn } from "@/lib/utils";

function describeTeachingClassListError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "School setup is available only to administrators.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not load Classes. Please try again.";
}

export function TeachingClassesSection() {
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingClass, setEditingClass] =
    useState<TeachingClassRecord | null>(null);
  const { state, reload } = useCurriculumList<TeachingClassRecord>(
    "teaching-classes",
    loadTeachingClasses,
    describeTeachingClassListError,
  );

  let content: React.ReactNode;
  if (state.status === "loading") {
    content = <CurriculumListSkeleton label="Loading Classes." />;
  } else if (state.status === "error") {
    content = (
      <CurriculumListErrorState message={state.message} onRetry={reload} />
    );
  } else if (state.data.length === 0) {
    content = (
      <CurriculumListEmptyState
        title="No Classes yet."
        description="Add the first Class by connecting an operational Section and active Subject."
      />
    );
  } else {
    content = (
      <ul className="divide-y divide-sky-100 dark:divide-sky-900/40">
        {state.data.map((teachingClass) => {
          const { section, subject } = teachingClass;
          return (
            <li key={teachingClass.id}>
              <article
                className={cn(
                  "py-4 sm:py-5",
                  teachingClass.is_active &&
                    "bg-emerald-50/40 dark:bg-emerald-950/10",
                )}
              >
                <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-foreground">
                        {subject.name}
                      </p>
                      <CurriculumStatusBadge
                        isActive={teachingClass.is_active}
                      />
                      {!subject.is_active ? (
                        <Badge variant="outline">Inactive Subject</Badge>
                      ) : null}
                    </div>
                    <dl className="mt-2 space-y-1 text-sm text-muted-foreground">
                      <div className="flex flex-wrap items-center gap-2">
                        <dt className="font-medium text-foreground">Section</dt>
                        <dd>{section.name}</dd>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <dt className="font-medium text-foreground">
                          Grade Level
                        </dt>
                        <dd>{section.grade_level.name}</dd>
                        {!section.grade_level.is_active ? (
                          <Badge variant="outline">Inactive Grade Level</Badge>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <dt className="font-medium text-foreground">
                          School Year
                        </dt>
                        <dd>{section.academic_year.name}</dd>
                        {!section.academic_year.is_active ? (
                          <Badge variant="outline">Historical School Year</Badge>
                        ) : null}
                      </div>
                    </dl>
                  </div>
                  <div
                    role="group"
                    aria-label={`Actions for ${subject.name} in ${section.name}`}
                    className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end"
                  >
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label={`Edit ${subject.name} — ${section.name}`}
                      onClick={() => setEditingClass(teachingClass)}
                      className={cn("min-h-10", SKY_SECONDARY_ACTION_COLORS)}
                    >
                      <Pencil aria-hidden="true" className="size-3.5" />
                      Edit
                    </Button>
                  </div>
                </div>
              </article>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <section
      aria-labelledby="classes-heading"
      className={cn("p-5 sm:p-6", CURRICULUM_PANEL_SURFACE)}
    >
      {successMessage ? (
        <MutationSuccessBanner message={successMessage} />
      ) : null}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2
            id="classes-heading"
            className="text-xl font-semibold text-foreground sm:text-2xl"
          >
            Classes
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
            Connect Sections with Subjects while preserving historical class
            records.
          </p>
        </div>
        <CurriculumPrimaryButton
          type="button"
          onClick={() => setCreateOpen(true)}
        >
          <Plus aria-hidden="true" className="size-4" />
          Add Class
        </CurriculumPrimaryButton>
      </div>

      <div className="mt-5">{content}</div>

      {createOpen ? (
        <TeachingClassFormDialog
          mode="create"
          open
          onOpenChange={setCreateOpen}
          onSaved={(record) => {
            setCreateOpen(false);
            reload();
            setSuccessMessage(
              `Class "${record.subject.name} — ${record.section.name}" created.`,
            );
          }}
        />
      ) : null}

      {editingClass ? (
        <TeachingClassFormDialog
          key={editingClass.id}
          mode="edit"
          open
          teachingClass={editingClass}
          onOpenChange={(open) => {
            if (!open) setEditingClass(null);
          }}
          onSaved={(record) => {
            setEditingClass(null);
            reload();
            setSuccessMessage(
              `Class "${record.subject.name} — ${record.section.name}" updated.`,
            );
          }}
        />
      ) : null}
    </section>
  );
}
