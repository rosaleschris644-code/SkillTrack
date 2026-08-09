"use client";

import { ShieldX } from "lucide-react";
import Link from "next/link";

import { useAuth } from "@/components/auth/use-auth";

export function TeacherParentRequestsGate({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user } = useAuth();
  const isAllowed = user?.role === "TEACHER";

  if (isAllowed) {
    return children;
  }

  return (
    <section
      data-teacher-parent-requests-unavailable
      className="rounded-[2rem] border border-sky-100 bg-card px-6 py-12 text-center shadow-[0_28px_70px_-42px_rgba(8,47,73,0.45)] sm:px-10 dark:border-sky-900/40 dark:shadow-none"
    >
      <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200">
        <ShieldX aria-hidden="true" className="size-6" />
      </span>
      <h1 className="mt-5 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
        Parent requests are unavailable.
      </h1>
      <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-muted-foreground sm:text-base">
        Parent requests are available only to teachers reviewing their own
        assessment results. Your account remains protected by the
        server&apos;s authorization rules.
      </p>
      <Link
        href="/workspace"
        className="mt-6 inline-flex min-h-11 items-center justify-center rounded-xl bg-sky-900 px-5 text-sm font-semibold text-white outline-none transition hover:bg-sky-800 focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:bg-sky-500 dark:text-sky-950 dark:hover:bg-sky-400"
      >
        Return to workspace
      </Link>
    </section>
  );
}
