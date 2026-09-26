"use client";

import { ArrowLeft } from "lucide-react";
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
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs";

export function SchoolSetupPage() {
  return (
    <div data-school-setup-page>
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
            School Setup
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">
            Manage school years, sections, classes, teacher assignments, and
            student enrollment.
          </p>
        </div>
      </section>

      <Tabs defaultValue="school-years" className="mt-4 gap-4">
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
