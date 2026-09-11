"use client";

import { ArrowLeft, CalendarRange, Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import {
  CurriculumListEmptyState,
  CurriculumListErrorState,
  CurriculumListSkeleton,
} from "@/components/academics/curriculum-list-states";
import { CurriculumStatusBadge } from "@/components/academics/curriculum-status-badge";
import {
  CURRICULUM_PANEL_SURFACE,
  CURRICULUM_RECORD_SURFACE,
} from "@/components/academics/curriculum-surfaces";
import {
  CurriculumPrimaryButton,
  EMERALD_POSITIVE_ACTION_COLORS,
  MutationSuccessBanner,
  SKY_SECONDARY_ACTION_COLORS,
} from "@/components/academics/mutation-form-helpers";
import { SchoolYearActivateDialog } from "@/components/academics/school-year-activate-dialog";
import { SchoolYearFormDialog } from "@/components/academics/school-year-form-dialog";
import { useCurriculumList } from "@/components/academics/use-curriculum-list";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { loadAcademicYearList } from "@/lib/academics/client";
import type { AcademicYearRecord } from "@/lib/academics/types";
import { cn } from "@/lib/utils";

const SCHOOL_DATE_FORMATTER = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeZone: "UTC",
});

function describeSchoolYearListError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "School setup is available only to administrators.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not load School Years. Please try again.";
}

function formatSchoolDate(value: string): string {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.valueOf())) return "Date unavailable";
  return SCHOOL_DATE_FORMATTER.format(parsed);
}

export function SchoolYearsPage() {
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<AcademicYearRecord | null>(
    null,
  );
  const [activationRecord, setActivationRecord] =
    useState<AcademicYearRecord | null>(null);

  const { state, reload } = useCurriculumList<AcademicYearRecord>(
    "school-years",
    loadAcademicYearList,
    describeSchoolYearListError,
  );

  let content: React.ReactNode;
  if (state.status === "loading") {
    content = <CurriculumListSkeleton label="Loading School Years." />;
  } else if (state.status === "error") {
    content = (
      <CurriculumListErrorState message={state.message} onRetry={reload} />
    );
  } else if (state.data.length === 0) {
    content = (
      <CurriculumListEmptyState
        title="No School Years yet."
        description="Add the first School Year to define its name and dates. It will remain inactive until you activate it."
      />
    );
  } else {
    content = (
      <ul className="space-y-3">
        {state.data.map((academicYear) => (
          <li key={academicYear.id}>
            <Card
              className={cn(
                "p-0",
                CURRICULUM_RECORD_SURFACE,
                academicYear.is_active &&
                  "border-emerald-200 ring-1 ring-emerald-100 dark:border-emerald-900/60 dark:ring-emerald-900/30",
              )}
            >
              <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-foreground">
                      {academicYear.name}
                    </p>
                    <CurriculumStatusBadge isActive={academicYear.is_active} />
                    {academicYear.is_active ? (
                      <Badge className="bg-sky-100 text-sky-900 dark:bg-sky-900/40 dark:text-sky-200">
                        Current School Year
                      </Badge>
                    ) : null}
                  </div>
                  <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted-foreground">
                    <div className="flex gap-1.5">
                      <dt className="font-medium text-foreground">Starts</dt>
                      <dd>{formatSchoolDate(academicYear.starts_on)}</dd>
                    </div>
                    <div className="flex gap-1.5">
                      <dt className="font-medium text-foreground">Ends</dt>
                      <dd>{formatSchoolDate(academicYear.ends_on)}</dd>
                    </div>
                  </dl>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label={`Edit ${academicYear.name}`}
                    onClick={() => setEditingRecord(academicYear)}
                    className={SKY_SECONDARY_ACTION_COLORS}
                  >
                    <Pencil aria-hidden="true" className="size-3.5" />
                    Edit
                  </Button>
                  {!academicYear.is_active ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label={`Activate ${academicYear.name}`}
                      onClick={() => setActivationRecord(academicYear)}
                      className={EMERALD_POSITIVE_ACTION_COLORS}
                    >
                      Activate
                    </Button>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div data-school-setup-page>
      <Link
        href="/workspace"
        className="inline-flex min-h-11 items-center gap-2 rounded-xl px-2 text-sm font-semibold text-sky-900 outline-none transition hover:bg-white focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:text-sky-200 dark:hover:bg-sky-500/10"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Back to workspace
      </Link>

      <section className="mt-2 overflow-hidden rounded-[2rem] border border-white/90 bg-card px-6 py-7 shadow-[0_28px_70px_-42px_rgba(8,47,73,0.45)] sm:px-8 sm:py-9 dark:border-border dark:shadow-none">
        <div className="max-w-3xl">
          <Badge
            variant="outline"
            className="border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/60 dark:bg-sky-950/40 dark:text-sky-300"
          >
            <CalendarRange aria-hidden="true" className="size-3" />
            School structure
          </Badge>
          <h1 className="mt-4 text-3xl font-semibold tracking-[-0.035em] text-foreground sm:text-4xl">
            School Setup
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
            Manage the School Years that organize your school&apos;s academic
            calendar.
          </p>
        </div>
      </section>

      <section
        aria-labelledby="school-years-heading"
        className={cn("mt-6 p-5 sm:p-6", CURRICULUM_PANEL_SURFACE)}
      >
        {successMessage ? (
          <MutationSuccessBanner message={successMessage} />
        ) : null}

        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2
              id="school-years-heading"
              className="text-xl font-semibold text-foreground sm:text-2xl"
            >
              School Years
            </h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
              Define each School Year&apos;s dates, then explicitly activate the
              one that should be current.
            </p>
          </div>
          <CurriculumPrimaryButton
            type="button"
            onClick={() => setCreateOpen(true)}
          >
            <Plus aria-hidden="true" className="size-4" />
            Add School Year
          </CurriculumPrimaryButton>
        </div>

        <div className="mt-5">{content}</div>
      </section>

      <SchoolYearFormDialog
        mode="create"
        open={createOpen}
        onOpenChange={setCreateOpen}
        onSaved={(record) => {
          reload();
          setSuccessMessage(
            `School Year "${record.name}" created. Activate it when it should become current.`,
          );
        }}
      />

      {editingRecord ? (
        <SchoolYearFormDialog
          key={editingRecord.id}
          mode="edit"
          open={Boolean(editingRecord)}
          onOpenChange={(open) => {
            if (!open) setEditingRecord(null);
          }}
          academicYear={editingRecord}
          onSaved={(record) => {
            setEditingRecord(null);
            reload();
            setSuccessMessage(`School Year "${record.name}" updated.`);
          }}
        />
      ) : null}

      {activationRecord ? (
        <SchoolYearActivateDialog
          key={activationRecord.id}
          open={Boolean(activationRecord)}
          onOpenChange={(open) => {
            if (!open) setActivationRecord(null);
          }}
          academicYear={activationRecord}
          onActivated={(record) => {
            setActivationRecord(null);
            reload();
            setSuccessMessage(
              `School Year "${record.name}" is now current.`,
            );
          }}
        />
      ) : null}
    </div>
  );
}
