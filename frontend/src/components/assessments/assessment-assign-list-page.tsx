"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";

import { AssessmentAssignList } from "@/components/assessments/assessment-assign-list";
import { OperationalPage } from "@/components/workspace/operational-page";

export function AssessmentAssignListPage() {
  return (
    <OperationalPage
      title="Assignable assessments"
      headingId="assignable-assessments-page-heading"
      description="Manage student assignments for your published assessments."
      actions={
        <Link
          href="/workspace/assessments"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl px-2 text-sm font-semibold text-sky-900 outline-none transition hover:bg-white focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:text-sky-200 dark:hover:bg-sky-500/10"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Back to assessments
        </Link>
      }
    >
      <AssessmentAssignList />
    </OperationalPage>
  );
}
