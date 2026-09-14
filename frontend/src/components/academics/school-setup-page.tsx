"use client";

import { ArrowLeft, CalendarRange } from "lucide-react";
import Link from "next/link";

import {
  CURRICULUM_TABS_LIST_SURFACE,
  CURRICULUM_TABS_TAB_SURFACE,
} from "@/components/academics/curriculum-surfaces";
import { SectionsSection } from "@/components/academics/sections-section";
import { SchoolYearsPage } from "@/components/academics/school-years-page";
import { StudentEnrollmentsSection } from "@/components/academics/student-enrollments-section";
import { TeachingClassesSection } from "@/components/academics/teaching-classes-section";
import { TeacherClassAssignmentsSection } from "@/components/academics/teacher-class-assignments-section";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs";

export function SchoolSetupPage() {
  return (
    <div data-school-setup-page>
      <Link
        href="/workspace"
        className="inline-flex min-h-11 items-center gap-2 rounded-xl px-2 text-sm font-semibold text-sky-900 outline-none transition hover:bg-white focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:text-sky-200 dark:hover:bg-sky-500/10"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Back to workspace
      </Link>

      <section className="mt-2 overflow-hidden rounded-[2rem] border border-white/90 bg-card px-6 py-7 shadow-[0_28px_70px_-42px_rgba(8,47,73,0.45)] sm:px-8 sm:py-9 dark:border-border dark:shadow-none">
        <div className="max-w-3xl">
          <Badge
            variant="outline"
            className="border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/60 dark:bg-sky-950/40 dark:text-sky-300"
          >
            <CalendarRange aria-hidden="true" className="size-3" />
            School structure
          </Badge>
          <h1 className="mt-4 text-3xl font-semibold tracking-[-0.035em] text-foreground sm:text-4xl">
            School Setup
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
            Manage School Years, Sections, Classes, teacher assignments, and
            Student enrollment records that organize your school.
          </p>
        </div>
      </section>

      <Tabs defaultValue="school-years" className="mt-6 gap-4">
        <TabsList
          aria-label="School Setup sections"
          className={CURRICULUM_TABS_LIST_SURFACE}
        >
          <TabsTab value="school-years" className={CURRICULUM_TABS_TAB_SURFACE}>
            School Years
          </TabsTab>
          <TabsTab value="sections" className={CURRICULUM_TABS_TAB_SURFACE}>
            Sections
          </TabsTab>
          <TabsTab value="classes" className={CURRICULUM_TABS_TAB_SURFACE}>
            Classes
          </TabsTab>
          <TabsTab
            value="teacher-assignments"
            className={CURRICULUM_TABS_TAB_SURFACE}
          >
            Teacher Assignments
          </TabsTab>
          <TabsTab value="student-roster" className={CURRICULUM_TABS_TAB_SURFACE}>
            Student Roster
          </TabsTab>
        </TabsList>

        <TabsPanel value="school-years" keepMounted>
          <SchoolYearsPage />
        </TabsPanel>
        <TabsPanel value="sections" keepMounted>
          <SectionsSection />
        </TabsPanel>
        <TabsPanel value="classes" keepMounted>
          <TeachingClassesSection />
        </TabsPanel>
        <TabsPanel value="teacher-assignments" keepMounted>
          <TeacherClassAssignmentsSection />
        </TabsPanel>
        <TabsPanel value="student-roster" keepMounted>
          <StudentEnrollmentsSection />
        </TabsPanel>
      </Tabs>
    </div>
  );
}
