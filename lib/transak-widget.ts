/** Transak widget origins the browser may embed and accept messages from. No secrets. */

export const TRANSAK_WIDGET_ORIGINS = [
  "https://global-stg.transak.com",
  "https://global.transak.com",
] as const;

export const TRANSAK_FIXTURE_PATH = "/onramp-fixture";

export function isAllowedWidgetUrl(widgetUrl: string, pageOrigin: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(widgetUrl);
  } catch {
    return false;
  }
  if ((TRANSAK_WIDGET_ORIGINS as readonly string[]).includes(parsed.origin)) {
    return parsed.protocol === "https:";
  }
  return (
    parsed.origin === pageOrigin &&
    parsed.pathname === TRANSAK_FIXTURE_PATH &&
    (parsed.protocol === "https:" || parsed.protocol === "http:")
  );
}

/** True only when the message came from the widget URL we actually embedded. */
export function isTrustedTransakEvent(input: {
  eventOrigin: string;
  widgetUrl: string;
  pageOrigin: string;
}): boolean {
  if (!isAllowedWidgetUrl(input.widgetUrl, input.pageOrigin)) return false;
  try {
    return new URL(input.widgetUrl).origin === input.eventOrigin;
  } catch {
    return false;
  }
}
