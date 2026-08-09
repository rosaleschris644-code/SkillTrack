"use client";

import { useRouter } from "next/navigation";

import { AssessmentMetadataForm } from "@/components/assessments/assessment-metadata-form";
import { AssessmentPageShell } from "@/components/assessments/assessment-page-shell";

export function AssessmentCreatePage() {
  const router = useRouter();

  return (
    <AssessmentPageShell
      eyebrow="New assessment draft"
      title="Create assessment details"
      description="Start with the assessment metadata. SkillTrack will assign ownership and keep the new assessment in Draft status."
      backHref="/workspace/assessments"
      backLabel="Back to assessment drafts"
    >
      <section className="rounded-2xl border border-sky-100 bg-card p-5 shadow-[0_18px_42px_-34px_rgba(15,23,42,0.35)] sm:p-7 dark:border-sky-900/40 dark:shadow-none">
        <h2 className="text-xl font-semibold text-foreground">Draft metadata</h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Title and a curriculum offering are required. Questions and choices
          are not part of this form.
        </p>
        <div className="mt-6">
          <AssessmentMetadataForm
            mode="create"
            onSaved={(assessment) => {
              router.replace(
                `/workspace/assessments/${assessment.id}/edit?created=1`,
              );
            }}
          />
        </div>
      </section>
    </AssessmentPageShell>
  );
}
