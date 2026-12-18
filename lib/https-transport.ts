/** One day, and no subdomains, until every hostname is confirmed on HTTPS. */
export const HSTS_VALUE = "max-age=86400";

const HTTPS_HOSTS = new Set([
  "trafficpurchase.cc",
  "app.trafficpurchase.cc",
  "devnet.trafficpurchase.cc",
  "app-devnet.trafficpurchase.cc",
  "testnet.trafficpurchase.cc",
  "app-testnet.trafficpurchase.cc",
]);

export type TransportRequest = {
  headers: { get(name: string): string | null };
  nextUrl: { pathname: string; search: string };
};

export type TransportDecision =
  | { kind: "redirect"; url: string; status: 308 }
  | { kind: "https"; hsts: string }
  | { kind: "pass" };

function firstHeaderValue(value: string | null): string {
  return value?.split(",")[0]?.trim().toLowerCase() ?? "";
}

function allowlistedHost(value: string | null): string | null {
  const host = firstHeaderValue(value).replace(/:\d+$/, "");
  return HTTPS_HOSTS.has(host) ? host : null;
}

function requestHost(headers: TransportRequest["headers"]): string | null {
  return allowlistedHost(headers.get("x-forwarded-host")) ?? allowlistedHost(headers.get("host"));
}

function safePath(pathname: string, search: string): string {
  const path = `${pathname}${search}`;
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\") || /[\u0000\r\n]/.test(path)) {
    return "/";
  }
  return path;
}

/** Redirect cleartext public hosts to HTTPS. Send HSTS only on the HTTPS request. */
export function transportDecision(request: TransportRequest): TransportDecision {
  const host = requestHost(request.headers);
  const proto = firstHeaderValue(request.headers.get("x-forwarded-proto"));
  if (!host) return { kind: "pass" };
  if (proto === "http") {
    return {
      kind: "redirect",
      url: `https://${host}${safePath(request.nextUrl.pathname, request.nextUrl.search)}`,
      status: 308,
    };
  }
  if (proto === "https") return { kind: "https", hsts: HSTS_VALUE };
  return { kind: "pass" };
}
