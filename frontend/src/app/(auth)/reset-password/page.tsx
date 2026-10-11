import type { Metadata } from "next";
import { AuthRecoveryLayout } from "@/components/auth/auth-recovery-layout";
import { AccountSetupForm } from "@/components/auth/account-setup-form";

export const metadata: Metadata = { title: "Reset password | SkillTrack" };

export default function ResetPasswordPage() {
  return (
    <AuthRecoveryLayout mode="reset">
      <AccountSetupForm mode="reset" />
    </AuthRecoveryLayout>
  );
}
