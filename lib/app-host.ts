const APP_HOSTS = new Set([
  "app.trafficpurchase.cc",
  "app-devnet.trafficpurchase.cc",
  "app-testnet.trafficpurchase.cc",
]);

const MARKETING_APP: Record<string, string> = {
  "trafficpurchase.cc": "https://app.trafficpurchase.cc/",
  "devnet.trafficpurchase.cc": "https://app-devnet.trafficpurchase.cc/",
  "testnet.trafficpurchase.cc": "https://app-testnet.trafficpurchase.cc/",
};

const TESTNET_PREVIEW_HOSTS = new Set([
  "testnet.trafficpurchase.cc",
  "app-testnet.trafficpurchase.cc",
  "testnet-app.trafficpurchase.cc",
]);

function hostnameFromHeader(value: string | null | undefined): string {
  if (!value) return "";
  const first = value.split(",")[0]?.trim().toLowerCase() ?? "";
  if (!first) return "";
  if (first.includes("://")) {
    try {
      return new URL(first).hostname.toLowerCase();
    } catch {
      return "";
    }
  }
  return first.replace(/:\d+$/, "");
}

export function isAppHost(host: string | null): boolean {
  return APP_HOSTS.has(hostnameFromHeader(host));
}

/**
 * True for the TestNet staging hosts, which preview the MainNet user interface
 * and binding MainNet Terms before production cutover.
 */
export function isTestnetPreviewHost(value: string | null | undefined): boolean {
  return TESTNET_PREVIEW_HOSTS.has(hostnameFromHeader(value));
}

/**
 * Where "Open app" goes. App hosts render the purchase wizard at `/` and at
 * `/buy`. Do not redirect between those paths: Cloudflare already 301s each
 * app host's `/` to `/buy`, and sending `/buy` back to `/` loops.
 */
export function purchaseAppHref(host: string | null): string {
  const name = hostnameFromHeader(host);
  if (APP_HOSTS.has(name)) return "/";
  return MARKETING_APP[name] ?? "/buy";
}
