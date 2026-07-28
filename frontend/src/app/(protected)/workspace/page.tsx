import type { Metadata } from "next";

import { WorkspacePlaceholder } from "@/components/auth/workspace-placeholder";

export const metadata: Metadata = {
  title: "Workspace | SkillTrack",
  description: "Protected SkillTrack workspace foundation.",
};

export default function WorkspacePage() {
  return <WorkspacePlaceholder />;
}
