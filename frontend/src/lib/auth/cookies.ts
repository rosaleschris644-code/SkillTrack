import "server-only";

import { cookies } from "next/headers";

export const ACCESS_COOKIE_NAME = "skilltrack_access";
export const REFRESH_COOKIE_NAME = "skilltrack_refresh";

const ACCESS_MAX_AGE_SECONDS = 15 * 60;
const REFRESH_MAX_AGE_SECONDS = 24 * 60 * 60;
const ACCESS_COOKIE_PATH = "/";
const REFRESH_COOKIE_PATH = "/api";
const LEGACY_REFRESH_COOKIE_PATH = "/api/auth";

function isHostedIframePreview(): boolean {
  const appUrl = process.env.APP_URL?.trim();
  if (!appUrl) {
    return false;
  }

  try {
    const parsed = new URL(appUrl);
    return parsed.protocol === "https:" && parsed.hostname.endsWith(".run.app");
  } catch {
    return false;
  }
}

function cookieSecurityAttributes(): string[] {
  if (isHostedIframePreview()) {
    return ["Secure", "HttpOnly", "SameSite=None", "Partitioned"];
  }

  return [
    ...(process.env.NODE_ENV === "production" ? ["Secure"] : []),
    "HttpOnly",
    "SameSite=Lax",
  ];
}

function appendCookie(
  response: Response,
  name: string,
  value: string,
  path: string,
  maxAge: number,
): void {
  response.headers.append(
    "Set-Cookie",
    [
      `${name}=${encodeURIComponent(value)}`,
      `Path=${path}`,
      `Max-Age=${maxAge}`,
      ...cookieSecurityAttributes(),
    ].join("; "),
  );
}

function appendExpiredCookie(
  response: Response,
  name: string,
  path: string,
): void {
  response.headers.append(
    "Set-Cookie",
    [
      `${name}=`,
      `Path=${path}`,
      "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
      "Max-Age=0",
      ...cookieSecurityAttributes(),
    ].join("; "),
  );
}

function appendLegacyRefreshCookieDeletion(response: Response): void {
  appendExpiredCookie(
    response,
    REFRESH_COOKIE_NAME,
    LEGACY_REFRESH_COOKIE_PATH,
  );
}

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

export function setLoginCookies<T extends Response>(
  response: T,
  accessToken: string,
  refreshToken: string,
): T {
  appendCookie(
    response,
    ACCESS_COOKIE_NAME,
    accessToken,
    ACCESS_COOKIE_PATH,
    ACCESS_MAX_AGE_SECONDS,
  );
  appendCookie(
    response,
    REFRESH_COOKIE_NAME,
    refreshToken,
    REFRESH_COOKIE_PATH,
    REFRESH_MAX_AGE_SECONDS,
  );
  appendLegacyRefreshCookieDeletion(response);
  return response;
}

export function replaceRefreshedCookies<T extends Response>(
  response: T,
  accessToken: string,
  refreshToken?: string,
): T {
  appendCookie(
    response,
    ACCESS_COOKIE_NAME,
    accessToken,
    ACCESS_COOKIE_PATH,
    ACCESS_MAX_AGE_SECONDS,
  );
  if (refreshToken) {
    appendCookie(
      response,
      REFRESH_COOKIE_NAME,
      refreshToken,
      REFRESH_COOKIE_PATH,
      REFRESH_MAX_AGE_SECONDS,
    );
    appendLegacyRefreshCookieDeletion(response);
  }
  return response;
}

export function clearAuthCookies<T extends Response>(response: T): T {
  appendExpiredCookie(response, ACCESS_COOKIE_NAME, ACCESS_COOKIE_PATH);
  appendExpiredCookie(response, REFRESH_COOKIE_NAME, REFRESH_COOKIE_PATH);
  appendLegacyRefreshCookieDeletion(response);
  return response;
}
