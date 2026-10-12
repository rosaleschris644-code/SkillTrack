import type { Metadata } from "next";
import { TeacherMyClassesGate } from "@/components/academics/teacher-my-classes-gate";
import { TeacherMyClassesPage } from "@/components/academics/teacher-my-classes-page";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";

export const metadata: Metadata = { title: "My Classes | SkillTrack", description: "View your assigned teaching classes and current student rosters." };

export default function MyClassesPage() {
  return <WorkspaceShell><TeacherMyClassesGate><TeacherMyClassesPage /></TeacherMyClassesGate></WorkspaceShell>;
}
