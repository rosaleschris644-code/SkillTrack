"use client";

import { useRef, useState } from "react";
import {
  ArrowRight,
  BookOpenCheck,
  BookOpenText,
  CalendarRange,
  ChevronDown,
  CircleDashed,
  ClipboardCheck,
  ClipboardList,
  FileText,
  GraduationCap,
  Inbox,
  LayoutDashboard,
  LogOut,
  Menu,
  Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

import { useAuth } from "@/components/auth/use-auth";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import {
  ROLE_WORKSPACE_CONFIG,
  type RoleWorkspaceConfig,
} from "@/components/workspace/role-workspace-config";
import { StudentDashboardSummaryPanel } from "@/components/workspace/student-dashboard-summary";
import { TeacherDashboardSummaryPanel } from "@/components/workspace/teacher-dashboard-summary";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { SafeUser } from "@/lib/auth/types";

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
}

const WORKSPACE_TOOLS: Record<SafeUser["role"], readonly WorkspaceTool[]> = {
  ADMIN: [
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
        "Manage frameworks, grade levels, subjects, and curriculum offerings.",
      ctaLabel: "Manage curriculum",
      href: "/workspace/curriculum",
    },
  ],
  TEACHER: [
    {
      icon: ClipboardList,
      title: "Assessments",
      description: "Create, manage, assign, and review assessments.",
      ctaLabel: "Open assessments",
      href: "/workspace/assessments",
    },
    {
      icon: Inbox,
      title: "Parent requests",
      description: "Review parent requests for learner report access.",
      ctaLabel: "Review requests",
      href: "/workspace/parent-requests",
    },
  ],
  STUDENT: [
    {
      icon: ClipboardCheck,
      title: "Assigned assessments",
      description: "Complete assigned assessments and review submitted results.",
      ctaLabel: "View assigned assessments",
      href: "/workspace/assigned",
    },
  ],
  PARENT: [
    {
      icon: FileText,
      title: "Reports",
      description: "Request and review approved learner assessment reports.",
      ctaLabel: "View reports",
      href: "/workspace/reports",
    },
  ],
};

const TOOLS_SECTION_HEADING: Record<SafeUser["role"], string> = {
  ADMIN: "Administration tools",
  TEACHER: "Teaching tools",
  STUDENT: "Learning tools",
  PARENT: "Family tools",
};

function CapabilityCard({ tool }: { tool: WorkspaceTool }) {
  const Icon = tool.icon;
  return (
    <Card
      data-workspace-tool
      className="gap-0 rounded-2xl border border-sky-100 bg-card py-0 shadow-[0_18px_42px_-32px_rgba(8,47,73,0.45)] ring-0 dark:border-sky-900/40 dark:shadow-none"
    >
      <CardHeader className="gap-4 px-5 pt-5 pb-3">
        <span className="flex size-10 items-center justify-center rounded-xl bg-sky-100 text-sky-800 ring-1 ring-sky-200 dark:bg-sky-900/40 dark:text-sky-200 dark:ring-sky-800/60">
          <Icon aria-hidden="true" className="size-5" />
        </span>
        <CardTitle className="text-base font-semibold text-foreground">
          <h3>{tool.title}</h3>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex h-full flex-col px-5 pb-5">
        <CardDescription className="flex-1 leading-6">
          {tool.description}
        </CardDescription>
        <Link
          href={tool.href}
          className="mt-4 inline-flex min-h-10 w-fit items-center gap-2 rounded-xl bg-sky-900 px-4 text-sm font-semibold text-white outline-none transition hover:bg-sky-800 focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:bg-sky-500 dark:text-sky-950 dark:hover:bg-sky-400"
        >
          {tool.ctaLabel}
          <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      </CardContent>
    </Card>
  );
}

function ToolsSection({ role }: { role: SafeUser["role"] }) {
  const tools = WORKSPACE_TOOLS[role];

  return (
    <section
      data-dashboard-capabilities
      aria-labelledby="workspace-tools-heading"
      className="mt-7 sm:mt-8"
    >
      <p className="text-sm font-semibold text-sky-800 dark:text-sky-300">
        Available now
      </p>
      <h2
        id="workspace-tools-heading"
        className="mt-1 text-xl font-semibold tracking-tight text-foreground sm:text-2xl"
      >
        {TOOLS_SECTION_HEADING[role]}
      </h2>
      <div
        className={
          tools.length > 1
            ? "mt-5 grid items-stretch gap-4 sm:grid-cols-2"
            : "mt-5 grid items-stretch gap-4 sm:max-w-md"
        }
      >
        {tools.map((tool) => (
          <CapabilityCard key={tool.title} tool={tool} />
        ))}
      </div>
    </section>
  );
}

function PlannedModules({
  modules,
}: {
  modules: RoleWorkspaceConfig["plannedModules"];
}) {
  return (
    <section
      data-planned-modules
      aria-labelledby="planned-modules-heading"
      className="mt-10 border-t border-sky-100 pt-7 dark:border-sky-900/40"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold tracking-[0.12em] text-muted-foreground uppercase">
            Looking ahead
          </p>
          <h2
            id="planned-modules-heading"
            className="mt-1 text-lg font-semibold tracking-tight text-foreground"
          >
            Planned modules
          </h2>
        </div>
        <p className="max-w-md text-sm leading-6 text-muted-foreground">
          These features are planned for a future SkillTrack update.
        </p>
      </div>

      <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {modules.map((module) => (
          <li
            key={module.name}
            data-planned-module
            className="flex min-w-0 gap-3 rounded-xl border border-dashed border-border/80 bg-muted/25 px-4 py-4"
          >
            <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-background text-muted-foreground ring-1 ring-border">
              <CircleDashed aria-hidden="true" className="size-4" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h3 className="break-words text-sm font-semibold text-foreground">
                  {module.name}
                </h3>
                <span className="text-xs font-medium text-muted-foreground">
                  Planned
                </span>
              </div>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                {module.description}
              </p>
            </div>
          </li>
        ))}
      </ul>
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
      <main className="flex min-h-svh items-center justify-center bg-sky-50 px-5 text-foreground dark:bg-background">
        <p role="status" className="max-w-md text-center text-sm text-muted-foreground">
          Verified dashboard identity is unavailable. Please return to sign in.
        </p>
      </main>
    );
  }

  const config = ROLE_WORKSPACE_CONFIG[user.role];
  const displayName = getDisplayName(user);
  const fullName = [user.first_name.trim(), user.last_name.trim()]
    .filter(Boolean)
    .join(" ");
  const initials = getInitials(user);
  const logoutPending = isLoggingOut || isLeaving;
  const canAuthorAssessments = user.role === "TEACHER";
  const canManageQuestionBank = user.role === "TEACHER";
  const canViewAssignedAssessments = user.role === "STUDENT";
  const canManageCurriculum = user.role === "ADMIN";
  const canManageSchoolSetup = user.role === "ADMIN";
  const canManageUsers = user.role === "ADMIN";
  const canViewReports = user.role === "PARENT";
  const canViewParentRequests = user.role === "TEACHER";
  const workspaceIsCurrent = pathname === "/workspace";
  const assessmentsAreCurrent = pathname.startsWith(
    "/workspace/assessments",
  );
  const questionBankIsCurrent = pathname.startsWith("/workspace/question-bank");
  const assignedAreCurrent = pathname.startsWith("/workspace/assigned");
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
  ].filter((item) => item.isVisible);
  const currentMobileNavigationLabel =
    mobileNavigationItems.find((item) => item.isCurrent)?.label ?? "Dashboard";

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
      className="flex min-h-svh flex-col overflow-x-hidden bg-sky-50 text-foreground dark:bg-background"
      style={{ fontFamily: "var(--font-geist-sans), sans-serif" }}
    >
      <header className="border-b border-sky-100 bg-white/90 shadow-sm backdrop-blur dark:border-border dark:bg-card/80">
        <div
          data-workspace-header-inner
          className="flex min-h-14 w-full items-center justify-between gap-2 px-4 py-2 sm:min-h-16 sm:gap-3 sm:px-6 sm:py-3 lg:px-8"
        >
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-sky-900 text-white shadow-sm sm:size-10 sm:rounded-2xl dark:bg-sky-500/90 dark:text-sky-950">
              <BookOpenCheck aria-hidden="true" className="size-5" />
            </span>
            <div className="min-w-0">
              <p className="font-semibold tracking-tight">SkillTrack</p>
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
              className="bg-sky-100 text-sky-900 after:border-sky-200 sm:size-10 dark:bg-sky-900/40 dark:text-sky-200 dark:after:border-sky-800/60"
            >
              <AvatarFallback
                data-user-initials={initials}
                aria-hidden="true"
                className="bg-sky-100 font-semibold text-sky-900 dark:bg-sky-900/40 dark:text-sky-200"
              >
                {initials}
              </AvatarFallback>
            </Avatar>
            <ThemeToggle className="h-11 w-11" />
            <Button
              data-sign-out
              type="button"
              variant="outline"
              size="lg"
              disabled={logoutPending}
              onClick={() => void handleLogout()}
              className="h-11 rounded-xl px-3 sm:min-w-31 sm:px-4"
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
        className="grid w-full flex-1 lg:grid-cols-[15rem_minmax(0,1fr)]"
      >
        <aside className="border-b border-sky-100 bg-white/70 px-4 py-2 sm:px-6 lg:border-r lg:border-b-0 lg:px-5 lg:py-7 dark:border-border dark:bg-card/40">
          <nav aria-label="Mobile dashboard navigation" className="lg:hidden">
            <DropdownMenu key={pathname}>
              <DropdownMenuTrigger
                render={
                  <Button
                    data-mobile-navigation-trigger
                    type="button"
                    variant="outline"
                    className="h-11 w-full justify-start rounded-xl bg-background px-3"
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
                        className="min-h-11 cursor-pointer gap-3 rounded-lg px-3 py-2.5"
                      >
                        <Icon aria-hidden="true" className="size-4" />
                        <span className="min-w-0 flex-1 break-words">
                          {item.label}
                        </span>
                        {item.isCurrent ? (
                          <span className="text-xs font-medium text-sky-700 dark:text-sky-300">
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
              className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold outline-none transition focus-visible:ring-3 focus-visible:ring-sky-500/30 lg:mt-3 ${
                workspaceIsCurrent
                  ? "bg-sky-100 text-sky-950 ring-1 ring-sky-200 dark:bg-sky-500/15 dark:text-sky-200 dark:ring-sky-500/30"
                  : "text-muted-foreground hover:bg-sky-50 hover:text-sky-950 dark:hover:bg-sky-500/10 dark:hover:text-sky-200"
              }`}
            >
              <LayoutDashboard aria-hidden="true" className="size-4" />
              Dashboard
              <span className="ml-auto text-xs font-medium text-sky-700 lg:hidden dark:text-sky-300">
                {config.roleLabel}
              </span>
            </Link>
            {canAuthorAssessments ? (
              <Link
                href="/workspace/assessments"
                data-assessments-nav
                aria-current={assessmentsAreCurrent ? "page" : undefined}
                className={`mt-1 flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold outline-none transition focus-visible:ring-3 focus-visible:ring-sky-500/30 ${
                  assessmentsAreCurrent
                    ? "bg-sky-100 text-sky-950 ring-1 ring-sky-200 dark:bg-sky-500/15 dark:text-sky-200 dark:ring-sky-500/30"
                    : "text-muted-foreground hover:bg-sky-50 hover:text-sky-950 dark:hover:bg-sky-500/10 dark:hover:text-sky-200"
                }`}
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
                className={`mt-1 flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold outline-none transition focus-visible:ring-3 focus-visible:ring-sky-500/30 ${
                  questionBankIsCurrent
                    ? "bg-sky-100 text-sky-950 ring-1 ring-sky-200 dark:bg-sky-500/15 dark:text-sky-200 dark:ring-sky-500/30"
                    : "text-muted-foreground hover:bg-sky-50 hover:text-sky-950 dark:hover:bg-sky-500/10 dark:hover:text-sky-200"
                }`}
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
                className={`mt-1 flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold outline-none transition focus-visible:ring-3 focus-visible:ring-sky-500/30 ${
                  parentRequestsAreCurrent
                    ? "bg-sky-100 text-sky-950 ring-1 ring-sky-200 dark:bg-sky-500/15 dark:text-sky-200 dark:ring-sky-500/30"
                    : "text-muted-foreground hover:bg-sky-50 hover:text-sky-950 dark:hover:bg-sky-500/10 dark:hover:text-sky-200"
                }`}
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
                className={`mt-1 flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold outline-none transition focus-visible:ring-3 focus-visible:ring-sky-500/30 ${
                  reportsAreCurrent
                    ? "bg-sky-100 text-sky-950 ring-1 ring-sky-200 dark:bg-sky-500/15 dark:text-sky-200 dark:ring-sky-500/30"
                    : "text-muted-foreground hover:bg-sky-50 hover:text-sky-950 dark:hover:bg-sky-500/10 dark:hover:text-sky-200"
                }`}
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
                className={`mt-1 flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold outline-none transition focus-visible:ring-3 focus-visible:ring-sky-500/30 ${
                  assignedAreCurrent
                    ? "bg-sky-100 text-sky-950 ring-1 ring-sky-200 dark:bg-sky-500/15 dark:text-sky-200 dark:ring-sky-500/30"
                    : "text-muted-foreground hover:bg-sky-50 hover:text-sky-950 dark:hover:bg-sky-500/10 dark:hover:text-sky-200"
                }`}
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
                className={`mt-1 flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold outline-none transition focus-visible:ring-3 focus-visible:ring-sky-500/30 ${
                  usersAreCurrent
                    ? "bg-sky-100 text-sky-950 ring-1 ring-sky-200 dark:bg-sky-500/15 dark:text-sky-200 dark:ring-sky-500/30"
                    : "text-muted-foreground hover:bg-sky-50 hover:text-sky-950 dark:hover:bg-sky-500/10 dark:hover:text-sky-200"
                }`}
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
                className={`mt-1 flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold outline-none transition focus-visible:ring-3 focus-visible:ring-sky-500/30 ${
                  schoolSetupIsCurrent
                    ? "bg-sky-100 text-sky-950 ring-1 ring-sky-200 dark:bg-sky-500/15 dark:text-sky-200 dark:ring-sky-500/30"
                    : "text-muted-foreground hover:bg-sky-50 hover:text-sky-950 dark:hover:bg-sky-500/10 dark:hover:text-sky-200"
                }`}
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
                className={`mt-1 flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold outline-none transition focus-visible:ring-3 focus-visible:ring-sky-500/30 ${
                  curriculumIsCurrent
                    ? "bg-sky-100 text-sky-950 ring-1 ring-sky-200 dark:bg-sky-500/15 dark:text-sky-200 dark:ring-sky-500/30"
                    : "text-muted-foreground hover:bg-sky-50 hover:text-sky-950 dark:hover:bg-sky-500/10 dark:hover:text-sky-200"
                }`}
              >
                <GraduationCap aria-hidden="true" className="size-4" />
                Curriculum
              </Link>
            ) : null}
          </nav>
        </aside>

        <main className="min-w-0 px-4 py-6 sm:px-6 sm:py-8 lg:px-10 lg:py-10">
          <div className="mx-auto max-w-6xl">
            {children === undefined ? (
              <>
            <section className="border-b border-sky-100 pb-7 sm:pb-8 dark:border-sky-900/40">
              <div className="max-w-3xl">
                <Badge
                  variant="outline"
                  className="border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/60 dark:bg-sky-950/40 dark:text-sky-300"
                >
                  {config.eyebrow}
                </Badge>
                <h1 className="mt-4 text-3xl font-semibold tracking-[-0.03em] text-balance sm:text-4xl">
                  {config.heading}
                </h1>
                <p className="mt-4 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
                  {config.description}
                </p>
              </div>
            </section>

            <ToolsSection role={user.role} />

            {user.role === "TEACHER" ? (
              <section aria-labelledby="workspace-summary-heading" className="mt-8">
                <p className="text-sm font-semibold text-sky-800 dark:text-sky-300">
                  Your dashboard at a glance
                </p>
                <h2
                  id="workspace-summary-heading"
                  className="mt-1 text-xl font-semibold tracking-tight text-foreground sm:text-2xl"
                >
                  Live summary
                </h2>
                <div className="mt-5">
                  <TeacherDashboardSummaryPanel />
                </div>
              </section>
            ) : null}

            {user.role === "STUDENT" ? (
              <section aria-labelledby="workspace-summary-heading" className="mt-8">
                <p className="text-sm font-semibold text-sky-800 dark:text-sky-300">
                  Your dashboard at a glance
                </p>
                <h2
                  id="workspace-summary-heading"
                  className="mt-1 text-xl font-semibold tracking-tight text-foreground sm:text-2xl"
                >
                  Live summary
                </h2>
                <div className="mt-5">
                  <StudentDashboardSummaryPanel />
                </div>
              </section>
            ) : null}

            <PlannedModules modules={config.plannedModules} />

            <section
              aria-labelledby="identity-heading"
              className="mt-8 rounded-2xl border border-border bg-card p-5 shadow-[0_18px_42px_-34px_rgba(15,23,42,0.35)] sm:p-6 dark:shadow-none"
            >
              <div className="flex items-center gap-3">
                <Avatar
                  size="lg"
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

              <dl className="mt-5 grid gap-4 border-t border-border pt-5 sm:grid-cols-3">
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

            <p className="mt-6 text-xs leading-5 text-muted-foreground">
              Use the dashboard navigation to access the features available to
              your role.
            </p>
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
