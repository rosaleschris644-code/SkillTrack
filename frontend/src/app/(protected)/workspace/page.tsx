import type { Metadata } from "next";

import { WorkspaceShell } from "@/components/workspace/workspace-shell";

export const metadata: Metadata = {
  title: "Workspace | SkillTrack",
  description: "Role-aware SkillTrack workspace foundation.",
};

export default function WorkspacePage() {
  return <WorkspaceShell />;
}
