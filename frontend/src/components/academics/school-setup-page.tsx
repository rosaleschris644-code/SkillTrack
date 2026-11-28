"use client";

import { OperationalPage } from "@/components/workspace/operational-page";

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
    <OperationalPage
      title="School Setup"
      description="Manage school years, sections, classes, teacher assignments, and student enrollment."
    >
      <div data-school-setup-page>
        <Tabs defaultValue="school-years" className="gap-4">
          <TabsList
            scrollable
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
    </OperationalPage>
  );
}
