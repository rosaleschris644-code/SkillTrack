import { ArrowLeft, ClipboardList } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";

interface AssessmentPageShellProps {
  eyebrow: string;
  title: string;
  description: string;
  backHref: string;
  backLabel: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}

export function AssessmentPageShell({
  eyebrow,
  title,
  description,
  backHref,
  backLabel,
  action,
  children,
}: AssessmentPageShellProps) {
  return (
    <div data-assessment-page>
      <Link
        href={backHref}
        className="inline-flex min-h-11 items-center gap-2 rounded-xl px-2 text-sm font-semibold text-sky-900 outline-none transition hover:bg-white focus-visible:ring-3 focus-visible:ring-sky-500/30"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        {backLabel}
      </Link>

      <section className="mt-2 overflow-hidden rounded-[2rem] border border-white/90 bg-white px-6 py-7 shadow-[0_28px_70px_-42px_rgba(8,47,73,0.45)] sm:px-8 sm:py-9">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl">
            <Badge
              variant="outline"
              className="border-sky-200 bg-sky-50 text-sky-800"
            >
              <ClipboardList aria-hidden="true" className="size-3" />
              {eyebrow}
            </Badge>
            <h1 className="mt-4 text-3xl font-semibold tracking-[-0.035em] text-slate-950 sm:text-4xl">
              {title}
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600 sm:text-base sm:leading-7">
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
