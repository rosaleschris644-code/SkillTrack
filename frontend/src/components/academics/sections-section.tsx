"use client";

import { Pencil, Plus } from "lucide-react";
import { useState } from "react";

import {
  CurriculumListEmptyState,
  CurriculumListErrorState,
  CurriculumListSkeleton,
} from "@/components/academics/curriculum-list-states";
import {
  CURRICULUM_PANEL_SURFACE,
  CURRICULUM_RECORD_SURFACE,
} from "@/components/academics/curriculum-surfaces";
import {
  CurriculumPrimaryButton,
  MutationSuccessBanner,
  SKY_SECONDARY_ACTION_COLORS,
} from "@/components/academics/mutation-form-helpers";
import { SectionFormDialog } from "@/components/academics/section-form-dialog";
import { useCurriculumList } from "@/components/academics/use-curriculum-list";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { loadSections } from "@/lib/academics/client";
import type { SectionRecord } from "@/lib/academics/types";
import { cn } from "@/lib/utils";

function describeSectionListError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "School setup is available only to administrators.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not load Sections. Please try again.";
}

export function SectionsSection() {
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingSection, setEditingSection] = useState<SectionRecord | null>(
    null,
  );
  const { state, reload } = useCurriculumList<SectionRecord>(
    "sections",
    loadSections,
    describeSectionListError,
  );

  let content: React.ReactNode;
  if (state.status === "loading") {
    content = <CurriculumListSkeleton label="Loading Sections." />;
  } else if (state.status === "error") {
    content = (
      <CurriculumListErrorState message={state.message} onRetry={reload} />
    );
  } else if (state.data.length === 0) {
    content = (
      <CurriculumListEmptyState
        title="No Sections yet."
        description="Add the first Section and connect it to a School Year and Grade Level."
      />
    );
  } else {
    content = (
      <ul className="grid gap-3 lg:grid-cols-2">
        {state.data.map((section) => (
          <li key={section.id}>
            <Card className={cn("h-full p-0", CURRICULUM_RECORD_SURFACE)}>
              <CardContent className="flex h-full flex-col gap-4 p-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <p className="font-semibold text-foreground">{section.name}</p>
                  <dl className="mt-2 space-y-1 text-sm text-muted-foreground">
                    <div className="flex flex-wrap items-center gap-2">
                      <dt className="font-medium text-foreground">Grade Level</dt>
                      <dd>{section.grade_level.name}</dd>
                      {!section.grade_level.is_active ? (
                        <Badge variant="outline">Inactive Grade Level</Badge>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <dt className="font-medium text-foreground">School Year</dt>
                      <dd>{section.academic_year.name}</dd>
                      {!section.academic_year.is_active ? (
                        <Badge variant="outline">Historical School Year</Badge>
                      ) : null}
                    </div>
                  </dl>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label={`Edit ${section.name}`}
                  onClick={() => setEditingSection(section)}
                  className={cn("shrink-0", SKY_SECONDARY_ACTION_COLORS)}
                >
                  <Pencil aria-hidden="true" className="size-3.5" />
                  Edit
                </Button>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section
      aria-labelledby="sections-heading"
      className={cn("p-5 sm:p-6", CURRICULUM_PANEL_SURFACE)}
    >
      {successMessage ? (
        <MutationSuccessBanner message={successMessage} />
      ) : null}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2
            id="sections-heading"
            className="text-xl font-semibold text-foreground sm:text-2xl"
          >
            Sections
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
            Organize learners by School Year and Grade Level without changing
            historical records.
          </p>
        </div>
        <CurriculumPrimaryButton
          type="button"
          onClick={() => setCreateOpen(true)}
        >
          <Plus aria-hidden="true" className="size-4" />
          Add Section
        </CurriculumPrimaryButton>
      </div>

      <div className="mt-5">{content}</div>

      {createOpen ? (
        <SectionFormDialog
          mode="create"
          open
          onOpenChange={setCreateOpen}
          onSaved={(record) => {
            setCreateOpen(false);
            reload();
            setSuccessMessage(`Section "${record.name}" created.`);
          }}
        />
      ) : null}

      {editingSection ? (
        <SectionFormDialog
          key={editingSection.id}
          mode="edit"
          open
          section={editingSection}
          onOpenChange={(open) => {
            if (!open) setEditingSection(null);
          }}
          onSaved={(record) => {
            setEditingSection(null);
            reload();
            setSuccessMessage(`Section "${record.name}" updated.`);
          }}
        />
      ) : null}
    </section>
  );
}
