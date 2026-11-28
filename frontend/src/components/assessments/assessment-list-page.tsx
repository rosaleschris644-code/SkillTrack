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
      description="Create, assign, and review assessments."
      actions={
        <Link
          id="assessment-list-primary-create"
          href="/workspace/assessments/new"
          className={buttonVariants()}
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
