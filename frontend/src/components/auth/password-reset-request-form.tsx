"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { ArrowLeft, CheckCircle2, KeyRound, LoaderCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requestPasswordReset } from "@/lib/accounts/client";

export function PasswordResetRequestForm() {
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const pendingRef = useRef(false);

  useEffect(() => () => controllerRef.current?.abort(), []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    setError(null);
    const controller = new AbortController();
    controllerRef.current = controller;
    try {
      const response = await requestPasswordReset(username.trim(), email.trim(), controller.signal);
      if (controller.signal.aborted) return;
      if (response.ok) {
        setSent(true);
        setUsername("");
        setEmail("");
      } else {
        setError(response.status === 429
          ? "Too many requests. Please try again later."
          : "We could not process your request. Please try again.");
      }
    } catch {
      if (!controller.signal.aborted) setError("We could not process your request. Please try again.");
    } finally {
      pendingRef.current = false;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  return (
    <Card className="w-full max-w-md gap-0 rounded-3xl border border-sky-100/80 bg-card py-0 shadow-[0_24px_60px_-32px_rgba(8,47,73,0.35)] ring-1 ring-sky-950/5 dark:border-sky-900/40 dark:ring-white/5">
      <CardHeader className="gap-2 px-6 pt-7 pb-5 sm:px-8 sm:pt-9">
        <div className="mb-2 flex size-11 items-center justify-center rounded-2xl bg-sky-100 text-sky-800 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] dark:bg-sky-900/40 dark:text-sky-200 dark:shadow-none">
          <KeyRound aria-hidden="true" className="size-5" />
        </div>
        <CardTitle className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          Forgot your password?
        </CardTitle>
        <CardDescription className="text-sm leading-6">
          Enter your username and account email to request a one-time reset link.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5 px-6 pb-7 sm:px-8 sm:pb-9">
        {sent ? (
          <div role="status" aria-live="polite" className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-4 text-sm leading-6 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
            <CheckCircle2 aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
            <p>If the details match an active account, check your email for a reset link. You can also ask your school administrator for help.</p>
          </div>
        ) : (
          <form className="space-y-5" onSubmit={handleSubmit} aria-busy={pending}>
            <div className="space-y-2">
              <Label htmlFor="reset-username">Username</Label>
              <Input id="reset-username" autoComplete="username" required maxLength={150} value={username} disabled={pending} onChange={(event) => setUsername(event.target.value)} className="h-12 rounded-xl border-slate-200 bg-card text-base shadow-sm focus-visible:border-sky-600 focus-visible:ring-sky-600/20 md:text-sm dark:border-input dark:bg-input/30" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="reset-email">Email</Label>
              <Input id="reset-email" type="email" autoComplete="email" required maxLength={254} value={email} disabled={pending} onChange={(event) => setEmail(event.target.value)} className="h-12 rounded-xl border-slate-200 bg-card text-base shadow-sm focus-visible:border-sky-600 focus-visible:ring-sky-600/20 md:text-sm dark:border-input dark:bg-input/30" />
            </div>
            {error ? (
              <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-5 text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200">{error}</p>
            ) : null}
            <Button type="submit" size="lg" disabled={pending} className="h-12 w-full rounded-xl bg-sky-800 px-5 text-sm font-semibold text-white shadow-[0_12px_24px_-12px_rgba(7,89,133,0.8)] hover:bg-sky-700 focus-visible:border-sky-700 focus-visible:ring-sky-600/30 dark:bg-sky-500 dark:text-sky-950 dark:hover:bg-sky-400">
              {pending ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : null}
              {pending ? "Sending…" : "Request reset link"}
            </Button>
          </form>
        )}
        <Link href="/login" className="inline-flex items-center gap-2 rounded-md text-sm font-medium text-sky-800 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-600 dark:text-sky-300">
          <ArrowLeft aria-hidden="true" className="size-4" />
          Back to sign in
        </Link>
      </CardContent>
    </Card>
  );
}
