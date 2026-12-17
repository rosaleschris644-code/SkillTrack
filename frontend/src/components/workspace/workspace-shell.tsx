"use client";

import { useRef, useState } from "react";
import {
  ArrowRight,
  BookOpenCheck,
  BookOpenText,
  CalendarRange,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  FileText,
  GraduationCap,
  Inbox,
  LayoutDashboard,
  LogOut,
  Menu,
  Activity,
  Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

import { useAuth } from "@/components/auth/use-auth";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { NotificationCenter } from "@/components/notifications/notification-center";
import { ROLE_WORKSPACE_CONFIG } from "@/components/workspace/role-workspace-config";
import { AdminDashboardSummaryPanel } from "@/components/workspace/admin-dashboard-summary";
import { AdminRecentActivity } from "@/components/workspace/admin-recent-activity";
import { ParentDashboardSummaryPanel } from "@/components/workspace/parent-dashboard-summary";
import { StudentDashboardSummaryPanel } from "@/components/workspace/student-dashboard-summary";
import { TeacherDashboardSummaryPanel } from "@/components/workspace/teacher-dashboard-summary";
import { TeacherAiAvailability } from "@/components/workspace/teacher-ai-availability";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { SafeUser } from "@/lib/auth/types";
import { parsePositiveResourceId } from "@/lib/resource-id";

function getDisplayName(user: SafeUser): string {
  const fullName = [user.first_name.trim(), user.last_name.trim()]
    .filter(Boolean)
    .join(" ");

  return fullName || user.username;
}

function getInitials(user: SafeUser): string {
  const firstName = user.first_name.trim();
  const lastName = user.last_name.trim();

  if (firstName && lastName) {
    return `${firstName.charAt(0)}${lastName.charAt(0)}`.toUpperCase();
  }

  return user.username.trim().charAt(0).toUpperCase() || "U";
}

interface WorkspaceTool {
  icon: LucideIcon;
  title: string;
  description: string;
  ctaLabel: string;
  href: string;
  isPrimary?: boolean;
}

const WORKSPACE_TOOLS: Record<SafeUser["role"], readonly WorkspaceTool[]> = {
  ADMIN: [
    {
      icon: CalendarRange,
      title: "School setup",
      description:
        "Manage school years, sections, teaching classes, and enrollment records.",
      ctaLabel: "Open school setup",
      href: "/workspace/school-setup",
      isPrimary: true,
    },
    {
      icon: Users,
      title: "User administration",
      description: "Manage teacher, student, and parent accounts.",
      ctaLabel: "Manage users",
      href: "/workspace/users",
    },
    {
      icon: GraduationCap,
      title: "Curriculum configuration",
      description:
        "Manage curriculum programs, grade levels, subjects, and subjects by grade.",
      ctaLabel: "Manage curriculum",
      href: "/workspace/curriculum",
    },
  ],
  TEACHER: [],
  STUDENT: [
    {
      icon: ClipboardCheck,
      title: "Assigned assessments",
      description: "Complete assigned assessments and review submitted results.",
      ctaLabel: "View assigned assessments",
      href: "/workspace/assigned",
      isPrimary: true,
    },
  ],
  PARENT: [
    {
      icon: FileText,
      title: "Reports",
      description: "Request and review approved learner assessment reports.",
      ctaLabel: "View reports",
      href: "/workspace/reports",
      isPrimary: true,
    },
  ],
};

const TOOLS_SECTION_HEADING: Record<SafeUser["role"], string> = {
  ADMIN: "Administration tools",
  TEACHER: "Teaching tools",
  STUDENT: "Learning tools",
  PARENT: "Family tools",
};

function PrimaryWorkflow({ tool }: { tool: WorkspaceTool }) {
  const Icon = tool.icon;

  return (
    <article
      data-workspace-tool
      data-primary-action="true"
      className="relative overflow-hidden rounded-2xl border border-sky-900 bg-sky-950 px-5 py-5 text-white shadow-[0_22px_48px_-30px_rgba(8,47,73,0.8)] sm:px-6 sm:py-6 dark:border-sky-700"
    >
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 max-w-2xl">
          <span className="flex size-10 items-center justify-center rounded-xl bg-white/10 text-sky-100 ring-1 ring-white/20">
            <Icon aria-hidden="true" className="size-5" />
          </span>
          <h3 className="mt-4 text-xl font-semibold tracking-tight sm:text-2xl">
            {tool.title}
          </h3>
          <p className="mt-2 text-sm leading-6 text-sky-100">
            {tool.description}
          </p>
        </div>
        <Link
          href={tool.href}
          className="inline-flex min-h-11 w-fit shrink-0 items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-sky-950 outline-none transition hover:bg-sky-50 focus-visible:ring-3 focus-visible:ring-sky-300/60"
        >
          {tool.ctaLabel}
          <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      </div>
    </article>
  );
}

function SupportingAction({ tool }: { tool: WorkspaceTool }) {
  const Icon = tool.icon;

  return (
    <Link
      data-workspace-tool
      href={tool.href}
      aria-label={tool.ctaLabel}
      className="group flex min-h-24 items-start gap-3 rounded-xl border border-sky-100 bg-card p-4 shadow-[0_14px_35px_-32px_rgba(8,47,73,0.55)] outline-none transition hover:border-sky-200 hover:bg-sky-50/70 focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:border-sky-900/40 dark:shadow-none dark:hover:border-sky-800 dark:hover:bg-sky-950/30"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200">
        <Icon aria-hidden="true" className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <h3 className="text-sm font-semibold text-foreground">
          {tool.title}
        </h3>
        <span className="mt-1 block text-sm leading-5 text-muted-foreground">
          {tool.description}
        </span>
      </span>
      <ArrowRight
        aria-hidden="true"
        className="mt-2 size-4 shrink-0 text-sky-700 transition-transform group-hover:translate-x-0.5 dark:text-sky-300"
      />
    </Link>
  );
}

function ToolsSection({ role }: { role: SafeUser["role"] }) {
  const tools = WORKSPACE_TOOLS[role];
  const primaryTool = tools.find((tool) => tool.isPrimary);
  const supportingTools = tools.filter((tool) => !tool.isPrimary);

  if (!primaryTool) return null;

  if (role === "STUDENT") return (
    <section aria-labelledby="workspace-tools-heading" data-dashboard-capabilities className="@container min-w-0 rounded-2xl border border-sky-200 bg-selection p-2.5 dark:border-sky-800/60">
      <h3 id="workspace-tools-heading" className="text-sm font-semibold text-foreground">Learning tools</h3>
      <div data-primary-workflow-layout className="mt-1">
        <article data-workspace-tool data-primary-action="true" className="flex flex-col items-start gap-2 @min-[22rem]:flex-row @min-[22rem]:items-center @min-[22rem]:justify-between">
          <div className="min-w-0">
            <h4 className="text-sm font-semibold">{primaryTool.title}</h4>
            <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{primaryTool.description}</p>
          </div>
          <Link href={primaryTool.href} className="inline-flex min-h-11 shrink-0 items-center rounded-xl border border-sky-200 bg-card px-3 text-sm font-semibold text-sky-900 outline-none hover:bg-sky-50 focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:border-sky-800 dark:text-sky-200 dark:hover:bg-sky-950/40">{primaryTool.ctaLabel}</Link>
        </article>
      </div>
    </section>
  );

  return (
    <section
      data-dashboard-capabilities
      aria-labelledby="workspace-tools-heading"
      className="mt-8"
    >
      <h2
        id="workspace-tools-heading"
        className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl"
      >
        {TOOLS_SECTION_HEADING[role]}
      </h2>
      <div data-primary-workflow-layout className="mt-4">
        <PrimaryWorkflow tool={primaryTool} />
      </div>
      {supportingTools.length > 0 ? (
        <nav
          aria-label={`${TOOLS_SECTION_HEADING[role]} supporting actions`}
          className={`mt-4 grid gap-3 sm:grid-cols-2 ${
            supportingTools.length >= 3 ? "lg:grid-cols-3" : ""
          }`}
        >
          {supportingTools.map((tool) => (
            <SupportingAction key={tool.title} tool={tool} />
          ))}
        </nav>
      ) : null}
    </section>
  );
}

export function WorkspaceShell({ children }: { children?: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, sessionError, isLoggingOut, logout } = useAuth();
  const [isLeaving, setIsLeaving] = useState(false);
  const logoutStartedRef = useRef(false);

  if (!user) {
    return (
      <main className="flex min-h-svh items-center justify-center bg-canvas px-5 text-foreground">
        <p role="status" className="max-w-md text-center text-sm text-muted-foreground">
          Verified dashboard identity is unavailable. Please return to sign in.
        </p>
      </main>
    );
  }

  const config = ROLE_WORKSPACE_CONFIG[user.role];
  const displayName = getDisplayName(user);
  const greetingName = user.first_name.trim() || config.roleLabel;
  const fullName = [user.first_name.trim(), user.last_name.trim()]
    .filter(Boolean)
    .join(" ");
  const initials = getInitials(user);
  const logoutPending = isLoggingOut || isLeaving;
  const canAuthorAssessments = user.role === "TEACHER";
  const canViewMyClasses = user.role === "TEACHER";
  const canManageQuestionBank = user.role === "TEACHER";
  const canViewAssignedAssessments = user.role === "STUDENT";
  const canManageCurriculum = user.role === "ADMIN";
  const canManageSchoolSetup = user.role === "ADMIN";
  const canManageUsers = user.role === "ADMIN";
  const canViewSystemHealth = user.role === "ADMIN";
  const systemHealthIsCurrent = pathname.startsWith("/workspace/system-health");
  const canViewReports = user.role === "PARENT";
  const canViewParentRequests = user.role === "TEACHER";
  const workspaceIsCurrent = pathname === "/workspace";
  const rosterClassId = /^\/workspace\/my-classes\/([1-9]\d*)$/.exec(pathname)?.[1];
  const performanceClassId = /^\/workspace\/my-classes\/([1-9]\d*)\/performance$/.exec(pathname)?.[1];
  const assessmentDetailId = /^\/workspace\/assessments\/([^/]+)$/.exec(pathname)?.[1] ?? "";
  const assessmentEditorId = /^\/workspace\/assessments\/([^/]+)\/edit$/.exec(pathname)?.[1] ?? "";
  const assessmentAssignmentId = /^\/workspace\/assessments\/assign\/([^/]+)$/.exec(pathname)?.[1] ?? "";
  const assessmentResultsId = /^\/workspace\/assessments\/assign\/([^/]+)\/results$/.exec(pathname)?.[1] ?? "";
  const individualResult = /^\/workspace\/assessments\/assign\/([^/]+)\/results\/([^/]+)$/.exec(pathname);
  const isParentReportsRoute = /^\/workspace\/reports(?:\/[^/]+)?$/.test(pathname);
  const isWideOperationalPage = isParentReportsRoute || [
    "/workspace/users",
    "/workspace/school-setup",
    "/workspace/curriculum",
    "/workspace/audit-logs",
    "/workspace/system-health",
  ].includes(pathname) || (user.role === "STUDENT" && pathname === "/workspace/assigned") || (
    user.role === "TEACHER" && (
      pathname === "/workspace/my-classes" || pathname === "/workspace/assessments" ||
      pathname === "/workspace/assessments/new" ||
      pathname === "/workspace/assessments/assign" ||
      parsePositiveResourceId(assessmentDetailId) !== null ||
      parsePositiveResourceId(assessmentEditorId) !== null ||
      parsePositiveResourceId(assessmentAssignmentId) !== null ||
      parsePositiveResourceId(assessmentResultsId) !== null ||
      (individualResult !== null &&
        parsePositiveResourceId(individualResult[1]) !== null &&
        parsePositiveResourceId(individualResult[2]) !== null) ||
      Number.isSafeInteger(Number(rosterClassId ?? performanceClassId))
    )
  );
  const myClassesAreCurrent = pathname === "/workspace/my-classes" || pathname.startsWith("/workspace/my-classes/");
  const assessmentsAreCurrent = pathname.startsWith(
    "/workspace/assessments",
  );
  const questionBankIsCurrent = pathname.startsWith("/workspace/question-bank");
  const assignedAreCurrent = pathname.startsWith("/workspace/assigned");
  const isStudentAssignmentDetail =
    user.role === "STUDENT" && /^\/workspace\/assigned\/[1-9]\d*$/.test(pathname);
  const curriculumIsCurrent = pathname.startsWith("/workspace/curriculum");
  const schoolSetupIsCurrent = pathname.startsWith("/workspace/school-setup");
  const usersAreCurrent = pathname.startsWith("/workspace/users");
  const reportsAreCurrent = pathname.startsWith("/workspace/reports");
  const parentRequestsAreCurrent = pathname.startsWith(
    "/workspace/parent-requests",
  );
  const mobileNavigationItems = [
    {
      href: "/workspace",
      label: "Dashboard",
      icon: LayoutDashboard,
      isCurrent: workspaceIsCurrent,
      isVisible: true,
    },
    {
      href: "/workspace/my-classes",
      label: "My Classes",
      icon: Users,
      isCurrent: myClassesAreCurrent,
      isVisible: canViewMyClasses,
    },
    {
      href: "/workspace/assessments",
      label: "Assessments",
      icon: ClipboardList,
      isCurrent: assessmentsAreCurrent,
      isVisible: canAuthorAssessments,
    },
    {
      href: "/workspace/question-bank",
      label: "Question Bank",
      icon: BookOpenText,
      isCurrent: questionBankIsCurrent,
      isVisible: canManageQuestionBank,
    },
    {
      href: "/workspace/parent-requests",
      label: "Parent requests",
      icon: Inbox,
      isCurrent: parentRequestsAreCurrent,
      isVisible: canViewParentRequests,
    },
    {
      href: "/workspace/assigned",
      label: "Assigned assessments",
      icon: ClipboardCheck,
      isCurrent: assignedAreCurrent,
      isVisible: canViewAssignedAssessments,
    },
    {
      href: "/workspace/reports",
      label: "Reports",
      icon: FileText,
      isCurrent: reportsAreCurrent,
      isVisible: canViewReports,
    },
    {
      href: "/workspace/users",
      label: "Users",
      icon: Users,
      isCurrent: usersAreCurrent,
      isVisible: canManageUsers,
    },
    {
      href: "/workspace/school-setup",
      label: "School Setup",
      icon: CalendarRange,
      isCurrent: schoolSetupIsCurrent,
      isVisible: canManageSchoolSetup,
    },
    {
      href: "/workspace/curriculum",
      label: "Curriculum",
      icon: GraduationCap,
      isCurrent: curriculumIsCurrent,
      isVisible: canManageCurriculum,
    },
    {
      href: "/workspace/audit-logs", label: "Audit Logs", icon: FileText,
      isCurrent: pathname.startsWith("/workspace/audit-logs"), isVisible: user.role === "ADMIN",
    },
    {
      href: "/workspace/system-health", label: "System Health", icon: Activity,
      isCurrent: systemHealthIsCurrent, isVisible: canViewSystemHealth,
    },
  ].filter((item) => item.isVisible);
  const currentMobileNavigationLabel =
    mobileNavigationItems.find((item) => item.isCurrent)?.label ?? "Dashboard";
  const isTeacherDashboardLanding =
    user.role === "TEACHER" && children === undefined;
  const isAdminDashboardLanding =
    user.role === "ADMIN" && pathname === "/workspace" && children === undefined;
  const isStudentDashboardLanding =
    user.role === "STUDENT" && pathname === "/workspace" && children === undefined;
  const isParentDashboardLanding = user.role === "PARENT" && children === undefined && pathname === "/workspace";
  const isOperationalDashboardLanding =
    isTeacherDashboardLanding || isAdminDashboardLanding || ((user.role === "STUDENT" || user.role === "PARENT") && children === undefined);

  async function handleLogout() {
    if (logoutStartedRef.current) {
      return;
    }

    logoutStartedRef.current = true;
    const succeeded = await logout();

    if (succeeded) {
      setIsLeaving(true);
      router.replace("/login");
      return;
    }

    logoutStartedRef.current = false;
  }

  return (
    <div
      data-workspace-shell
      data-workspace-role={user.role}
      className="flex min-h-svh min-w-0 flex-col overflow-x-clip bg-canvas text-foreground"
    >
      <header className="border-b border-border bg-card dark:bg-raised">
        <div
          data-workspace-header-inner
          className="flex min-h-14 w-full flex-wrap items-center justify-between gap-2 px-4 py-2 sm:min-h-16 sm:gap-3 sm:px-6 sm:py-3 lg:pl-5 lg:pr-10"
        >
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-control bg-primary text-primary-foreground sm:size-10">
              <BookOpenCheck aria-hidden="true" className="size-5" />
            </span>
            <div className="min-w-0">
              <p className="text-base leading-5 font-semibold tracking-tight">SkillTrack</p>
              <p className="hidden truncate text-xs text-muted-foreground sm:block">
                {config.roleLabel} dashboard
              </p>
            </div>
          </div>

          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <div className="hidden min-w-0 text-right sm:block">
              <p className="truncate text-sm font-semibold text-foreground">
                {displayName}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                @{user.username} · {config.roleLabel}
              </p>
            </div>
            <Avatar
              aria-label={`Initials for ${displayName}`}
              className="hidden bg-selection text-selection-foreground after:border-border min-[400px]:flex sm:size-10"
            >
              <AvatarFallback
                data-user-initials={initials}
                aria-hidden="true"
                className="bg-selection font-semibold text-selection-foreground"
              >
                {initials}
              </AvatarFallback>
            </Avatar>
            <NotificationCenter />
            <ThemeToggle className="h-11 w-11" />
            <Button
              data-sign-out
              type="button"
              variant="outline"
              size="lg"
              disabled={logoutPending}
              onClick={() => void handleLogout()}
              className="px-3 sm:min-w-31 sm:px-4"
            >
              <LogOut aria-hidden="true" className="size-4" />
              <span className="hidden sm:inline">
                {logoutPending ? "Signing out…" : "Sign out"}
              </span>
              <span className="sr-only sm:hidden">
                {logoutPending ? "Signing out" : "Sign out"}
              </span>
            </Button>
          </div>
        </div>
      </header>

      <div
        data-workspace-columns
        className="grid w-full min-w-0 flex-1 grid-cols-[minmax(0,1fr)] lg:grid-cols-[15rem_minmax(0,1fr)]"
      >
        <aside className="border-b border-sidebar-border bg-sidebar px-4 py-2 text-sidebar-foreground sm:px-6 lg:border-r lg:border-b-0 lg:px-5 lg:py-7">
          <nav aria-label="Mobile dashboard navigation" className="lg:hidden">
            <DropdownMenu key={pathname}>
              <DropdownMenuTrigger
                render={
                  <Button
                    data-mobile-navigation-trigger
                    type="button"
                    variant="outline"
                    className="min-h-touch w-full justify-start px-3"
                    aria-label={`Open navigation menu. Current page: ${currentMobileNavigationLabel}`}
                  />
                }
              >
                <Menu aria-hidden="true" className="size-4" />
                <span className="min-w-0 flex-1 truncate text-left">
                  {currentMobileNavigationLabel}
                </span>
                <ChevronDown aria-hidden="true" className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                sideOffset={8}
                className="w-[min(22rem,calc(100vw-2rem))] p-2"
              >
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="px-2 py-1.5">
                    {config.roleLabel} navigation
                  </DropdownMenuLabel>
                  {mobileNavigationItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <DropdownMenuItem
                        key={item.href}
                        render={
                          <Link
                            href={item.href}
                            aria-current={item.isCurrent ? "page" : undefined}
                          />
                        }
                        className="min-h-touch cursor-pointer px-3 aria-[current=page]:bg-selection aria-[current=page]:text-selection-foreground"
                      >
                        <Icon aria-hidden="true" className="size-4" />
                        <span className="min-w-0 flex-1 break-words">
                          {item.label}
                        </span>
                        {item.isCurrent ? (
                          <span className="text-xs font-medium text-selection-foreground">
                            Current
                          </span>
                        ) : null}
                      </DropdownMenuItem>
                    );
                  })}
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </nav>
          <nav aria-label="Dashboard navigation" className="hidden lg:block">
            <p className="hidden px-3 text-xs font-semibold tracking-[0.14em] text-muted-foreground uppercase lg:block">
              {config.eyebrow}
            </p>
            <Link
              href="/workspace"
              data-workspace-nav-current
              aria-current={workspaceIsCurrent ? "page" : undefined}
              className="workspace-nav-item lg:mt-3"
            >
              <LayoutDashboard aria-hidden="true" className="size-4" />
              Dashboard
              <span className="ml-auto text-xs font-medium text-sky-700 lg:hidden dark:text-sky-300">
                {config.roleLabel}
              </span>
            </Link>
            {canViewMyClasses ? (
              <Link
                href="/workspace/my-classes"
                data-my-classes-nav
                aria-current={myClassesAreCurrent ? "page" : undefined}
                className="workspace-nav-item mt-1"
              >
                <Users aria-hidden="true" className="size-4" />
                My Classes
              </Link>
            ) : null}
            {canAuthorAssessments ? (
              <Link
                href="/workspace/assessments"
                data-assessments-nav
                aria-current={assessmentsAreCurrent ? "page" : undefined}
                className="workspace-nav-item mt-1"
              >
                <ClipboardList aria-hidden="true" className="size-4" />
                Assessments
              </Link>
            ) : null}
            {canManageQuestionBank ? (
              <Link
                href="/workspace/question-bank"
                data-question-bank-nav
                aria-current={questionBankIsCurrent ? "page" : undefined}
                className="workspace-nav-item mt-1"
              >
                <BookOpenText aria-hidden="true" className="size-4" />
                Question Bank
              </Link>
            ) : null}
            {canViewParentRequests ? (
              <Link
                href="/workspace/parent-requests"
                data-parent-requests-nav
                aria-current={parentRequestsAreCurrent ? "page" : undefined}
                className="workspace-nav-item mt-1"
              >
                <Inbox aria-hidden="true" className="size-4" />
                Parent requests
              </Link>
            ) : null}
            {canViewReports ? (
              <Link
                href="/workspace/reports"
                data-reports-nav
                aria-current={reportsAreCurrent ? "page" : undefined}
                className="workspace-nav-item mt-1"
              >
                <FileText aria-hidden="true" className="size-4" />
                Reports
              </Link>
            ) : null}
            {canViewAssignedAssessments ? (
              <Link
                href="/workspace/assigned"
                data-assigned-nav
                aria-current={assignedAreCurrent ? "page" : undefined}
                className="workspace-nav-item mt-1"
              >
                <ClipboardCheck aria-hidden="true" className="size-4" />
                Assigned assessments
              </Link>
            ) : null}
            {canManageUsers ? (
              <Link
                href="/workspace/users"
                data-users-nav
                aria-current={usersAreCurrent ? "page" : undefined}
                className="workspace-nav-item mt-1"
              >
                <Users aria-hidden="true" className="size-4" />
                Users
              </Link>
            ) : null}
            {canManageSchoolSetup ? (
              <Link
                href="/workspace/school-setup"
                data-school-setup-nav
                aria-current={schoolSetupIsCurrent ? "page" : undefined}
                className="workspace-nav-item mt-1"
              >
                <CalendarRange aria-hidden="true" className="size-4" />
                School Setup
              </Link>
            ) : null}
            {canManageCurriculum ? (
              <Link
                href="/workspace/curriculum"
                data-curriculum-nav
                aria-current={curriculumIsCurrent ? "page" : undefined}
                className="workspace-nav-item mt-1"
              >
                <GraduationCap aria-hidden="true" className="size-4" />
                Curriculum
              </Link>
            ) : null}
            {user.role === "ADMIN" ? <Link href="/workspace/audit-logs" data-audit-logs-nav
              aria-current={pathname.startsWith("/workspace/audit-logs") ? "page" : undefined}
              className="workspace-nav-item mt-1">
              <FileText aria-hidden="true" className="size-4" />Audit Logs
            </Link> : null}
            {canViewSystemHealth ? (
              <Link href="/workspace/system-health" data-system-health-nav
                aria-current={systemHealthIsCurrent ? "page" : undefined}
                className="workspace-nav-item mt-1">
                <Activity aria-hidden="true" className="size-4" />System Health
              </Link>
            ) : null}
          </nav>
        </aside>

        <main
          className={`min-w-0 px-4 sm:px-6 ${(isTeacherDashboardLanding || isParentDashboardLanding || isAdminDashboardLanding)
            ? "py-6 lg:px-7"
            : isStudentDashboardLanding ? "py-3 sm:py-4 lg:px-7 lg:py-6"
              : isWideOperationalPage ? "py-4 sm:py-6 lg:px-8" : "py-6 sm:py-8 lg:px-10 lg:py-10"} ${
            isOperationalDashboardLanding
              ? "bg-canvas"
              : ""
          } ${isStudentAssignmentDetail ? "[&:has(:is([data-assessment-pre-start],[data-assessment-active],[data-assessment-results],[data-assessment-support]))]:py-4 [&:has(:is([data-assessment-pre-start],[data-assessment-active],[data-assessment-results],[data-assessment-support]))]:sm:py-6 [&:has(:is([data-assessment-pre-start],[data-assessment-active],[data-assessment-results],[data-assessment-support]))]:lg:px-8" : ""}`}
        >
          <div
            data-workspace-content
            className={`op-layout ${isWideOperationalPage
              ? "op-layout-wide"
              : isOperationalDashboardLanding
                ? isTeacherDashboardLanding || isStudentDashboardLanding || isParentDashboardLanding || isAdminDashboardLanding ? "mx-auto max-w-[101rem]" : "mx-auto max-w-[90rem]"
                : "op-layout-standard"} ${isStudentAssignmentDetail ? "[&:has(:is([data-assessment-pre-start],[data-assessment-active],[data-assessment-results],[data-assessment-support]))]:mx-0 [&:has(:is([data-assessment-pre-start],[data-assessment-active],[data-assessment-results],[data-assessment-support]))]:max-w-[100rem]" : ""}`}
          >
            {children === undefined ? (
              <>
            <section className={`border-b border-sky-100 dark:border-sky-900/40 ${isStudentDashboardLanding ? "pb-2 sm:pb-3 lg:flex lg:flex-wrap lg:items-start lg:justify-between lg:gap-4 lg:pb-6" : isParentDashboardLanding ? "pb-3 sm:pb-4" : "pb-5 sm:pb-6"} ${
              isTeacherDashboardLanding ? "flex flex-wrap items-start justify-between gap-4" : ""
            }`}>
              <div className={isTeacherDashboardLanding ? "min-w-0 max-w-3xl flex-1 basis-72" : isStudentDashboardLanding ? "min-w-0 max-w-3xl lg:flex-1 lg:basis-72" : "max-w-3xl"}>
                <p className="text-xs font-semibold tracking-[0.14em] text-sky-800 uppercase dark:text-sky-300">
                  {config.eyebrow}
                </p>
                <h1 className={`mt-2 text-welcome-heading text-balance [overflow-wrap:anywhere] ${isStudentDashboardLanding || isParentDashboardLanding ? "max-lg:mt-1 max-lg:tracking-tight max-sm:text-xl sm:max-lg:text-2xl" : ""}`}>
                  Welcome back, {greetingName}.
                </h1>
                <p className={`mt-3 max-w-2xl text-sm leading-6 text-muted-foreground ${isStudentDashboardLanding || isParentDashboardLanding ? "max-lg:mt-1 max-lg:leading-5 lg:text-base" : "sm:text-base"}`}>
                  {config.description}
                </p>
              </div>
              {isTeacherDashboardLanding ? <TeacherAiAvailability key={user.id} /> : null}
            </section>

            {user.role === "TEACHER" ? (
              <TeacherDashboardSummaryPanel key={user.id} />
            ) : null}

            {user.role === "ADMIN" ? (
              <AdminDashboardSummaryPanel recentActivity={<AdminRecentActivity />} />
            ) : null}

            {user.role === "STUDENT" ? (
              <section aria-labelledby="workspace-summary-heading" className="mt-2 sm:mt-3">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                  <p className="text-xs font-semibold tracking-[0.12em] text-sky-800 uppercase dark:text-sky-300">
                    Live summary
                  </p>
                  <h2 id="workspace-summary-heading" className="text-lg font-semibold tracking-tight text-foreground sm:text-xl">
                    Assessment progress
                  </h2>
                </div>
                <div className="mt-2">
                  <StudentDashboardSummaryPanel key={user.id} learningTools={<ToolsSection role="STUDENT" />} />
                </div>
              </section>
            ) : null}

            {user.role === "PARENT" ? (
              <ParentDashboardSummaryPanel />
            ) : null}

            <section
              aria-labelledby="identity-heading"
              className={`border-t border-border/80 ${isStudentDashboardLanding || isParentDashboardLanding ? "mt-4 pt-3" : "mt-10 pt-6"}`}
            >
              <div className="flex items-center gap-3">
                <Avatar
                  aria-label={`Initials for ${displayName}`}
                  className="bg-sky-100 text-sky-900 after:border-sky-200 dark:bg-sky-900/40 dark:text-sky-200 dark:after:border-sky-800/60"
                >
                  <AvatarFallback
                    aria-hidden="true"
                    className="bg-sky-100 font-semibold text-sky-900 dark:bg-sky-900/40 dark:text-sky-200"
                  >
                    {initials}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <h2 id="identity-heading" className="font-semibold">
                    Account details
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    You are signed in to your SkillTrack account.
                  </p>
                </div>
              </div>

              <dl className={`grid sm:grid-cols-3 ${isStudentDashboardLanding || isParentDashboardLanding ? "mt-2 gap-x-5 gap-y-2" : "mt-4 gap-x-8 gap-y-3"}`}>
                {fullName ? (
                  <div>
                    <dt className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                      Full name
                    </dt>
                    <dd className="mt-1 break-words text-sm font-medium text-foreground">
                      {fullName}
                    </dd>
                  </div>
                ) : null}
                <div>
                  <dt className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    Username
                  </dt>
                  <dd className="mt-1 break-all text-sm font-medium text-foreground">
                    {user.username}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    Role
                  </dt>
                  <dd className="mt-1 text-sm font-medium text-foreground">
                    {config.roleLabel}
                  </dd>
                </div>
              </dl>
            </section>

            {sessionError ? (
              <p
                role="alert"
                aria-live="assertive"
                className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-5 text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200"
              >
                {sessionError}
              </p>
            ) : null}

              </>
            ) : (
              children
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
