"use client";

import { Fragment } from "react";
import Link from "next/link";
import { useAuth } from "@/components/auth/use-auth";

export function TeacherMyClassesGate({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (user?.role === "TEACHER") {
    // A change of authenticated Teacher must not retain the previous roster.
    return <Fragment key={user.id}>{children}</Fragment>;
  }
  return (
    <section className="rounded-2xl border border-border bg-card px-6 py-10 text-center shadow-sm">
      <h1 className="text-2xl font-semibold tracking-tight">My Classes is unavailable.</h1>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">Assigned classes and student rosters are available only to teachers.</p>
      <Link href="/workspace" className="mt-5 inline-flex min-h-11 items-center rounded-xl px-4 text-sm font-semibold text-sky-900 outline-none hover:bg-sky-50 focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:text-sky-200 dark:hover:bg-sky-950/40">Return to workspace</Link>
    </section>
  );
}
