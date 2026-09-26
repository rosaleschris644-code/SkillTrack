import { ArrowLeft } from "lucide-react";
import Link from "next/link";

export function CurriculumConfigPageShell({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div data-curriculum-config-page>
      <Link
        href="/workspace"
        className="inline-flex min-h-11 items-center gap-2 rounded-xl px-2 text-sm font-semibold text-sky-900 outline-none transition hover:bg-white focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:text-sky-200 dark:hover:bg-sky-500/10"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Back to dashboard
      </Link>

      <section className="mt-2 rounded-2xl border border-sky-100 bg-card px-5 py-5 shadow-[0_16px_36px_-30px_rgba(8,47,73,0.4)] sm:px-6 sm:py-6 dark:border-border dark:shadow-none">
        <div className="max-w-3xl">
          <h1 className="text-2xl font-semibold tracking-[-0.025em] text-foreground sm:text-3xl">
            Curriculum Configuration
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">
            Configure the grade levels, subjects, frameworks, curriculum
            offerings, and skills available in SkillTrack. Records are
            administrator-defined rather than tied to a school or preset
            curriculum.
          </p>
        </div>
      </section>

      <div className="mt-4">{children}</div>
    </div>
  );
}
