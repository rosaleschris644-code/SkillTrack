import type { SkillTrackRole } from "@/lib/auth/types";

interface PlannedModule {
  name: string;
  description: string;
}

export interface RoleWorkspaceConfig {
  roleLabel: string;
  eyebrow: string;
  heading: string;
  description: string;
  plannedModules: readonly PlannedModule[];
}

export const ROLE_WORKSPACE_CONFIG = {
  ADMIN: {
    roleLabel: "Administrator",
    eyebrow: "Platform foundation",
    heading: "Manage the SkillTrack foundation.",
    description:
      "Use your dashboard to manage user access and curriculum configuration, and review available administration tools.",
    plannedModules: [
      {
        name: "Assessment governance",
        description:
          "Review assessment standards and platform-wide controls.",
      },
      {
        name: "System reports",
        description: "Review operational and academic reporting summaries.",
      },
    ],
  },
  TEACHER: {
    roleLabel: "Teacher",
    eyebrow: "Teaching dashboard",
    heading: "Prepare clearer learning decisions.",
    description:
      "Use your dashboard to create and assign assessments, review results, and manage parent report requests.",
    plannedModules: [
      {
        name: "Student skill progress",
        description:
          "Review evidence of student strengths and development areas.",
      },
      {
        name: "Recommendation review",
        description:
          "A dedicated recommendation review list here is planned. For now, open an individual submitted result to approve, edit, or reject its recommendation.",
      },
    ],
  },
  STUDENT: {
    roleLabel: "Student",
    eyebrow: "Learning dashboard",
    heading: "Understand your developing skills.",
    description:
      "Use your dashboard to complete assigned assessments and review submitted results and teacher-approved guidance.",
    plannedModules: [
      {
        name: "Skill progress",
        description:
          "Review understandable summaries of your developing skills.",
      },
      {
        name: "Learning recommendations",
        description:
          "A dedicated learning recommendations list here is planned. For now, open an individual submitted result to view guidance approved by your teacher.",
      },
    ],
  },
  PARENT: {
    roleLabel: "Parent",
    eyebrow: "Family dashboard",
    heading: "Stay informed about learner progress.",
    description:
      "Use your dashboard to request and review approved assessment reports for learners connected to your account.",
    plannedModules: [
      {
        name: "Learner progress",
        description: "Review understandable skill-development summaries.",
      },
      {
        name: "Assessment updates",
        description:
          "See relevant teacher-reviewed assessment information.",
      },
      {
        name: "Learning guidance",
        description:
          "Review recommendations approved by the learner’s teacher.",
      },
    ],
  },
} satisfies Record<SkillTrackRole, RoleWorkspaceConfig>;
