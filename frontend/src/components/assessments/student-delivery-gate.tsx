"use client";

import { ShieldX } from "lucide-react";
import Link from "next/link";

import { useAuth } from "@/components/auth/use-auth";
import { buttonVariants } from "@/components/ui/button";
import { OperationalPage } from "@/components/workspace/operational-page";

export function StudentDeliveryGate({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user } = useAuth();
  const isAllowed = user?.role === "STUDENT";

  if (isAllowed) {
    return children;
  }

  return (
    <OperationalPage
      headingId="student-delivery-denial-title"
      title="Assigned assessments are unavailable."
      actions={<Link href="/workspace" className={buttonVariants({ variant: "outline" })}>Return to workspace</Link>}
    >
      <div data-student-delivery-unavailable className="op-surface flex items-center gap-3 p-4 sm:gap-4 sm:p-6">
        <span className="grid size-9 shrink-0 place-items-center rounded-control bg-muted text-primary sm:size-11">
          <ShieldX aria-hidden="true" className="size-5" />
        </span>
        <p className="text-sm leading-6 text-muted-foreground">
          Assigned assessments are available only to students.
        </p>
      </div>
    </OperationalPage>
  );
}
