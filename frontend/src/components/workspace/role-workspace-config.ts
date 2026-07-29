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
  plannedModules: readonly [PlannedModule, PlannedModule, PlannedModule];
}

export const ROLE_WORKSPACE_CONFIG = {
  ADMIN: {
    roleLabel: "Administrator",
    eyebrow: "Platform foundation",
    heading: "Manage the SkillTrack foundation.",
    description:
      "Your workspace will support user access, assessment governance, and platform oversight as the system grows.",
    plannedModules: [
      {
        name: "User access",
        description: "Manage approved accounts and role assignments.",
      },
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
    eyebrow: "Teaching workspace",
    heading: "Prepare clearer learning decisions.",
    description:
      "Your workspace will support assessment creation, student skill review, and teacher-approved recommendations.",
    plannedModules: [
      {
        name: "Assessment authoring",
        description:
          "Draft metadata, questions, and answer choices are available for assessments you own.",
      },
      {
        name: "Student skill progress",
        description:
          "Review evidence of student strengths and development areas.",
      },
      {
        name: "Recommendation review",
        description:
          "Approve or revise AI-assisted learning recommendations.",
      },
    ],
  },
  STUDENT: {
    roleLabel: "Student",
    eyebrow: "Learning workspace",
    heading: "Understand your developing skills.",
    description:
      "Your workspace will help you complete assigned assessments and review teacher-approved learning guidance.",
    plannedModules: [
      {
        name: "Assigned assessments",
        description: "View and complete assessments assigned by teachers.",
      },
      {
        name: "Skill progress",
        description:
          "Review understandable summaries of your developing skills.",
      },
      {
        name: "Learning recommendations",
        description: "See guidance reviewed and approved by your teacher.",
      },
    ],
  },
  PARENT: {
    roleLabel: "Parent",
    eyebrow: "Family workspace",
    heading: "Stay informed about learner progress.",
    description:
      "Your workspace will provide clear, teacher-reviewed progress information for the learner connected to your account.",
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
