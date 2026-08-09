import { ArrowLeft, GraduationCap } from "lucide-react";
import Link from "next/link";

import { CURRICULUM_PRIMARY_SURFACE } from "@/components/academics/curriculum-surfaces";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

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
        Back to workspace
      </Link>

      <section
        className={cn(
          "mt-2 px-6 py-7 sm:px-8 sm:py-9",
          CURRICULUM_PRIMARY_SURFACE,
        )}
      >
        <div className="max-w-3xl">
          <Badge variant="outline" className="border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/60 dark:bg-sky-950/40 dark:text-sky-300">
            <GraduationCap aria-hidden="true" className="size-3" />
            Academic structure
          </Badge>
          <h1 className="mt-4 text-3xl font-semibold tracking-[-0.035em] text-foreground sm:text-4xl">
            Curriculum Configuration
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
            These records define the academic structure available in
            SkillTrack — grade levels, subjects, curriculum frameworks, and
            the curriculum offerings that connect them. Nothing here is tied
            to a specific school or official curriculum preset; every record
            shown is whatever your administrator team has configured.
          </p>
        </div>
      </section>

      <div className="mt-6">{children}</div>
    </div>
  );
}
