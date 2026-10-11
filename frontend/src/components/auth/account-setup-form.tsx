"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  ArrowRight,
  CheckCircle2,
  KeyRound,
  LoaderCircle,
  LockKeyhole,
  ShieldCheck,
} from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { completeAccountSetup, completePasswordReset } from "@/lib/accounts/client";

interface FieldErrors {
  token?: string;
  password?: string;
  confirmPassword?: string;
}

const TOKEN_ERROR = "This setup link is invalid or expired.";

function getFormError(status: number, message: string | null): string {
  if (message) return message;
  if ([500, 502, 503].includes(status)) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not complete account setup. Please try again.";
}

export function AccountSetupForm({ mode = "setup" }: { mode?: "setup" | "reset" }) {
  const isReset = mode === "reset";
  const [fragmentChecked, setFragmentChecked] = useState(false);
  const [capturedToken, setCapturedToken] = useState<string | null>(null);
  const [manualToken, setManualToken] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [isComplete, setIsComplete] = useState(false);

  const pendingRef = useRef(false);
  const fragmentInitializedRef = useRef(false);
  const mountedRef = useRef(false);
  const controllerRef = useRef<AbortController | null>(null);
  const requestGenerationRef = useRef(0);
  const feedbackRef = useRef<HTMLDivElement>(null);

  const initializeFromFragment = useCallback((node: HTMLDivElement | null) => {
    if (!node || fragmentInitializedRef.current) return;
    fragmentInitializedRef.current = true;
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    const token = fragment.get("token");
    if (token) {
      setCapturedToken(token);
      window.history.replaceState(
        window.history.state,
        "",
        `${window.location.pathname}${window.location.search}`,
      );
    }
    setFragmentChecked(true);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestGenerationRef.current += 1;
      controllerRef.current?.abort();
    };
  }, []);

  function focusFeedback() {
    requestAnimationFrame(() => feedbackRef.current?.focus());
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingRef.current || !fragmentChecked) return;

    const token = capturedToken ?? manualToken;
    const nextErrors: FieldErrors = {};
    if (!token) nextErrors.token = isReset ? "Enter your reset code." : "Enter your setup code.";
    if (!password) nextErrors.password = "Enter a new password.";
    if (!confirmPassword) {
      nextErrors.confirmPassword = "Confirm your new password.";
    } else if (password !== confirmPassword) {
      nextErrors.confirmPassword = "Passwords do not match.";
    }

    setFieldErrors(nextErrors);
    setFormError(null);
    if (Object.keys(nextErrors).length > 0) return;

    pendingRef.current = true;
    setIsPending(true);
    const controller = new AbortController();
    controllerRef.current = controller;
    const generation = requestGenerationRef.current + 1;
    requestGenerationRef.current = generation;

    try {
      const result = await (isReset ? completePasswordReset : completeAccountSetup)(
        { token, password },
        controller.signal,
      );
      if (
        !mountedRef.current ||
        controller.signal.aborted ||
        requestGenerationRef.current !== generation
      ) {
        return;
      }

      if (result.ok) {
        setCapturedToken(null);
        setManualToken("");
        setPassword("");
        setConfirmPassword("");
        setFieldErrors({});
        setFormError(null);
        setIsComplete(true);
        return;
      }

      const nextFieldErrors = {
        token: result.fieldErrors.token ? (isReset ? "This reset link is invalid or expired." : TOKEN_ERROR) : undefined,
        password: result.fieldErrors.password,
      };
      setFieldErrors(nextFieldErrors);
      setFormError(
        result.nonFieldError ||
          (!nextFieldErrors.token && !nextFieldErrors.password)
          ? getFormError(result.status, result.nonFieldError)
          : null,
      );
      focusFeedback();
    } catch {
      if (
        !mountedRef.current ||
        controller.signal.aborted ||
        requestGenerationRef.current !== generation
      ) {
        return;
      }
      setFormError(isReset ? "We could not reset your password. Please try again." : "We could not complete account setup. Please try again.");
      focusFeedback();
    } finally {
      if (requestGenerationRef.current === generation) {
        pendingRef.current = false;
        controllerRef.current = null;
        if (mountedRef.current) setIsPending(false);
      }
    }
  }

  return (
    <Card className="w-full max-w-md gap-0 rounded-3xl border border-sky-100/80 bg-card py-0 shadow-[0_24px_60px_-32px_rgba(8,47,73,0.35)] ring-1 ring-sky-950/5 dark:border-sky-900/40 dark:ring-white/5">
      <CardHeader className="gap-2 px-6 pt-7 pb-5 sm:px-8 sm:pt-9">
        <div className="mb-2 flex size-11 items-center justify-center rounded-2xl bg-sky-100 text-sky-800 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] dark:bg-sky-900/40 dark:text-sky-200 dark:shadow-none">
          <KeyRound aria-hidden="true" className="size-5" />
        </div>
        <CardTitle className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          {isReset ? "Reset your password" : "Set up your account"}
        </CardTitle>
        <CardDescription className="text-sm leading-6">
          {isReset ? "Choose a new password for your SkillTrack account." : "Create a password to finish setting up your SkillTrack access."}
        </CardDescription>
      </CardHeader>

      <CardContent
        ref={initializeFromFragment}
        className="px-6 pb-7 sm:px-8 sm:pb-9"
      >
        {isComplete ? (
          <div className="space-y-5">
            <div
              ref={feedbackRef}
              tabIndex={-1}
              role="status"
              aria-live="polite"
              className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-4 text-emerald-900 outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200"
            >
              <div className="flex items-start gap-3">
                <CheckCircle2 aria-hidden="true" className="mt-0.5 size-5" />
                <div>
                  <p className="font-semibold">{isReset ? "Password reset successfully." : "Password set successfully."}</p>
                  <p className="mt-1 text-sm leading-6">
                    If your school has activated the account, you can sign in. Otherwise, ask an administrator to activate it.
                  </p>
                </div>
              </div>
            </div>
            <Link
              href="/login"
              className={buttonVariants({
                size: "lg",
                className: "h-12 w-full rounded-xl",
              })}
            >
              Go to sign in
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
        ) : (
          <>
            {formError ? (
              <div
                ref={feedbackRef}
                tabIndex={-1}
                role="alert"
                aria-live="assertive"
                className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-5 text-red-800 outline-none focus-visible:ring-2 focus-visible:ring-red-400 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200"
              >
                {formError}
              </div>
            ) : null}

            <form className="space-y-5" noValidate onSubmit={handleSubmit}>
              {!fragmentChecked ? (
                <p role="status" className="text-sm text-muted-foreground">
                  {isReset ? "Preparing password reset…" : "Preparing account setup…"}
                </p>
              ) : capturedToken ? (
                <div
                  className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-200"
                  aria-describedby={
                    fieldErrors.token ? "setup-token-error" : undefined
                  }
                >
                  <p className="font-medium">{isReset ? "Reset link ready." : "Setup link ready."}</p>
                  <p className="mt-1 leading-5 text-sky-800/80 dark:text-sky-200/80">
                    Your {isReset ? "reset" : "setup"} code was captured securely for this session.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <Label htmlFor="setup-token">{isReset ? "Reset code" : "Setup code"}</Label>
                  <Input
                    id="setup-token"
                    name="token"
                    type="password"
                    autoComplete="off"
                    required
                    value={manualToken}
                    disabled={isPending}
                    onChange={(event) => {
                      setManualToken(event.target.value);
                      if (fieldErrors.token) {
                        setFieldErrors((current) => ({
                          ...current,
                          token: undefined,
                        }));
                      }
                    }}
                    aria-invalid={Boolean(fieldErrors.token)}
                    aria-describedby={
                      fieldErrors.token ? "setup-token-error" : undefined
                    }
                    className="h-12 rounded-xl border-slate-200 bg-card text-base shadow-sm focus-visible:border-sky-600 focus-visible:ring-sky-600/20 md:text-sm dark:border-input dark:bg-input/30"
                  />
                </div>
              )}

              {fieldErrors.token ? (
                <p
                  id="setup-token-error"
                  role="alert"
                  className="text-sm text-red-700 dark:text-red-300"
                >
                  {fieldErrors.token}
                </p>
              ) : null}

              <div className="space-y-2">
                <Label htmlFor="setup-password">New password</Label>
                <div className="relative">
                  <LockKeyhole
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
                  />
                  <Input
                    id="setup-password"
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    required
                    value={password}
                    disabled={isPending || !fragmentChecked}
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
                      fieldErrors.password ? "setup-password-error" : undefined
                    }
                    className="h-12 rounded-xl border-slate-200 bg-card pl-10 text-base shadow-sm focus-visible:border-sky-600 focus-visible:ring-sky-600/20 md:text-sm dark:border-input dark:bg-input/30"
                  />
                </div>
                {fieldErrors.password ? (
                  <p
                    id="setup-password-error"
                    role="alert"
                    className="text-sm text-red-700 dark:text-red-300"
                  >
                    {fieldErrors.password}
                  </p>
                ) : null}
              </div>

              <div className="space-y-2">
                <Label htmlFor="setup-confirm-password">Confirm password</Label>
                <Input
                  id="setup-confirm-password"
                  name="confirmPassword"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  disabled={isPending || !fragmentChecked}
                  onChange={(event) => {
                    setConfirmPassword(event.target.value);
                    if (fieldErrors.confirmPassword) {
                      setFieldErrors((current) => ({
                        ...current,
                        confirmPassword: undefined,
                      }));
                    }
                  }}
                  aria-invalid={Boolean(fieldErrors.confirmPassword)}
                  aria-describedby={
                    fieldErrors.confirmPassword
                      ? "setup-confirm-password-error"
                      : undefined
                  }
                  className="h-12 rounded-xl border-slate-200 bg-card text-base shadow-sm focus-visible:border-sky-600 focus-visible:ring-sky-600/20 md:text-sm dark:border-input dark:bg-input/30"
                />
                {fieldErrors.confirmPassword ? (
                  <p
                    id="setup-confirm-password-error"
                    role="alert"
                    className="text-sm text-red-700 dark:text-red-300"
                  >
                    {fieldErrors.confirmPassword}
                  </p>
                ) : null}
              </div>

              <Button
                type="submit"
                size="lg"
                disabled={isPending || !fragmentChecked}
                className="h-12 w-full rounded-xl bg-sky-800 px-5 text-sm font-semibold text-white shadow-[0_12px_24px_-12px_rgba(7,89,133,0.8)] hover:bg-sky-700 focus-visible:border-sky-700 focus-visible:ring-sky-600/30 dark:bg-sky-500 dark:text-sky-950 dark:hover:bg-sky-400"
              >
                {isPending ? (
                  <LoaderCircle
                    aria-hidden="true"
                    className="size-4 animate-spin"
                  />
                ) : null}
                {isPending ? "Setting password…" : "Set password"}
              </Button>
            </form>

            <div className="mt-6 flex items-start gap-2.5 border-t border-border pt-5 text-xs leading-5 text-muted-foreground">
              <ShieldCheck
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-sky-700 dark:text-sky-300"
              />
              <p>
                Your {isReset ? "reset" : "setup"} code and new password are sent only through
                SkillTrack&apos;s same-origin account endpoint.
              </p>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
