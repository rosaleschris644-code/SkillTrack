"use client";

import { FilePlus2 } from "lucide-react";
import Link from "next/link";

import { AssessmentList } from "@/components/assessments/assessment-list";
import { AssessmentPageShell } from "@/components/assessments/assessment-page-shell";

export function AssessmentListPage() {
  return (
    <AssessmentPageShell
      eyebrow="Assessment authoring"
      title="Assessment drafts"
      description="Create and maintain the metadata for assessments you own. Question and answer-choice editing will be added in the next authoring milestone."
      backHref="/workspace"
      backLabel="Back to workspace"
      action={
        <Link
          href="/workspace/assessments/new"
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-sky-900 px-5 text-sm font-semibold text-white outline-none transition hover:bg-sky-800 focus-visible:ring-3 focus-visible:ring-sky-500/30 sm:w-auto"
        >
          <FilePlus2 aria-hidden="true" className="size-4" />
          Create assessment
        </Link>
      }
    >
      <AssessmentList />
    </AssessmentPageShell>
  );
}
