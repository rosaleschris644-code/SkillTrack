"use client";

import { ShieldX } from "lucide-react";
import Link from "next/link";

import { useAuth } from "@/components/auth/use-auth";

export function AssessmentAuthoringGate({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user } = useAuth();
  const isAllowed = user?.role === "TEACHER" || user?.role === "ADMIN";

  if (isAllowed) {
    return children;
  }

  return (
    <section
      data-assessment-authoring-unavailable
      className="rounded-[2rem] border border-sky-100 bg-white px-6 py-12 text-center shadow-[0_28px_70px_-42px_rgba(8,47,73,0.45)] sm:px-10"
    >
      <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-sky-100 text-sky-800">
        <ShieldX aria-hidden="true" className="size-6" />
      </span>
      <h1 className="mt-5 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
        Assessment authoring is unavailable.
      </h1>
      <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-slate-600 sm:text-base">
        Assessment authoring is available only to teachers and administrators.
        Your account remains protected by the server&apos;s authorization rules.
      </p>
      <Link
        href="/workspace"
        className="mt-6 inline-flex min-h-11 items-center justify-center rounded-xl bg-sky-900 px-5 text-sm font-semibold text-white outline-none transition hover:bg-sky-800 focus-visible:ring-3 focus-visible:ring-sky-500/30"
      >
        Return to workspace
      </Link>
    </section>
  );
}
