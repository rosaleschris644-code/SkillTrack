import type { Metadata } from "next";
import { SystemHealthPage } from "@/components/admin/system-health-page";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";

export const metadata: Metadata = { title: "System Health | SkillTrack" };

export default function SystemHealthRoute() {
  return <WorkspaceShell><SystemHealthPage /></WorkspaceShell>;
}
