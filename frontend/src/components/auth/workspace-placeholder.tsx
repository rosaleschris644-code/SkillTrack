"use client";

import { useRef, useState } from "react";
import {
  BookOpenCheck,
  CheckCircle2,
  LogOut,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { useRouter } from "next/navigation";

import { useAuth } from "@/components/auth/use-auth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { SafeUser } from "@/lib/auth/types";

const ROLE_LABELS: Record<SafeUser["role"], string> = {
  ADMIN: "Administrator",
  TEACHER: "Teacher",
  STUDENT: "Student",
  PARENT: "Parent",
};

export function WorkspacePlaceholder() {
  const router = useRouter();
  const { user, sessionError, isLoggingOut, logout } = useAuth();
  const [isLeaving, setIsLeaving] = useState(false);
  const logoutStartedRef = useRef(false);

  if (!user) {
    return null;
  }

  const fullName = [user.first_name, user.last_name].filter(Boolean).join(" ");
  const logoutPending = isLoggingOut || isLeaving;

  async function handleLogout() {
    if (logoutStartedRef.current) {
      return;
    }

    logoutStartedRef.current = true;
    const succeeded = await logout();

    if (succeeded) {
      setIsLeaving(true);
      router.replace("/login");
      return;
    }

    logoutStartedRef.current = false;
  }

  return (
    <main
      data-workspace-content
      className="relative min-h-svh overflow-hidden bg-sky-50 px-4 py-5 text-slate-950 sm:px-7 sm:py-7 lg:px-10 lg:py-9"
      style={{ fontFamily: "var(--font-geist-sans), sans-serif" }}
    >
      <div
        aria-hidden="true"
        className="absolute -top-36 right-0 h-96 w-96 rounded-full bg-cyan-200/45 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="absolute -bottom-24 -left-20 h-72 w-72 rounded-full bg-blue-200/40 blur-3xl"
      />

      <div className="relative mx-auto max-w-6xl">
        <header className="flex items-center justify-between gap-4 rounded-2xl border border-white/80 bg-white/80 px-4 py-3 shadow-sm backdrop-blur sm:px-5">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-2xl bg-sky-900 text-white">
              <BookOpenCheck aria-hidden="true" className="size-5" />
            </span>
            <div>
              <p className="font-semibold tracking-tight">SkillTrack</p>
              <p className="text-xs text-slate-500">Protected workspace</p>
            </div>
          </div>
          <Badge
            variant="outline"
            className="border-emerald-200 bg-emerald-50 text-emerald-800"
          >
            <CheckCircle2 aria-hidden="true" />
            Session active
          </Badge>
        </header>

        <section className="grid min-h-[calc(100svh-8rem)] items-center py-8 sm:py-12">
          <Card className="mx-auto w-full max-w-3xl gap-0 rounded-[2rem] border border-sky-100/80 bg-white py-0 shadow-[0_30px_80px_-42px_rgba(8,47,73,0.42)]">
            <CardContent className="px-6 py-8 sm:px-10 sm:py-11">
              <span className="flex size-12 items-center justify-center rounded-2xl bg-sky-100 text-sky-800">
                <ShieldCheck aria-hidden="true" className="size-6" />
              </span>
              <p className="mt-6 text-sm font-semibold text-sky-800">
                Workspace foundation
              </p>
              <h1 className="mt-1 max-w-2xl text-3xl font-semibold tracking-[-0.03em] text-balance sm:text-4xl">
                Your SkillTrack session is ready.
              </h1>
              <p className="mt-4 max-w-2xl text-sm leading-6 text-slate-600 sm:text-base sm:leading-7">
                The protected workspace foundation is active. Role-specific
                tools will be connected in the next development phases.
              </p>

              <div className="mt-8 grid gap-4 rounded-2xl border border-slate-200 bg-slate-50/80 p-4 sm:grid-cols-[auto_1fr] sm:items-center sm:p-5">
                <span className="flex size-11 items-center justify-center rounded-2xl bg-white text-sky-800 shadow-sm ring-1 ring-slate-200">
                  <UserRound aria-hidden="true" className="size-5" />
                </span>
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-950">
                    {fullName || user.username}
                  </p>
                  <p className="mt-1 text-sm text-slate-600">
                    @{user.username} · {ROLE_LABELS[user.role]}
                  </p>
                </div>
              </div>

              {sessionError ? (
                <p
                  role="alert"
                  aria-live="assertive"
                  className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-5 text-red-800"
                >
                  {sessionError}
                </p>
              ) : null}

              <div className="mt-7 flex flex-col gap-3 border-t border-slate-100 pt-6 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs leading-5 text-slate-500">
                  Page visibility supports navigation only. Backend APIs remain
                  responsible for authorization.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  disabled={logoutPending}
                  onClick={() => void handleLogout()}
                  className="h-11 rounded-xl border-slate-200 px-4 text-slate-800 hover:bg-slate-100 focus-visible:ring-sky-600/30 sm:min-w-32"
                >
                  {logoutPending ? "Signing out…" : "Sign out"}
                  {!logoutPending ? (
                    <LogOut aria-hidden="true" className="size-4" />
                  ) : null}
                </Button>
              </div>
            </CardContent>
          </Card>
        </section>
      </div>
    </main>
  );
}
