"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { StudentAssignmentList } from "@/components/assessments/student-assignment-list";

export function StudentAssignmentListPage() {
  return (
    <div data-assessment-page>
      <Link href="/workspace" className="inline-flex min-h-11 items-center gap-2 rounded-control px-2 text-sm font-semibold text-primary outline-none hover:bg-selection focus-visible:ring-2 focus-visible:ring-ring">
        <ArrowLeft aria-hidden="true" className="size-4" />
        Back to dashboard
      </Link>
      <StudentAssignmentList renderHeader={(count) => (
        <header className="op-page-header mb-3 pb-3">
          <div className="min-w-0">
            <h1 className="text-page-heading text-foreground">Your assigned assessments</h1>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              Complete assigned assessments and review submitted results.
            </p>
          </div>
          {count !== null ? (
            <p className="text-sm font-medium text-muted-foreground">
              {count} {count === 1 ? "assessment" : "assessments"}
            </p>
          ) : null}
        </header>
      )} />
    </div>
  );
}
