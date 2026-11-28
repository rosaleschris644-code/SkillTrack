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
      className="flex min-h-svh items-center justify-center bg-background px-5 py-10 text-foreground"
    >
      <div
        role="status"
        aria-live="polite"
        data-protected-loading={!isRedirecting ? "" : undefined}
        data-protected-redirecting={isRedirecting ? "" : undefined}
        className="w-full max-w-md rounded-panel border border-border bg-raised px-6 py-8 text-center shadow-surface"
      >
        <span className="mx-auto flex size-12 items-center justify-center rounded-panel bg-selection text-selection-foreground">
          {isRedirecting ? (
            <ShieldCheck aria-hidden="true" className="size-6" />
          ) : (
            <LoaderCircle
              aria-hidden="true"
              className="size-6 motion-safe:animate-spin"
            />
          )}
        </span>
        <h1 className="mt-5 text-section-heading">
          {isRedirecting
            ? "Returning to sign in"
            : "Checking your SkillTrack session…"}
        </h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          {isRedirecting
            ? "A verified session is required to open this workspace."
            : "Protected workspace content will appear after your session is verified."}
        </p>
      </div>
    </main>
  );
}
