"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";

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

  return <Card className="w-full max-w-md">
    <CardHeader>
      <CardTitle>Forgot your password?</CardTitle>
      <CardDescription>Enter your username and account email. If they match an active account, we will send a one-time reset link.</CardDescription>
    </CardHeader>
    <CardContent className="space-y-5">
      {sent ? <p role="status" className="text-sm">If the details match an active account, check your email for a reset link. You can also ask your school administrator for help.</p> :
        <form className="space-y-4" onSubmit={handleSubmit}>
          <div className="space-y-2"><Label htmlFor="reset-username">Username</Label><Input id="reset-username" autoComplete="username" required maxLength={150} value={username} disabled={pending} onChange={(event) => setUsername(event.target.value)} /></div>
          <div className="space-y-2"><Label htmlFor="reset-email">Email</Label><Input id="reset-email" type="email" autoComplete="email" required maxLength={254} value={email} disabled={pending} onChange={(event) => setEmail(event.target.value)} /></div>
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <Button type="submit" disabled={pending}>{pending ? "Sending…" : "Request reset link"}</Button>
        </form>}
      <Link href="/login" className="text-sm text-primary underline">Back to sign in</Link>
    </CardContent>
  </Card>;
}
