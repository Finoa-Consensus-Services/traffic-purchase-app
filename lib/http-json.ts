export function isJsonRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** True when Cloudflare returned a managed-challenge interstitial instead of JSON. */
export function isCloudflareChallengeBody(text: string): boolean {
  const sample = text.slice(0, 2000).toLowerCase();
  return (
    sample.includes("just a moment") ||
    sample.includes("challenge-platform") ||
    sample.includes("cf-browser-verification") ||
    sample.includes("cf-mitigated")
  );
}

/** Parse a response body as JSON. An HTML error page returns null. */
export async function readJsonBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text.trim()) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

export const CLOUDFLARE_CHALLENGE_ERROR =
  "Cloudflare asked for a browser check. Reload the page and try again.";

export function extractApiError(body: unknown, fallback: string): string {
  if (isJsonRecord(body) && typeof body.error === "string") {
    const trimmed = body.error.trim();
    if (trimmed.length > 0) return trimmed;
  }
  return fallback;
}

/** Message for a failed browser fetch. Challenge HTML is not parsed as JSON. */
export function clientApiError(
  response: Response,
  body: unknown,
  fallback: string,
): string {
  if (body === null) {
    const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
    const mitigated = (response.headers.get("cf-mitigated") ?? "").toLowerCase();
    if (mitigated === "challenge" || contentType.includes("text/html")) {
      return CLOUDFLARE_CHALLENGE_ERROR;
    }
  }
  return extractApiError(body, fallback);
}
