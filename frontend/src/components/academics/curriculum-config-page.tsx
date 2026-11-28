"use client";

import { BookOpen, GraduationCap, Layers, Lightbulb, ListTree } from "lucide-react";

import { CurriculumConfigPageShell } from "@/components/academics/curriculum-config-page-shell";
import {
  CURRICULUM_TABS_LIST_SURFACE,
  CURRICULUM_TABS_TAB_SURFACE,
} from "@/components/academics/curriculum-surfaces";
import { CurriculumOfferingsSection } from "@/components/academics/sections/curriculum-offerings-section";
import { FrameworksSection } from "@/components/academics/sections/frameworks-section";
import { GradeLevelsSection } from "@/components/academics/sections/grade-levels-section";
import { SkillsSection } from "@/components/academics/sections/skills-section";
import { SubjectsSection } from "@/components/academics/sections/subjects-section";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs";

const SECTIONS = [
  { value: "grade-levels", label: "Grade Levels", icon: GraduationCap },
  { value: "subjects", label: "Subjects", icon: BookOpen },
  { value: "frameworks", label: "Curriculum Programs", icon: Layers },
  { value: "curriculum-offerings", label: "Subjects by Grade", icon: ListTree },
  { value: "skills", label: "Skills", icon: Lightbulb },
] as const;

export function CurriculumConfigPage() {
  return (
    <CurriculumConfigPageShell>
      <Tabs defaultValue="grade-levels">
        <TabsList
          scrollable
          aria-label="Curriculum configuration sections"
          className={CURRICULUM_TABS_LIST_SURFACE}
        >
          {SECTIONS.map(({ value, label, icon: Icon }) => (
            <TabsTab key={value} value={value} className={CURRICULUM_TABS_TAB_SURFACE}>
              <Icon aria-hidden="true" className="size-4" />
              {label}
            </TabsTab>
          ))}
        </TabsList>

        <TabsPanel value="grade-levels" className="mt-4">
          <GradeLevelsSection />
        </TabsPanel>
        <TabsPanel value="subjects" className="mt-4">
          <SubjectsSection />
        </TabsPanel>
        <TabsPanel value="frameworks" className="mt-4">
          <FrameworksSection />
        </TabsPanel>
        <TabsPanel value="curriculum-offerings" className="mt-4">
          <CurriculumOfferingsSection />
        </TabsPanel>
        <TabsPanel value="skills" className="mt-4">
          <SkillsSection />
        </TabsPanel>
      </Tabs>
    </CurriculumConfigPageShell>
  );
}
