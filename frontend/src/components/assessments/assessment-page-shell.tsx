import { ArrowLeft, ClipboardList } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";

interface AssessmentPageShellProps {
  eyebrow: string;
  title: string;
  description: string;
  backHref: string;
  backLabel: string;
  compactHeader?: boolean;
  action?: React.ReactNode;
  children: React.ReactNode;
}

export function AssessmentPageShell({
  eyebrow,
  title,
  description,
  backHref,
  backLabel,
  compactHeader = false,
  action,
  children,
}: AssessmentPageShellProps) {
  return (
    <div data-assessment-page>
      <Link
        href={backHref}
        className="inline-flex min-h-11 items-center gap-2 rounded-xl px-2 text-sm font-semibold text-sky-900 outline-none transition hover:bg-white focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:text-sky-200 dark:hover:bg-sky-500/10"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        {backLabel}
      </Link>

      <section
        className={
          compactHeader
            ? "mt-2 border-b border-sky-100 py-5 dark:border-sky-900/40"
            : "mt-2 overflow-hidden rounded-[2rem] border border-white/90 bg-card px-6 py-7 shadow-[0_28px_70px_-42px_rgba(8,47,73,0.45)] sm:px-8 sm:py-9 dark:border-border dark:shadow-none"
        }
      >
        <div
          className={`flex flex-col ${
            compactHeader ? "gap-4" : "gap-6"
          } lg:flex-row lg:items-end lg:justify-between`}
        >
          <div className="max-w-3xl">
            {compactHeader ? null : (
              <Badge
                variant="outline"
                className="border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/60 dark:bg-sky-950/40 dark:text-sky-300"
              >
                <ClipboardList aria-hidden="true" className="size-3" />
                {eyebrow}
              </Badge>
            )}
            <h1
              className={`${compactHeader ? "" : "mt-4 "}text-3xl font-semibold tracking-[-0.035em] text-foreground sm:text-4xl`}
            >
              {title}
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
              {description}
            </p>
          </div>
          {action ? <div className="shrink-0">{action}</div> : null}
        </div>
      </section>

      <div className="mt-6">{children}</div>
    </div>
  );
}
