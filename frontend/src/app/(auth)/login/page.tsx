import type { Metadata } from "next";
import { BookOpenCheck, BrainCircuit, ShieldCheck } from "lucide-react";

import { LoginForm } from "@/components/auth/login-form";
import { getAllowedReturnPath } from "@/components/auth/return-path";
import { ThemeToggle } from "@/components/theme/theme-toggle";

export const metadata: Metadata = {
  title: "Sign in | SkillTrack",
  description: "Sign in to the SkillTrack assessment workspace.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const returnPath = getAllowedReturnPath((await searchParams).next);

  return (
    <main
      className="relative min-h-svh overflow-hidden bg-sky-50 px-3 py-3 text-foreground sm:px-6 sm:py-6 lg:px-8 lg:py-8 dark:bg-background"
      style={{ fontFamily: "var(--font-geist-sans), sans-serif" }}
    >
      <div
        aria-hidden="true"
        className="absolute -top-32 left-1/2 h-80 w-80 -translate-x-1/2 rounded-full bg-cyan-200/50 blur-3xl dark:bg-cyan-500/10"
      />
      <div
        aria-hidden="true"
        className="absolute -right-20 bottom-0 h-72 w-72 rounded-full bg-blue-200/45 blur-3xl dark:bg-blue-500/10"
      />

      <div className="absolute top-3 right-3 z-10 sm:top-6 sm:right-6 lg:top-8 lg:right-8">
        <ThemeToggle />
      </div>

      <div
        data-login-layout
        className="relative mx-auto grid min-h-[calc(100svh-1.5rem)] max-w-7xl overflow-hidden rounded-[1.75rem] border border-white/80 bg-card/80 shadow-[0_30px_90px_-45px_rgba(8,47,73,0.45)] backdrop-blur sm:min-h-[calc(100svh-3rem)] lg:grid-cols-[1.08fr_0.92fr] lg:rounded-[2rem] dark:border-border dark:shadow-[0_30px_90px_-45px_rgba(2,6,23,0.7)]"
      >
        <section className="relative isolate flex min-h-48 flex-col overflow-hidden bg-gradient-to-br from-sky-950 via-cyan-900 to-blue-800 px-6 py-6 text-white sm:min-h-64 sm:px-9 sm:py-8 lg:min-h-full lg:px-14 lg:py-12">
          <div
            aria-hidden="true"
            className="absolute -right-20 -top-24 -z-10 h-72 w-72 rounded-full border-[36px] border-white/10"
          />
          <div
            aria-hidden="true"
            className="absolute -bottom-24 left-8 -z-10 hidden h-64 w-64 rotate-12 rounded-[4rem] bg-cyan-300/10 sm:block"
          />
          <div
            aria-hidden="true"
            className="absolute right-14 bottom-24 -z-10 hidden h-20 w-20 rounded-3xl border border-white/15 bg-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] lg:block"
          />

          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-2xl border border-white/20 bg-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] backdrop-blur-sm sm:size-11">
              <BookOpenCheck aria-hidden="true" className="size-5 sm:size-6" />
            </span>
            <span className="text-lg font-semibold tracking-tight sm:text-xl">
              SkillTrack
            </span>
          </div>

          <div className="mt-7 max-w-xl sm:mt-10 lg:my-auto">
            <p className="mb-3 text-xs font-semibold tracking-[0.18em] text-cyan-200 uppercase sm:mb-4">
              Teacher-led. AI-assisted.
            </p>
            <h1 className="max-w-lg text-3xl leading-tight font-semibold tracking-[-0.035em] text-balance sm:text-4xl lg:text-5xl lg:leading-[1.08]">
              Teacher-led assessment. Clearer skill insights.
            </h1>
            <p className="mt-4 max-w-lg text-sm leading-6 text-sky-100/90 sm:mt-5 sm:text-base sm:leading-7">
              Create, review, and deliver assessments while keeping teachers
              in control of every academic decision.
            </p>

            <div className="mt-8 hidden grid-cols-2 gap-3 lg:grid">
              <div className="rounded-2xl border border-white/15 bg-white/10 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-sm">
                <ShieldCheck
                  aria-hidden="true"
                  className="mb-3 size-5 text-cyan-200"
                />
                <p className="font-medium">Teacher-reviewed</p>
                <p className="mt-1 text-sm leading-5 text-sky-100/75">
                  Educators remain the final academic decision-makers.
                </p>
              </div>
              <div className="rounded-2xl border border-white/15 bg-white/10 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-sm">
                <BrainCircuit
                  aria-hidden="true"
                  className="mb-3 size-5 text-cyan-200"
                />
                <p className="font-medium">Insight-assisted</p>
                <p className="mt-1 text-sm leading-5 text-sky-100/75">
                  AI supports assessment and skill analysis workflows.
                </p>
              </div>
            </div>
          </div>

          <p className="mt-7 hidden text-xs leading-5 text-sky-200/70 lg:block">
            Thoughtful tools for clearer learning decisions.
          </p>
        </section>

        <section className="flex items-center justify-center px-5 py-8 sm:px-10 sm:py-12 lg:px-14">
          <LoginForm returnPath={returnPath} />
        </section>
      </div>
    </main>
  );
}
