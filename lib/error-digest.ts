export function errorDigest(error: unknown): string | null {
  if (!(error instanceof Error) || !("digest" in error)) return null;
  const digest = error.digest;
  return typeof digest === "string" && digest.length > 0 ? digest : null;
}
