import "server-only";

const DEVELOPMENT_DJANGO_API_BASE_URL = "http://localhost:8000";
const HOSTED_PREVIEW_DJANGO_API_BASE_URL = "https://skilltrack-bylw.onrender.com";
const DEVELOPMENT_APP_ORIGIN = "http://localhost:3000";

function readServerUrl(
  variableName: "DJANGO_API_BASE_URL" | "APP_ORIGIN",
  developmentFallback: string,
): URL {
  const configuredValue = process.env[variableName]?.trim();

  if (!configuredValue && process.env.NODE_ENV === "production") {
    throw new Error(`${variableName} must be configured in production.`);
  }

  const value = configuredValue || developmentFallback;
  const url = new URL(value);

  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error(`${variableName} must use HTTP or HTTPS.`);
  }

  if (url.username || url.password) {
    throw new Error(`${variableName} must not contain credentials.`);
  }

  return url;
}

export function getDjangoApiBaseUrl(): string {
  const fallbackUrl = process.env.APP_URL?.trim()
    ? HOSTED_PREVIEW_DJANGO_API_BASE_URL
    : DEVELOPMENT_DJANGO_API_BASE_URL;
  const url = readServerUrl("DJANGO_API_BASE_URL", fallbackUrl);

  return url.href.replace(/\/$/, "");
}

export function getAppOrigin(): string {
  const configuredOrigin =
    process.env.APP_ORIGIN?.trim() || process.env.APP_URL?.trim();

  if (configuredOrigin) {
    const url = new URL(configuredOrigin);
    if (!["http:", "https:"].includes(url.protocol)) {
      throw new Error("APP_ORIGIN must use HTTP or HTTPS.");
    }
    if (url.username || url.password) {
      throw new Error("APP_ORIGIN must not contain credentials.");
    }
    if (process.env.APP_ORIGIN?.trim() && url.href !== `${url.origin}/`) {
      throw new Error("APP_ORIGIN must contain only an origin.");
    }
    return url.origin;
  }

  const url = readServerUrl("APP_ORIGIN", DEVELOPMENT_APP_ORIGIN);

  if (url.href !== `${url.origin}/`) {
    throw new Error("APP_ORIGIN must contain only an origin.");
  }

  return url.origin;
}
