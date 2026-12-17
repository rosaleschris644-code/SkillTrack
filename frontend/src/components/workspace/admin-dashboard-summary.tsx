"use client";

import {
  ArrowRight,
  CalendarRange,
  CircleAlert,
  GraduationCap,
  RotateCw,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { loadAdminDashboardSummary } from "@/lib/academics/client";
import type { AdminDashboardSummary } from "@/lib/academics/types";

const panelClass =
  "min-w-0 rounded-2xl border border-[#bdcddd] bg-[#f7fafd] p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_28px_rgba(15,23,42,0.06)] sm:p-6 dark:border-sky-900/60 dark:bg-sky-950/20 dark:shadow-none";

const dashboardGridClass = "mt-6 grid min-w-0 items-start gap-5 lg:grid-cols-12";
const dashboardColumnClass = "grid min-w-0 gap-5 lg:col-span-5 lg:col-start-8 lg:row-start-1 lg:row-span-2";
const lowerPanelClass = "lg:col-span-7 lg:col-start-1 lg:row-start-2";

const actionLinkClass =
  "group flex min-h-18 items-center gap-3 rounded-xl border border-[#d1deea] bg-white p-3.5 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_20px_rgba(15,23,42,0.05)] outline-none transition hover:border-[#aebfd0] hover:bg-sky-50 focus-visible:ring-3 focus-visible:ring-sky-500/35 dark:border-sky-900/60 dark:bg-sky-950/25 dark:shadow-none dark:hover:border-sky-700 dark:hover:bg-sky-950/45";

const quickActions = [
  {
    label: "School Setup",
    detail: "Manage years, sections, classes, and enrollment.",
    href: "/workspace/school-setup",
    icon: CalendarRange,
    primary: true,
  },
  {
    label: "User Administration",
    detail: "Manage Teacher, Student, and Parent accounts.",
    href: "/workspace/users",
    icon: Users,
    primary: false,
  },
  {
    label: "Curriculum Configuration",
    detail: "Manage subjects by grade, grade levels, and Skills.",
    href: "/workspace/curriculum",
    icon: GraduationCap,
    primary: false,
  },
] as const;

interface AttentionItem {
  title: string;
  detail: string;
  href: string;
  linkLabel: string;
}

function summaryError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "This operational summary is available only to administrators.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not load the operational summary. Please try again.";
}

function QuickActions() {
  return (
    <section
      aria-labelledby="admin-quick-actions-heading"
      data-admin-quick-actions
      className={`${panelClass} @container`}
    >
      <p className="text-xs font-semibold tracking-[0.14em] text-sky-800 uppercase dark:text-sky-300">
        Core workflows
      </p>
      <h2
        id="admin-quick-actions-heading"
        className="mt-1 text-xl font-semibold tracking-tight text-foreground"
      >
        Quick actions
      </h2>
      <nav
        aria-label="Admin dashboard quick actions"
        className="mt-4 grid items-start gap-3 @min-[30rem]:grid-cols-2"
      >
        {quickActions.map((action) => {
          const Icon = action.icon;
          return (
            <Link
              key={action.href}
              href={action.href}
              data-primary-action={action.primary ? "true" : undefined}
              className={`${actionLinkClass} @min-[30rem]:last:col-span-2`}
            >
              <span
                className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${
                  action.primary
                    ? "bg-sky-900 text-white dark:bg-sky-400 dark:text-sky-950"
                    : "bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-200"
                }`}
              >
                <Icon aria-hidden="true" className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm leading-5 font-semibold text-foreground [overflow-wrap:anywhere]">
                  {action.label}
                </span>
                <span className="mt-0.5 block text-xs leading-5 text-muted-foreground [overflow-wrap:anywhere]">
                  {action.detail}
                </span>
              </span>
              <ArrowRight
                aria-hidden="true"
                className="size-4 shrink-0 text-sky-700 transition-transform group-hover:translate-x-0.5 dark:text-sky-300"
              />
            </Link>
          );
        })}
      </nav>
    </section>
  );
}

function buildAttentionItems(summary: AdminDashboardSummary): AttentionItem[] {
  const items: AttentionItem[] = [];
  const year = summary.active_academic_year;
  const hasUsableYear =
    year !== null && (year.state === "CURRENT" || year.state === "UPCOMING");

  if (year === null) {
    items.push({
      title: "No active academic year",
      detail: "Configure an academic year before checking operational readiness.",
      href: "/workspace/school-setup",
      linkLabel: "Open School Setup",
    });
  } else if (year.state === "ENDED") {
    items.push({
      title: "Active academic year has ended",
      detail: `${year.name} no longer provides a current readiness window.`,
      href: "/workspace/school-setup",
      linkLabel: "Review academic years",
    });
  }

  if (hasUsableYear && summary.school_setup.sections_total === 0) {
    items.push({
      title: "No sections configured",
      detail: "Add sections before configuring operational teaching classes.",
      href: "/workspace/school-setup",
      linkLabel: "Open School Setup",
    });
  }

  if (hasUsableYear && summary.school_setup.active_students_total === 0) {
    items.push({
      title: "No active Student accounts",
      detail: "Add or activate Student accounts before managing enrollment.",
      href: "/workspace/users",
      linkLabel: "Review Users",
    });
  }

  if (
    hasUsableYear &&
    summary.curriculum.effective_active_offerings_total === 0
  ) {
    items.push({
      title: "No active subjects by grade",
      detail: "Configure effective subjects by grade for this school setup.",
      href: "/workspace/curriculum",
      linkLabel: "Review Curriculum",
    });
  }

  const schoolItems: Array<[
    number | null,
    string,
    (count: number) => string,
  ]> = [
    [
      summary.school_setup.sections_without_active_classes,
      "Sections without operational classes",
      (count) => `${count} ${count === 1 ? "section has" : "sections have"} no operational teaching class.`,
    ],
    [
      summary.school_setup.active_teaching_classes_without_primary_teacher,
      "Classes without Primary Teacher coverage",
      (count) => `${count} operational ${count === 1 ? "class needs" : "classes need"} a valid Primary Teacher.`,
    ],
    [
      summary.school_setup.active_students_without_relevant_enrollment,
      "Students without relevant enrollment",
      (count) => `${count} active Student ${count === 1 ? "account needs" : "accounts need"} an enrollment for this readiness period.`,
    ],
  ];
  for (const [count, title, detail] of schoolItems) {
    if (count !== null && count > 0) {
      items.push({
        title,
        detail: detail(count),
        href: "/workspace/school-setup",
        linkLabel: "Review School Setup",
      });
    }
  }

  const gradeLevelsWithoutOfferings =
    summary.curriculum.active_year_grade_levels_without_offerings;
  if (gradeLevelsWithoutOfferings !== null && gradeLevelsWithoutOfferings > 0) {
    items.push({
      title: "Grade levels without subjects by grade",
      detail: `${gradeLevelsWithoutOfferings} active-year section ${gradeLevelsWithoutOfferings === 1 ? "grade level has" : "grade levels have"} no effective subject by grade.`,
      href: "/workspace/curriculum",
      linkLabel: "Review Curriculum",
    });
  }

  const offeringsWithoutSkills =
    summary.curriculum.effective_active_offerings_without_active_skills;
  if (offeringsWithoutSkills > 0) {
    items.push({
      title: "Subjects by Grade without active Skills",
      detail: `${offeringsWithoutSkills} effective ${offeringsWithoutSkills === 1 ? "subject by grade needs" : "subjects by grade need"} active Skill coverage.`,
      href: "/workspace/curriculum",
      linkLabel: "Review Curriculum",
    });
  }

  const accountsAwaitingSetup =
    summary.accounts.managed_accounts_awaiting_setup;
  if (accountsAwaitingSetup > 0) {
    items.push({
      title: "Accounts awaiting password setup",
      detail: `${accountsAwaitingSetup} managed ${accountsAwaitingSetup === 1 ? "account requires" : "accounts require"} initial password setup.`,
      href: "/workspace/users",
      linkLabel: "Review Users",
    });
  }

  return items;
}

function AttentionPanel({ summary }: { summary: AdminDashboardSummary }) {
  const items = buildAttentionItems(summary);
  const year = summary.active_academic_year;
  const hasUsableYear =
    year !== null && (year.state === "CURRENT" || year.state === "UPCOMING");

  return (
    <section
      aria-labelledby="admin-needs-attention-heading"
      data-admin-needs-attention
      className="relative min-w-0 overflow-hidden rounded-2xl border border-[#0b4569] bg-[#073452] p-5 text-white shadow-[0_2px_4px_rgba(8,47,73,0.14),0_18px_42px_rgba(8,47,73,0.18)] sm:p-6 lg:col-span-7 dark:border-sky-700 dark:bg-sky-950"
    >
      <div
        aria-hidden="true"
        className="absolute -top-24 -right-20 size-64 rounded-full bg-sky-400/10"
      />
      <div className="relative">
        <p className="text-xs font-semibold tracking-[0.14em] text-sky-200 uppercase">
          Operational priorities
        </p>
        <h2
          id="admin-needs-attention-heading"
          className="mt-1 text-2xl font-semibold tracking-tight"
        >
          Needs attention
        </h2>
        <p className="mt-2 max-w-xl text-sm leading-6 text-sky-100/80">
          Resolve setup gaps that affect day-to-day school operations.
        </p>

        {year?.state === "UPCOMING" ? (
          <p className="mt-4 rounded-xl bg-sky-800/55 p-4 text-sm leading-6 text-sky-100 ring-1 ring-white/20">
            Readiness is evaluated for the upcoming start date, {year.starts_on},
            rather than today&apos;s operational state.
          </p>
        ) : null}

        {!hasUsableYear ? (
          <p role="status" className="mt-4 text-sm leading-6 text-sky-100/80">
            Academic-year-dependent readiness counts are unavailable. Global
            curriculum and account readiness remain available below.
          </p>
        ) : null}

        {items.length > 0 ? (
          <ul className="mt-4 grid items-start gap-3 sm:grid-cols-2">
            {items.map((item) => (
              <li
                key={item.title}
                className="min-w-0 rounded-xl bg-sky-800/65 p-3 ring-1 ring-white/20 sm:p-4"
              >
                <h3 className="card-heading flex items-start gap-2 text-white [overflow-wrap:anywhere]">
                  <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-sky-200" />
                  {item.title}
                </h3>
                <p className="mt-1 text-sm leading-5 text-sky-100/80">
                  {item.detail}
                </p>
                <Link
                  href={item.href}
                  className="mt-1 inline-flex min-h-11 items-center gap-2 rounded-lg px-1 text-sm leading-5 font-medium text-sky-100 outline-none transition hover:text-white focus-visible:ring-3 focus-visible:ring-sky-300/50"
                >
                  {item.linkLabel}
                  <ArrowRight aria-hidden="true" className="size-4" />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-4 rounded-xl bg-sky-800/55 p-4 ring-1 ring-white/20">
            <p className="font-semibold">No tracked setup exceptions.</p>
            <p className="mt-1 text-sm leading-6 text-sky-100/80">
              The current readiness snapshot has no issues in the categories
              shown here.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

function Metric({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-sky-100 py-2.5 last:border-b-0 dark:border-sky-900/50">
      <dt className="min-w-0 text-sm leading-5 text-muted-foreground [overflow-wrap:anywhere]">{label}</dt>
      <dd className="shrink-0 text-right text-lg font-semibold tabular-nums text-foreground">
        {value === null ? (
          <span className="text-sm font-medium text-muted-foreground">
            Unavailable
          </span>
        ) : (
          value
        )}
      </dd>
    </div>
  );
}

function Coverage({ label, total, missing }: { label: string; total: number | null; missing: number | null }) {
  const valid = total !== null && missing !== null && Number.isSafeInteger(total)
    && Number.isSafeInteger(missing) && total >= 0 && missing >= 0 && missing <= total;
  const covered = valid ? total - missing : null;
  // Floor displayed percentages so incomplete coverage can never round to 100%.
  const percentage = valid && total > 0 ? Math.floor((covered! / total) * 100) : null;
  return (
    <div className="min-w-0 py-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-sm font-medium text-foreground">{label}</p>
        <p className="text-sm tabular-nums text-muted-foreground">
          {covered === null ? "Unavailable" : `${covered} / ${total}${percentage === null ? " — No items to evaluate" : ` — ${percentage}%`}`}
        </p>
      </div>
      {percentage !== null ? (
        <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100}
          aria-valuenow={percentage} aria-valuetext={`${covered} of ${total}; ${percentage}% coverage`}
          className="mt-2 h-2 overflow-hidden rounded-full bg-sky-100 dark:bg-sky-900/60">
          <div className="h-full rounded-full bg-sky-700 dark:bg-sky-400" style={{ width: `${(covered! / total!) * 100}%` }} />
        </div>
      ) : null}
    </div>
  );
}

function AcademicSetup({ summary }: { summary: AdminDashboardSummary }) {
  const year = summary.active_academic_year;
  return (
    <section
      aria-labelledby="admin-academic-setup-heading"
      className={`${panelClass} ${lowerPanelClass}`}
    >
      <p className="text-xs font-semibold tracking-[0.14em] text-sky-800 uppercase dark:text-sky-300">
        School operations
      </p>
      <div className="mt-1 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2
            id="admin-academic-setup-heading"
            className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl"
          >
            Academic setup
          </h2>
          <p className="mt-2 text-sm text-muted-foreground [overflow-wrap:anywhere]">
            {year ? year.name : "No active academic year configured"}
          </p>
        </div>
        <span className="w-fit rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold text-sky-800 dark:bg-sky-900/60 dark:text-sky-200">
          {year?.state ?? "Unavailable"}
        </span>
      </div>
      {summary.operational_reference_date ? (
        <p className="mt-4 text-xs text-muted-foreground">
          Readiness reference date: {summary.operational_reference_date}
        </p>
      ) : null}
      <div className="mt-3 divide-y divide-sky-100 dark:divide-sky-900/50">
        <Coverage label="Sections with operational classes" total={summary.school_setup.sections_total} missing={summary.school_setup.sections_without_active_classes} />
        <Coverage label="Operational classes with Primary Teachers" total={summary.school_setup.active_teaching_classes_total} missing={summary.school_setup.active_teaching_classes_without_primary_teacher} />
        <Coverage label="Active students with relevant enrollment" total={summary.school_setup.active_students_total} missing={summary.school_setup.active_students_without_relevant_enrollment} />
      </div>
      <dl className="mt-4 grid gap-x-6 sm:grid-cols-2">
        <Metric label="Sections" value={summary.school_setup.sections_total} />
        <Metric
          label="Sections without operational classes"
          value={summary.school_setup.sections_without_active_classes}
        />
        <Metric
          label="Operational teaching classes"
          value={summary.school_setup.active_teaching_classes_total}
        />
        <Metric
          label="Classes without valid Primary Teachers"
          value={
            summary.school_setup
              .active_teaching_classes_without_primary_teacher
          }
        />
        <Metric
          label="Active Student accounts"
          value={summary.school_setup.active_students_total}
        />
        <Metric
          label="Students without relevant enrollment"
          value={summary.school_setup.active_students_without_relevant_enrollment}
        />
      </dl>
    </section>
  );
}

function Readiness({ summary }: { summary: AdminDashboardSummary }) {
  return (
    <section
      aria-labelledby="admin-readiness-heading"
      className={panelClass}
    >
      <p className="text-xs font-semibold tracking-[0.14em] text-sky-800 uppercase dark:text-sky-300">
        Configuration coverage
      </p>
      <h2
        id="admin-readiness-heading"
        className="mt-1 text-xl font-semibold tracking-tight text-foreground"
      >
        Curriculum &amp; account readiness
      </h2>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        Global curriculum and account metrics remain available independently of
        academic-year readiness.
      </p>
      <Coverage label="Active subjects by grade with Skill coverage" total={summary.curriculum.effective_active_offerings_total} missing={summary.curriculum.effective_active_offerings_without_active_skills} />
      <dl className="mt-4">
        <Metric
          label="Effective active subjects by grade"
          value={summary.curriculum.effective_active_offerings_total}
        />
        <Metric
          label="Subjects by Grade without active Skills"
          value={
            summary.curriculum
              .effective_active_offerings_without_active_skills
          }
        />
        <Metric
          label="Active-year grade levels without subjects by grade"
          value={
            summary.curriculum.active_year_grade_levels_without_offerings
          }
        />
        <Metric
          label="Managed accounts awaiting password setup"
          value={summary.accounts.managed_accounts_awaiting_setup}
        />
      </dl>
    </section>
  );
}

function LoadingAttention() {
  return (
    <div
      role="status"
      aria-live="polite"
      data-admin-dashboard-loading
      className="min-h-72 lg:col-span-7"
    >
      <span className="sr-only">Loading the Admin operational dashboard.</span>
      <Skeleton className="h-full min-h-72 rounded-2xl" />
    </div>
  );
}

export function AdminDashboardSummaryPanel({ recentActivity }: { recentActivity?: ReactNode }) {
  const [summary, setSummary] = useState<AdminDashboardSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [requestVersion, setRequestVersion] = useState(0);
  const generationRef = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    const generation = generationRef.current + 1;
    generationRef.current = generation;

    void loadAdminDashboardSummary(controller.signal)
      .then((result) => {
        if (controller.signal.aborted || generationRef.current !== generation) {
          return;
        }
        if (result.ok) {
          setSummary(result.data);
          setError(null);
        } else {
          setSummary(null);
          setError(summaryError(result.status));
        }
      })
      .catch((reason: unknown) => {
        if (
          controller.signal.aborted ||
          generationRef.current !== generation ||
          (reason instanceof DOMException && reason.name === "AbortError")
        ) {
          return;
        }
        setSummary(null);
        setError(summaryError(0));
      });

    return () => controller.abort();
  }, [requestVersion]);

  return (
    <section
      data-admin-operational-dashboard
      aria-label="Admin operational dashboard"
      className={`${dashboardGridClass} lg:grid-rows-[auto_1fr]`}
    >
      {error ? (
        <section
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-900 lg:col-span-7 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200"
        >
          <h2 className="text-lg font-semibold">Operational summary unavailable</h2>
          <p className="mt-2 text-sm leading-6">{error}</p>
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => {
              setSummary(null);
              setError(null);
              setRequestVersion((value) => value + 1);
            }}
            className="mt-5 h-11 rounded-xl border-red-200 bg-white px-4 text-red-900 hover:bg-red-100 dark:border-red-900/50 dark:bg-card dark:text-red-200 dark:hover:bg-red-950/40"
          >
            <RotateCw aria-hidden="true" className="size-4" />
            Try again
          </Button>
        </section>
      ) : summary ? <AttentionPanel summary={summary} /> : <LoadingAttention />}
      <div className={dashboardColumnClass}>
        <QuickActions />
        {summary ? <Readiness summary={summary} /> : !error && <Skeleton className="min-h-64 rounded-2xl" />}
        {recentActivity}
      </div>
      {summary ? <AcademicSetup summary={summary} /> : !error && <Skeleton className={`min-h-64 rounded-2xl ${lowerPanelClass}`} />}
    </section>
  );
}
