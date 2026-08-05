import type { ReactElement, ReactNode } from "react";
import { render } from "@testing-library/react";

import { AuthContext, type AuthContextValue } from "@/components/auth/auth-provider";
import type { SafeUser } from "@/lib/auth/types";

export const MOCK_USERS: Record<SafeUser["role"], SafeUser> = {
  ADMIN: {
    id: 1,
    username: "admin.user",
    first_name: "Ada",
    last_name: "Min",
    role: "ADMIN",
  },
  TEACHER: {
    id: 2,
    username: "teacher.user",
    first_name: "Terry",
    last_name: "Teach",
    role: "TEACHER",
  },
  STUDENT: {
    id: 3,
    username: "student.user",
    first_name: "Sam",
    last_name: "Student",
    role: "STUDENT",
  },
  PARENT: {
    id: 4,
    username: "parent.user",
    first_name: "Pat",
    last_name: "Parent",
    role: "PARENT",
  },
};

/**
 * Renders children directly against AuthContext.Provider — bypassing the
 * real AuthProvider's network bootstrap entirely — so component tests never
 * need to mock /api/auth/me or /api/auth/refresh just to establish a signed-in
 * identity.
 */
export function renderWithAuth(
  ui: ReactElement,
  options: {
    user: SafeUser | null;
    authOverrides?: Partial<AuthContextValue>;
  },
) {
  const authValue: AuthContextValue = {
    status: options.user ? "authenticated" : "unauthenticated",
    user: options.user,
    sessionError: null,
    isLoggingOut: false,
    acceptUser: () => {},
    reloadSession: async () => {},
    logout: async () => true,
    ...options.authOverrides,
  };

  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <AuthContext.Provider value={authValue}>{children}</AuthContext.Provider>
    );
  }

  return render(ui, { wrapper: Wrapper });
}
