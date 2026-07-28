"use client";

import { useEffect, useRef } from "react";
import { LoaderCircle, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";

import type { AllowedReturnPath } from "@/components/auth/return-path";
import { useAuth } from "@/components/auth/use-auth";

interface ProtectedRouteProps {
  children: React.ReactNode;
  returnPath: AllowedReturnPath;
}

export function ProtectedRoute({
  children,
  returnPath,
}: ProtectedRouteProps) {
  const router = useRouter();
  const { status, user, isLoggingOut } = useAuth();
  const logoutObservedRef = useRef(false);

  useEffect(() => {
    if (status === "authenticated") {
      logoutObservedRef.current = isLoggingOut;
    }
  }, [isLoggingOut, status]);

  useEffect(() => {
    if (status === "unauthenticated") {
      router.replace(
        logoutObservedRef.current ? "/login" : `/login?next=${returnPath}`,
      );
    }
  }, [returnPath, router, status]);

  if (status === "authenticated" && user) {
    return children;
  }

  const isRedirecting = status === "unauthenticated";

  return (
    <main
      className="flex min-h-svh items-center justify-center bg-sky-50 px-5 py-10 text-slate-950"
      style={{ fontFamily: "var(--font-geist-sans), sans-serif" }}
    >
      <div
        role="status"
        aria-live="polite"
        data-protected-loading={!isRedirecting ? "" : undefined}
        data-protected-redirecting={isRedirecting ? "" : undefined}
        className="w-full max-w-md rounded-3xl border border-sky-100 bg-white px-7 py-10 text-center shadow-[0_24px_60px_-32px_rgba(8,47,73,0.35)]"
      >
        <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-sky-100 text-sky-800">
          {isRedirecting ? (
            <ShieldCheck aria-hidden="true" className="size-6" />
          ) : (
            <LoaderCircle
              aria-hidden="true"
              className="size-6 animate-spin"
            />
          )}
        </span>
        <h1 className="mt-5 text-xl font-semibold tracking-tight">
          {isRedirecting
            ? "Returning to sign in"
            : "Checking your SkillTrack session…"}
        </h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          {isRedirecting
            ? "A verified session is required to open this workspace."
            : "Protected workspace content will appear after your session is verified."}
        </p>
      </div>
    </main>
  );
}
