const APP_HOSTS = new Set([
  "app-devnet.trafficpurchase.cc",
  "app-testnet.trafficpurchase.cc",
]);

const MARKETING_APP: Record<string, string> = {
  "devnet.trafficpurchase.cc": "https://app-devnet.trafficpurchase.cc/",
  "testnet.trafficpurchase.cc": "https://app-testnet.trafficpurchase.cc/",
};

export function hostnameFromHeader(value: string | null): string {
  return value?.split(",")[0]?.trim().toLowerCase().replace(/:\d+$/, "") ?? "";
}

export function isAppHost(host: string | null): boolean {
  return APP_HOSTS.has(hostnameFromHeader(host));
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
