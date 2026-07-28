import { ProtectedRoute } from "@/components/auth/protected-route";

export default function ProtectedLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return <ProtectedRoute returnPath="/workspace">{children}</ProtectedRoute>;
}
