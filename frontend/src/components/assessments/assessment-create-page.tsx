"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";

import { AssessmentMetadataForm } from "@/components/assessments/assessment-metadata-form";
import { useAuth } from "@/components/auth/use-auth";
import { buttonVariants } from "@/components/ui/button";
import { OperationalPage } from "@/components/workspace/operational-page";

export function AssessmentCreatePage() {
  const router = useRouter();
  const { status, user, isLoggingOut } = useAuth();

  if (status !== "authenticated" || user?.role !== "TEACHER" || isLoggingOut) return null;

  return (
    <OperationalPage
      headingId="create-assessment-heading"
      title="Create assessment"
      description="Set up the assessment, then add questions in the draft editor."
      actions={
        <Link
          href="/workspace/assessments"
          className={buttonVariants({ variant: "outline", className: "max-sm:min-h-touch" })}
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Back to assessments
        </Link>
      }
    >
      <AssessmentMetadataForm
        key={user.id}
        mode="create"
        creationOwnerId={user.id}
        onSaved={(assessment) => {
          router.replace(`/workspace/assessments/${assessment.id}/edit?created=1`);
        }}
      />
    </OperationalPage>
  );
}
