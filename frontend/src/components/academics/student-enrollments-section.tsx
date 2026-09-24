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
} from "@/components/academics/curriculum-surfaces";
import {
  CurriculumPrimaryButton,
  MutationSuccessBanner,
  SKY_SECONDARY_ACTION_COLORS,
} from "@/components/academics/mutation-form-helpers";
import { StudentEnrollmentFormDialog } from "@/components/academics/student-enrollment-form-dialog";
import { useCurriculumList } from "@/components/academics/use-curriculum-list";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { loadSections, loadStudentEnrollments } from "@/lib/academics/client";
import type { SectionRecord, StudentEnrollmentRecord } from "@/lib/academics/types";
import { cn } from "@/lib/utils";

const DATE_FORMATTER = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeZone: "UTC",
});

const STATUS_LABELS = { UPCOMING: "Upcoming", CURRENT: "Current", ENDED: "Ended" } as const;

function formatDate(value: string): string {
  return DATE_FORMATTER.format(new Date(`${value}T00:00:00.000Z`));
}

function displayName(enrollment: StudentEnrollmentRecord): string {
  const { student } = enrollment;
  return [student.first_name, student.last_name].filter(Boolean).join(" ") || student.username;
}

function isHistoricalSection(section: SectionRecord): boolean {
  return !section.academic_year.is_active || !section.grade_level.is_active;
}

function sectionLabel(section: SectionRecord): string {
  return `${section.name} — ${section.grade_level.name} — ${section.academic_year.name}`;
}

function describeRosterError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "School setup is available only to administrators.";
  if (status === 503) return "SkillTrack is temporarily unavailable. Please try again.";
  return "We could not load the Student Roster. Please try again.";
}

function describeSectionLookupError(status: number): string {
  if (status === 503) return "Section choices are temporarily unavailable. Try again.";
  return "We could not load Section filter choices. Try again.";
}

export function StudentEnrollmentsSection() {
  const [sectionFilter, setSectionFilter] = useState("");
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingEnrollment, setEditingEnrollment] = useState<StudentEnrollmentRecord | null>(null);

  const { state, reload } = useCurriculumList<StudentEnrollmentRecord>(
    `student-enrollments:${sectionFilter}`,
    (signal) => loadStudentEnrollments(sectionFilter ? { sectionId: Number(sectionFilter) } : {}, signal),
    describeRosterError,
  );
  const { state: sectionState, reload: retrySections } = useCurriculumList<SectionRecord>(
    "student-enrollment-filter-sections",
    loadSections,
    describeSectionLookupError,
  );

  let content: React.ReactNode;
  if (state.status === "loading") {
    content = <CurriculumListSkeleton label="Loading Student Roster." />;
  } else if (state.status === "error") {
    content = <CurriculumListErrorState message={state.message} onRetry={reload} />;
  } else if (state.data.length === 0) {
    content = (
      <CurriculumListEmptyState
        title={sectionFilter ? "No enrollments found for this Section." : "No students enrolled yet."}
        description={sectionFilter ? "No enrollment records match the selected Section." : "Enroll the first Student to begin the roster."}
      />
    );
  } else {
    content = (
      <ul className="divide-y divide-sky-100 dark:divide-sky-900/40">
        {state.data.map((enrollment) => {
          const { section, student } = enrollment;
          const name = displayName(enrollment);
          return (
            <li key={enrollment.id}>
              <article className="flex flex-col gap-3 py-4 sm:py-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-5">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-foreground">{name}</p>
                        <Badge variant="secondary">{STATUS_LABELS[enrollment.status]}</Badge>
                        {!student.is_active ? <Badge variant="outline">Inactive Student</Badge> : null}
                        {isHistoricalSection(section) ? <Badge variant="outline">Historical Section</Badge> : null}
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">@{student.username}</p>
                    </div>
                    <div
                      role="group"
                      aria-label={`Actions for ${name}`}
                      className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end"
                    >
                      <Button type="button" variant="outline" size="sm" aria-label={`Edit enrollment for ${name}`} onClick={() => setEditingEnrollment(enrollment)} className={cn("min-h-10", SKY_SECONDARY_ACTION_COLORS)}>
                        <Pencil aria-hidden="true" className="size-3.5" />
                        Edit
                      </Button>
                    </div>
                  </div>
                  <dl className="grid gap-x-5 gap-y-2 text-sm text-muted-foreground sm:grid-cols-2">
                    <div><dt className="font-medium text-foreground">Section</dt><dd>{section.name}</dd></div>
                    <div><dt className="font-medium text-foreground">Grade Level</dt><dd>{section.grade_level.name}</dd></div>
                    <div><dt className="font-medium text-foreground">School Year</dt><dd>{section.academic_year.name}</dd></div>
                    <div><dt className="font-medium text-foreground">Start date</dt><dd>{formatDate(enrollment.start_date)}</dd></div>
                    <div className="sm:col-span-2"><dt className="font-medium text-foreground">End date</dt><dd>{enrollment.end_date ? formatDate(enrollment.end_date) : `Through School Year end (${formatDate(enrollment.effective_end_date)})`}</dd></div>
                  </dl>
              </article>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <section aria-labelledby="student-roster-heading" className={cn("p-5 sm:p-6", CURRICULUM_PANEL_SURFACE)}>
      {successMessage ? <MutationSuccessBanner message={successMessage} /> : null}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 id="student-roster-heading" className="text-xl font-semibold text-foreground sm:text-2xl">Student Roster</h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">Enroll Students into Sections while preserving transfer and enrollment history.</p>
        </div>
        <CurriculumPrimaryButton type="button" onClick={() => setCreateOpen(true)}>
          <Plus aria-hidden="true" className="size-4" />
          Enroll student
        </CurriculumPrimaryButton>
      </div>

      <div className="mt-5 max-w-sm">
        <Label htmlFor="student-roster-section-filter">Section</Label>
        {sectionState.status === "error" ? (
          <div className="mt-1.5"><CurriculumListErrorState message={sectionState.message} onRetry={retrySections} /></div>
        ) : (
          <Select id="student-roster-section-filter" value={sectionFilter} disabled={sectionState.status === "loading"} onChange={(event) => setSectionFilter(event.target.value)} className="mt-1.5 h-10 rounded-xl px-3">
            <option value="">All Sections</option>
            {sectionState.status === "loaded" ? sectionState.data.map((section) => <option key={section.id} value={section.id}>{sectionLabel(section)}{isHistoricalSection(section) ? " — Historical" : ""}</option>) : null}
          </Select>
        )}
      </div>

      <div className="mt-5">{content}</div>

      {createOpen ? (
        <StudentEnrollmentFormDialog mode="create" open onOpenChange={setCreateOpen} onSaved={() => { setCreateOpen(false); reload(); setSuccessMessage("Student enrolled successfully."); }} />
      ) : null}
      {editingEnrollment ? (
        <StudentEnrollmentFormDialog key={editingEnrollment.id} mode="edit" open enrollment={editingEnrollment} onOpenChange={(next) => { if (!next) setEditingEnrollment(null); }} onSaved={() => { setEditingEnrollment(null); reload(); setSuccessMessage("Enrollment updated successfully."); }} />
      ) : null}
    </section>
  );
}
