import type { Metadata } from "next";
import { TeacherMyClassesGate } from "@/components/academics/teacher-my-classes-gate";
import { TeacherClassRosterPage } from "@/components/academics/teacher-class-roster-page";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";

export const metadata: Metadata = { title: "Class Roster | SkillTrack", description: "View the current read-only student roster for an assigned class." };

export default async function ClassRosterPage({ params }: { params: Promise<{ teachingClassId: string }> }) {
  const { teachingClassId } = await params;
  return <WorkspaceShell><TeacherMyClassesGate><TeacherClassRosterPage teachingClassId={teachingClassId} /></TeacherMyClassesGate></WorkspaceShell>;
}
