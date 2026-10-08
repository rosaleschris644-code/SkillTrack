import type { SkillTrackRole } from "@/lib/auth/types";

export interface RoleWorkspaceConfig {
  roleLabel: string;
  eyebrow: string;
  heading: string;
  description: string;
}

export const ROLE_WORKSPACE_CONFIG = {
  ADMIN: {
    roleLabel: "Administrator",
    eyebrow: "School administration",
    heading: "Keep your school structure ready.",
    description:
      "Manage accounts, school setup, and the curriculum teachers use.",
  },
  TEACHER: {
    roleLabel: "Teacher",
    eyebrow: "Teaching",
    heading: "Plan, deliver, and review assessments.",
    description:
      "Create assessments, manage your question bank, and follow up on submitted work and parent requests.",
  },
  STUDENT: {
    roleLabel: "Student",
    eyebrow: "Your learning",
    heading: "Continue your assigned assessments.",
    description:
      "Open assigned work and return to results and teacher-approved guidance when they are available.",
  },
  PARENT: {
    roleLabel: "Parent",
    eyebrow: "Learner reports",
    heading: "Request and review learner reports.",
    description:
      "Access the protected workflow for requesting and viewing approved reports for learners connected to your account.",
  },
} satisfies Record<SkillTrackRole, RoleWorkspaceConfig>;
