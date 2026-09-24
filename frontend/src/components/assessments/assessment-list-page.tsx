"use client";

import { ClipboardList, FilePlus2 } from "lucide-react";
import Link from "next/link";

import { AssessmentList } from "@/components/assessments/assessment-list";
import { AssessmentPageShell } from "@/components/assessments/assessment-page-shell";

export function AssessmentListPage() {
  return (
    <AssessmentPageShell
      eyebrow="Assessment authoring"
      title="Assessments"
      description="Create, assign, and review assessments."
      backHref="/workspace"
      backLabel="Back to dashboard"
      compactHeader
      action={
        <div className="flex w-full flex-col gap-1 sm:w-auto sm:items-end">
          <Link
            id="assessment-list-primary-create"
            href="/workspace/assessments/new"
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-sky-900 px-5 text-sm font-semibold text-white outline-none transition hover:bg-sky-800 focus-visible:ring-3 focus-visible:ring-sky-500/30 sm:w-auto dark:bg-sky-500 dark:text-sky-950 dark:hover:bg-sky-400"
          >
            <FilePlus2 aria-hidden="true" className="size-4" />
            Create assessment
          </Link>
          <Link
            id="assessment-list-manage-assignments"
            href="/workspace/assessments/assign"
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold text-sky-900 outline-none transition hover:bg-sky-50 focus-visible:ring-3 focus-visible:ring-sky-500/30 sm:w-auto dark:text-sky-200 dark:hover:bg-sky-950/40"
          >
            <ClipboardList aria-hidden="true" className="size-4" />
            Manage assignments
          </Link>
        </div>
      }
    >
      <AssessmentList />
    </AssessmentPageShell>
  );
}
