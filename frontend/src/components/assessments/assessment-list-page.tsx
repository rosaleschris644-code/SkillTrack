"use client";

import { FilePlus2 } from "lucide-react";
import Link from "next/link";

import { AssessmentList } from "@/components/assessments/assessment-list";
import { OperationalPage } from "@/components/workspace/operational-page";
import { buttonVariants } from "@/components/ui/button";

export function AssessmentListPage() {
  return (
    <OperationalPage
      title="Assessments"
      headingId="teacher-assessments-heading"
      description="Manage drafts, assignments, and results for your assessments."
      actions={
        <Link
          id="assessment-list-primary-create"
          href="/workspace/assessments/new"
          className={buttonVariants({ className: "max-sm:min-h-touch" })}
        >
          <FilePlus2 aria-hidden="true" className="size-4" />
          Create assessment
        </Link>
      }
    >
      <AssessmentList />
    </OperationalPage>
  );
}
