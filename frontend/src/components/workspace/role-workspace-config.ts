import type { SkillTrackRole } from "@/lib/auth/types";

export interface RoleWorkspaceConfig {
  roleLabel: string;
  eyebrow: string;
  description: string;
}

export const ROLE_WORKSPACE_CONFIG = {
  ADMIN: {
    roleLabel: "Administrator",
    eyebrow: "Admin dashboard",
    description: "Manage your school's setup, users, and curriculum.",
  },
  TEACHER: {
    roleLabel: "Teacher",
    eyebrow: "Teacher dashboard",
    description:
      "Review assessment activity and continue your teaching tasks.",
  },
  STUDENT: {
    roleLabel: "Student",
    eyebrow: "Student dashboard",
    description:
      "Check your assessment progress and continue your learning.",
  },
  PARENT: {
    roleLabel: "Parent",
    eyebrow: "Parent dashboard",
    description:
      "Access approved reports and stay informed about your learner's progress.",
  },
} satisfies Record<SkillTrackRole, RoleWorkspaceConfig>;
