import type { Metadata } from "next";
import { AuthRecoveryLayout } from "@/components/auth/auth-recovery-layout";
import { PasswordResetRequestForm } from "@/components/auth/password-reset-request-form";

export const metadata: Metadata = { title: "Forgot password | SkillTrack" };

export default function ForgotPasswordPage() {
  return (
    <AuthRecoveryLayout mode="forgot">
      <PasswordResetRequestForm />
    </AuthRecoveryLayout>
  );
}
