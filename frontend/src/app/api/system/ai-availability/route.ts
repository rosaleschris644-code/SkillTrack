import { requestDjango } from "@/lib/auth/backend";
import { readAuthCookies } from "@/lib/auth/cookies";
import { apiError, authJsonResponse } from "@/lib/auth/responses";
import { parseAiAvailability } from "@/lib/system-health/ai-availability";

// Match one media type and its parameters, including quoted parameter values.
const mediaName = "[A-Za-z0-9][A-Za-z0-9!#$&^_.+-]{0,126}";
const parameterToken = "[!#$%&'*+.^_\x60|~A-Za-z0-9-]+";
const quotedValue = /"(?:[\t !\x23-\x5b\x5d-\x7e\u0080-\u00ff]|\\[\t \x21-\x7e\u0080-\u00ff])*"/;
const mediaTypePattern = new RegExp(
  "^(" + mediaName + ")/(" + mediaName + ")" +
  "(?:[ \\t]*;[ \\t]*" + parameterToken + "=(?:" + parameterToken + "|" + quotedValue.source + "))*$",
);

function acceptsJsonMediaType(contentType: string): boolean {
  const match = mediaTypePattern.exec(contentType.toLowerCase());
  if (!match) return false;

  const [, type, subtype] = match;
  return (type === "application" && subtype === "json") ||
    (subtype.length > "+json".length && subtype.endsWith("+json"));
}

export async function GET() {
  // This informational read can run alongside a request renewing the session.
  // Only the request that owns renewal should write or expire session cookies.
  const { access } = await readAuthCookies();
  if (!access) return apiError("Authentication required.", 401);

  const response = await requestDjango("/api/system/ai-availability/", {
    method: "GET",
    accessToken: access,
    acceptsJsonMediaType,
  });
  if (response.failure || response.status >= 500) {
    return apiError("AI service status is temporarily unavailable.", 503);
  }

  switch (response.status) {
    case 401:
      return apiError("Authentication required.", 401);
    case 403:
      return apiError("Forbidden.", 403);
    case 404:
      return apiError("Not found.", 404);
    case 429:
      return apiError("Too many requests. Please try again later.", 429);
  }

  const snapshot = response.ok && response.status === 200 ? parseAiAvailability(response.data) : null;
  return snapshot
    ? authJsonResponse(snapshot)
    : apiError("AI service status returned an invalid response.", 502);
}
