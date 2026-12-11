export const LOCAL_PREVIEW_WALLET_ID = "local-preview";
export const LOCAL_PREVIEW_PARTY_ID = "local::1220abcdpreview";
export const LOCAL_PREVIEW_CC = 1_000_000;

const PARTY_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}::[A-Za-z0-9]{4,256}$/;

/**
 * Read with a direct `process.env.NEXT_PUBLIC_*` access. Next only inlines those
 * for the browser when the property is written out in source.
 */
export function localPreviewCc(): number {
  const raw = process.env.NEXT_PUBLIC_LOCAL_PREVIEW_CC?.trim();
  if (!raw) return LOCAL_PREVIEW_CC;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) return LOCAL_PREVIEW_CC;
  return value;
}

/** Real Canton party for a local Transak walkthrough. Unset keeps the preview id. */
export function localPreviewPartyId(): string {
  const raw = process.env.NEXT_PUBLIC_LOCAL_PREVIEW_PARTY_ID?.trim();
  if (raw && PARTY_ID.test(raw)) return raw;
  return LOCAL_PREVIEW_PARTY_ID;
}

/** Client-side gate. Production builds inline NODE_ENV, so this stays off when deployed. */
export function localPreviewWalletEnabled() {
  return process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_UI_FIXTURES === "1";
}

function isLocalHostname(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

/** Remote wallet gateway URL policy: HTTPS in production, HTTP allowed only outside production. */
export function isWalletUrl(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol === "https:") return true;
    return process.env.NODE_ENV !== "production" && url.protocol === "http:";
  } catch {
    return false;
  }
}

/** Validate a wallet approval URL before storing or rendering it as an anchor href. */
export function safeApprovalUrl(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  if (!trimmed || trimmed === "about:blank") return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol === "https:") return trimmed;
    if (
      process.env.NODE_ENV !== "production" &&
      url.protocol === "http:" &&
      isLocalHostname(url.hostname)
    ) {
      return trimmed;
    }
    return null;
  } catch {
    return null;
  }
}
