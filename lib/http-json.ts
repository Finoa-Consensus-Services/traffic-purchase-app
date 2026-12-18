export function isJsonRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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

export function extractApiError(body: unknown, fallback: string): string {
  if (isJsonRecord(body) && typeof body.error === "string") {
    const trimmed = body.error.trim();
    if (trimmed.length > 0) return trimmed;
  }
  return fallback;
}
