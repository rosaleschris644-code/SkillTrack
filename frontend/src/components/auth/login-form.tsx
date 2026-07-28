"use client";

import { useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  LogOut,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { useRouter } from "next/navigation";

import type { AllowedReturnPath } from "@/components/auth/return-path";
import { useAuth } from "@/components/auth/use-auth";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { parseSafeUser, type SafeUser } from "@/lib/auth/types";

interface FieldErrors {
  username?: string;
  password?: string;
}

const ROLE_LABELS: Record<SafeUser["role"], string> = {
  ADMIN: "Administrator",
  TEACHER: "Teacher",
  STUDENT: "Student",
  PARENT: "Parent",
};

function getAuthenticationError(status: number): string {
  if (status === 401) {
    return "The username or password is incorrect.";
  }

  if (status === 403) {
    return "This sign-in request was blocked. Refresh the page and try again.";
  }

  if ([500, 502, 503].includes(status)) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }

  return "We could not sign you in. Please try again.";
}

export function LoginForm({
  returnPath = null,
}: {
  returnPath?: AllowedReturnPath | null;
}) {
  const router = useRouter();
  const {
    status,
    user: authenticatedUser,
    sessionError,
    isLoggingOut,
    acceptUser,
    logout,
  } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [authenticationError, setAuthenticationError] = useState<string>();

  const usernameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const feedbackRef = useRef<HTMLDivElement>(null);

  function focusFeedback() {
    requestAnimationFrame(() => feedbackRef.current?.focus());
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isSubmitting) {
      return;
    }

    const trimmedUsername = username.trim();
    const nextErrors: FieldErrors = {};

    if (!trimmedUsername) {
      nextErrors.username = "Enter your username.";
    }

    if (!password) {
      nextErrors.password = "Enter your password.";
    }

    setFieldErrors(nextErrors);
    setAuthenticationError(undefined);

    if (nextErrors.username || nextErrors.password) {
      setPassword("");
      setShowPassword(false);

      if (nextErrors.username) {
        usernameRef.current?.focus();
      } else {
        passwordRef.current?.focus();
      }

      return;
    }

    setIsSubmitting(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({
          username: trimmedUsername,
          password,
        }),
      });

      let responseBody: unknown = null;
      try {
        responseBody = await response.json();
      } catch {
        responseBody = null;
      }

      if (!response.ok) {
        setAuthenticationError(getAuthenticationError(response.status));
        focusFeedback();
        return;
      }

      const safeUser = parseSafeUser(responseBody);
      if (!safeUser) {
        setAuthenticationError("We could not sign you in. Please try again.");
        focusFeedback();
        return;
      }

      setUsername(trimmedUsername);
      acceptUser(safeUser);
      if (returnPath) {
        router.replace(returnPath);
      }
      focusFeedback();
    } catch {
      setAuthenticationError(
        "SkillTrack is temporarily unavailable. Please try again.",
      );
      focusFeedback();
    } finally {
      setPassword("");
      setShowPassword(false);
      setIsSubmitting(false);
    }
  }

  if (status === "loading") {
    return (
      <Card className="w-full max-w-md gap-0 rounded-3xl border border-sky-100/80 bg-white py-0 shadow-[0_24px_60px_-32px_rgba(8,47,73,0.35)] ring-1 ring-sky-950/5">
        <CardContent className="flex min-h-80 flex-col items-center justify-center px-6 py-10 text-center sm:px-8">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-sky-100 text-sky-800">
            <LoaderCircle
              aria-hidden="true"
              className="size-6 animate-spin"
            />
          </span>
          <div
            role="status"
            aria-live="polite"
            data-session-loading
            className="mt-5"
          >
            <h2 className="text-xl font-semibold tracking-tight text-slate-950">
              Checking your session
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Please wait while SkillTrack securely restores your sign-in.
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (status === "authenticated" && authenticatedUser) {
    const fullName = [
      authenticatedUser.first_name,
      authenticatedUser.last_name,
    ]
      .filter(Boolean)
      .join(" ");

    return (
      <Card className="w-full max-w-md gap-0 rounded-3xl border border-emerald-100/80 bg-white py-0 shadow-[0_24px_60px_-32px_rgba(6,78,59,0.35)] ring-1 ring-emerald-950/5">
        <CardContent className="px-6 py-7 sm:px-8 sm:py-9">
          <div
            ref={feedbackRef}
            tabIndex={-1}
            role="status"
            aria-live="polite"
            data-auth-success
            className="outline-none"
          >
            <span className="flex size-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]">
              <CheckCircle2 aria-hidden="true" className="size-6" />
            </span>
            <p className="mt-5 text-sm font-semibold text-emerald-700">
              Authentication successful
            </p>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">
              Welcome, {fullName || authenticatedUser.username}.
            </h2>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              Your role workspace will be connected in the next development
              milestone.
            </p>

            <dl className="mt-6 divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-slate-50/80 px-4">
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-sm text-slate-500">Username</dt>
                <dd className="truncate text-sm font-medium text-slate-900">
                  {authenticatedUser.username}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-sm text-slate-500">Role</dt>
                <dd className="rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold text-sky-800">
                  {ROLE_LABELS[authenticatedUser.role]}
                </dd>
              </div>
            </dl>

            {sessionError ? (
              <p
                role="alert"
                className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-5 text-red-800"
              >
                {sessionError}
              </p>
            ) : null}

            {returnPath ? (
              <Button
                type="button"
                size="lg"
                onClick={() => router.replace(returnPath)}
                className="mt-6 h-12 w-full rounded-xl bg-sky-800 text-white hover:bg-sky-700 focus-visible:ring-sky-600/30"
              >
                Continue to workspace
                <ArrowRight aria-hidden="true" className="size-4" />
              </Button>
            ) : null}

            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={isLoggingOut}
              onClick={() => void logout()}
              className={`${returnPath ? "mt-3" : "mt-6"} h-12 w-full rounded-xl border-slate-200 text-slate-800 hover:bg-slate-100 focus-visible:ring-sky-600/30`}
            >
              {isLoggingOut ? "Signing out…" : "Sign out"}
              {!isLoggingOut ? (
                <LogOut aria-hidden="true" className="size-4" />
              ) : null}
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="w-full max-w-md gap-0 rounded-3xl border border-sky-100/80 bg-white py-0 shadow-[0_24px_60px_-32px_rgba(8,47,73,0.35)] ring-1 ring-sky-950/5">
      <CardHeader className="gap-2 px-6 pt-7 pb-5 sm:px-8 sm:pt-9">
        <div className="mb-2 flex size-11 items-center justify-center rounded-2xl bg-sky-100 text-sky-800 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]">
          <LockKeyhole aria-hidden="true" className="size-5" />
        </div>
        <CardTitle className="text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
          Welcome back
        </CardTitle>
        <CardDescription className="text-sm leading-6 text-slate-600">
          Sign in to continue to SkillTrack.
        </CardDescription>
      </CardHeader>

      <CardContent className="px-6 pb-7 sm:px-8 sm:pb-9">
        {authenticationError || sessionError ? (
          <div
            ref={feedbackRef}
            tabIndex={-1}
            role="alert"
            aria-live="assertive"
            className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-5 text-red-800 outline-none focus-visible:ring-2 focus-visible:ring-red-400"
          >
            {authenticationError ?? sessionError}
          </div>
        ) : null}

        <form
          data-login-form
          className="space-y-5"
          noValidate
          onSubmit={handleSubmit}
        >
          <div className="space-y-2">
            <Label htmlFor="username" className="text-slate-800">
              Username
            </Label>
            <div className="relative">
              <UserRound
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400"
              />
              <Input
                ref={usernameRef}
                id="username"
                name="username"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                value={username}
                onChange={(event) => {
                  setUsername(event.target.value);
                  if (fieldErrors.username) {
                    setFieldErrors((current) => ({
                      ...current,
                      username: undefined,
                    }));
                  }
                }}
                aria-invalid={Boolean(fieldErrors.username)}
                aria-describedby={
                  fieldErrors.username ? "username-error" : undefined
                }
                className="h-12 rounded-xl border-slate-200 bg-white pr-3 pl-10 text-base shadow-sm focus-visible:border-sky-600 focus-visible:ring-sky-600/20 md:text-sm"
              />
            </div>
            {fieldErrors.username ? (
              <p
                id="username-error"
                role="alert"
                className="text-sm text-red-700"
              >
                {fieldErrors.username}
              </p>
            ) : null}
          </div>

          <div className="space-y-2">
            <Label htmlFor="password" className="text-slate-800">
              Password
            </Label>
            <div className="relative">
              <LockKeyhole
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400"
              />
              <Input
                ref={passwordRef}
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  if (fieldErrors.password) {
                    setFieldErrors((current) => ({
                      ...current,
                      password: undefined,
                    }));
                  }
                }}
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={
                  fieldErrors.password ? "password-error" : undefined
                }
                className="h-12 rounded-xl border-slate-200 bg-white pr-12 pl-10 text-base shadow-sm focus-visible:border-sky-600 focus-visible:ring-sky-600/20 md:text-sm"
              />
              <button
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((visible) => !visible)}
                className="absolute top-1/2 right-2 flex size-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 disabled:pointer-events-none disabled:opacity-50"
                disabled={isSubmitting}
              >
                {showPassword ? (
                  <EyeOff aria-hidden="true" className="size-4" />
                ) : (
                  <Eye aria-hidden="true" className="size-4" />
                )}
              </button>
            </div>
            {fieldErrors.password ? (
              <p
                id="password-error"
                role="alert"
                className="text-sm text-red-700"
              >
                {fieldErrors.password}
              </p>
            ) : null}
          </div>

          <Button
            type="submit"
            size="lg"
            disabled={isSubmitting}
            className="h-12 w-full rounded-xl bg-sky-800 px-5 text-sm font-semibold text-white shadow-[0_12px_24px_-12px_rgba(7,89,133,0.8)] hover:bg-sky-700 focus-visible:border-sky-700 focus-visible:ring-sky-600/30"
          >
            {isSubmitting ? "Signing in…" : "Sign in"}
            {!isSubmitting ? (
              <ArrowRight aria-hidden="true" className="size-4" />
            ) : null}
          </Button>
        </form>

        <div className="mt-6 flex items-start gap-2.5 border-t border-slate-100 pt-5 text-xs leading-5 text-slate-500">
          <ShieldCheck
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-sky-700"
          />
          <p>
            Your sign-in details are sent to SkillTrack through its same-origin
            authentication endpoint.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
