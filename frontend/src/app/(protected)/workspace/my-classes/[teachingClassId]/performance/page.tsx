import type { Metadata } from "next";
import { TeacherMyClassesGate } from "@/components/academics/teacher-my-classes-gate";
import { TeacherClassPerformancePage } from "@/components/academics/teacher-class-performance-page";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";

export const metadata: Metadata = { title: "Class Assessment Performance | SkillTrack", description: "Review assessment-specific class skill performance." };

export default async function ClassPerformancePage({ params }: { params: Promise<{ teachingClassId: string }> }) {
  const { teachingClassId } = await params;
  return <WorkspaceShell><TeacherMyClassesGate><TeacherClassPerformancePage teachingClassId={teachingClassId} /></TeacherMyClassesGate></WorkspaceShell>;
}
