"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";

import { StudentAssignmentList } from "@/components/assessments/student-assignment-list";
import { buttonVariants } from "@/components/ui/button";

export function StudentAssignmentListPage() {
  return (
    <div data-assessment-page>
      <StudentAssignmentList renderHeader={(count) => (
        <header className="op-page-header mb-4">
          <div className="min-w-0 flex-[1_1_20rem]">
            <h1 className="text-page-heading text-foreground [overflow-wrap:anywhere]">Your assigned assessments</h1>
            <div className="mt-1 flex max-w-[72ch] flex-wrap items-baseline gap-x-4 gap-y-1 text-sm leading-5 text-muted-foreground">
              <p>Complete assigned assessments and review submitted results.</p>
              {count !== null ? <p className="font-medium">{count} {count === 1 ? "assessment" : "assessments"}</p> : null}
            </div>
          </div>
          <div className="op-actions">
            <Link href="/workspace" className={buttonVariants({ variant: "outline", className: "max-sm:min-h-touch" })}>
              <ArrowLeft aria-hidden="true" className="size-4" />
              Back to dashboard
            </Link>
          </div>
        </header>
      )} />
    </div>
  );
}
