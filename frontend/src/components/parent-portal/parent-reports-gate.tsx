"use client";

import { ArrowLeft } from "lucide-react";
import { Fragment } from "react";
import Link from "next/link";

import { cn } from "@/lib/utils";

import { useAuth } from "@/components/auth/use-auth";
import { ParentReportStatus } from "@/components/parent-portal/parent-report-status";
import { OperationalPage } from "@/components/workspace/operational-page";
import { buttonVariants } from "@/components/ui/button";

export function ParentReportsGate({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user } = useAuth();
  const isAllowed = user?.role === "PARENT";

  if (isAllowed) {
    return <Fragment key={user.id}>{children}</Fragment>;
  }

  return (
    <OperationalPage
      headingId="parent-reports-denial-heading"
      title="Reports unavailable"
      description="This interface is restricted to the Parent role."
      actions={<Link href="/workspace" className={cn(buttonVariants({ variant: "outline", className: "max-sm:min-h-touch" }))}><ArrowLeft aria-hidden="true" className="size-4" />Return to workspace</Link>}
    >
      <ParentReportStatus title="Parent access required" message="Reports are available only to parents with a verified linked learner." marker={{ "data-parent-reports-unavailable": true }} />
    </OperationalPage>
  );
}
