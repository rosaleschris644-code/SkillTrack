import type { Metadata } from "next";
import { AuditLogsPage } from "@/components/admin/audit-logs-page";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";
export const metadata: Metadata = { title: "Audit Logs | SkillTrack" };
export default function AuditLogsRoute() { return <WorkspaceShell><AuditLogsPage /></WorkspaceShell>; }
