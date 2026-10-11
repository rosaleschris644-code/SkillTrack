import type { Metadata } from "next";
import { AccountSetupForm } from "@/components/auth/account-setup-form";

export const metadata: Metadata = { title: "Reset password | SkillTrack" };

export default function ResetPasswordPage() {
  return <main className="flex min-h-svh items-center justify-center bg-sky-50 px-4 py-8 dark:bg-background">
    <AccountSetupForm mode="reset" />
  </main>;
}
