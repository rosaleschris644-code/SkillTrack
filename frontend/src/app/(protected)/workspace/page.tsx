import type { Metadata } from "next";

import { WorkspaceShell } from "@/components/workspace/workspace-shell";

export const metadata: Metadata = {
  title: "Dashboard | SkillTrack",
  description: "Open the role-aware SkillTrack dashboard for your available tools and summaries.",
};

export default function WorkspacePage() {
  return <WorkspaceShell />;
}
