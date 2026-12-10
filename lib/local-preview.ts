export const LOCAL_PREVIEW_WALLET_ID = "local-preview";
export const LOCAL_PREVIEW_PARTY_ID = "local::1220abcdpreview";
export const LOCAL_PREVIEW_CC = 1_000_000;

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
