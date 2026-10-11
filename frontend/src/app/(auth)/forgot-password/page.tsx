import type { Metadata } from "next";
import { PasswordResetRequestForm } from "@/components/auth/password-reset-request-form";

export const metadata: Metadata = { title: "Forgot password | SkillTrack" };

export default function ForgotPasswordPage() {
  return <main className="flex min-h-svh items-center justify-center bg-sky-50 px-4 py-8 dark:bg-background">
    <PasswordResetRequestForm />
  </main>;
}
