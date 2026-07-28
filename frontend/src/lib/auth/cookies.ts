import "server-only";

import { cookies } from "next/headers";

export const ACCESS_COOKIE_NAME = "skilltrack_access";
export const REFRESH_COOKIE_NAME = "skilltrack_refresh";

const ACCESS_MAX_AGE_SECONDS = 15 * 60;
const REFRESH_MAX_AGE_SECONDS = 24 * 60 * 60;

const sharedCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
};

const accessCookieOptions = {
  ...sharedCookieOptions,
  maxAge: ACCESS_MAX_AGE_SECONDS,
  path: "/",
};

const refreshCookieOptions = {
  ...sharedCookieOptions,
  maxAge: REFRESH_MAX_AGE_SECONDS,
  path: "/api/auth",
};

export interface AuthCookieValues {
  access?: string;
  refresh?: string;
}

export async function readAuthCookies(): Promise<AuthCookieValues> {
  const cookieStore = await cookies();

  return {
    access: cookieStore.get(ACCESS_COOKIE_NAME)?.value,
    refresh: cookieStore.get(REFRESH_COOKIE_NAME)?.value,
  };
}

export async function setLoginCookies(
  accessToken: string,
  refreshToken: string,
): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(ACCESS_COOKIE_NAME, accessToken, accessCookieOptions);
  cookieStore.set(REFRESH_COOKIE_NAME, refreshToken, refreshCookieOptions);
}

export async function replaceRefreshedCookies(
  accessToken: string,
  refreshToken?: string,
): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(ACCESS_COOKIE_NAME, accessToken, accessCookieOptions);

  if (refreshToken) {
    cookieStore.set(REFRESH_COOKIE_NAME, refreshToken, refreshCookieOptions);
  }
}

export async function clearAuthCookies(): Promise<void> {
  const cookieStore = await cookies();
  const expiredAt = new Date(0);

  cookieStore.set(ACCESS_COOKIE_NAME, "", {
    ...accessCookieOptions,
    expires: expiredAt,
    maxAge: 0,
  });
  cookieStore.set(REFRESH_COOKIE_NAME, "", {
    ...refreshCookieOptions,
    expires: expiredAt,
    maxAge: 0,
  });
}
