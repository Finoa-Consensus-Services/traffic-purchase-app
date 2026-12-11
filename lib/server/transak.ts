/** Server-only Transak partner credentials. Do not import this from client components. */

import { isAllowedWidgetUrl } from "@/lib/transak-widget";

export const MAX_TOPUP_CC = 1_000_000;
const TOKEN_SKEW_MS = 60_000;
const CC_SCALE = 10 ** 10;
const PARTY_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}::[A-Za-z0-9]{4,256}$/;

export type TransakEnvName = "STAGING" | "PRODUCTION";

export type TransakConfig = {
  env: TransakEnvName;
  apiKey: string;
  apiSecret: string;
  referrerDomain: string;
};

type Hosts = {
  tokenBase: string;
  gatewayBase: string;
  widgetOrigin: string;
};

const HOSTS: Record<TransakEnvName, Hosts> = {
  STAGING: {
    tokenBase: "https://api-stg.transak.com",
    gatewayBase: "https://api-gateway-stg.transak.com",
    widgetOrigin: "https://global-stg.transak.com",
  },
  PRODUCTION: {
    tokenBase: "https://api.transak.com",
    gatewayBase: "https://api-gateway.transak.com",
    widgetOrigin: "https://global.transak.com",
  },
};

type CachedToken = { accessToken: string; expiresAtMs: number };

export type TokenStore = {
  get: () => CachedToken | null;
  set: (value: CachedToken | null) => void;
};

export function createTokenStore(): TokenStore {
  let cache: CachedToken | null = null;
  return {
    get: () => cache,
    set: (value) => {
      cache = value;
    },
  };
}

const defaultStore = createTokenStore();

export function clearTransakTokenCache() {
  defaultStore.set(null);
}

export function readTransakConfig(
  env: NodeJS.ProcessEnv = process.env,
): TransakConfig | null {
  const apiKey = env.TRANSAK_API_KEY?.trim() ?? "";
  const apiSecret = env.TRANSAK_API_SECRET?.trim() ?? "";
  if (!apiKey || !apiSecret) return null;
  const name = (env.TRANSAK_ENV ?? "STAGING").trim().toUpperCase();
  if (name !== "STAGING" && name !== "PRODUCTION") return null;
  const referrerDomain = (env.NEXT_PUBLIC_APP_ORIGIN ?? "").trim().replace(/\/$/, "");
  return { env: name, apiKey, apiSecret, referrerDomain };
}

export function transakConfigured(env: NodeJS.ProcessEnv = process.env) {
  return readTransakConfig(env) !== null;
}

export function parsePartyId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const partyId = value.trim();
  if (!PARTY_ID.test(partyId)) return null;
  return partyId;
}

export function parseTopUpCc(value: unknown): number | null {
  const numeric =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim()
        ? Number(value)
        : Number.NaN;
  if (!Number.isFinite(numeric) || numeric <= 0 || numeric > MAX_TOPUP_CC) return null;
  const rounded = Math.round(numeric * CC_SCALE) / CC_SCALE;
  if (!Number.isFinite(rounded) || rounded <= 0 || rounded > MAX_TOPUP_CC) return null;
  return rounded;
}

export function readClientIp(headerValue: string | null): string | null {
  const candidate = (headerValue ?? "").split(",")[0]?.trim() ?? "";
  if (!candidate || candidate.length > 64) return null;
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(candidate)) {
    const parts = candidate.split(".");
    const valid = parts.every((part) => {
      if (part.length > 1 && part.startsWith("0")) return false;
      const n = Number(part);
      return Number.isInteger(n) && n >= 0 && n <= 255;
    });
    return valid ? candidate : null;
  }
  if (!candidate.includes(":") || !/^[0-9a-fA-F:]+$/.test(candidate)) return null;
  return candidate;
}

export function clientIpFromRequest(request: Request): string | null {
  return (
    readClientIp(request.headers.get("x-forwarded-for")) ??
    readClientIp(request.headers.get("x-real-ip"))
  );
}

function expiresAtMs(value: unknown, now: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return now + 5 * 60_000;
  }
  return value > 1e12 ? value : value * 1000;
}

export type WidgetSessionInput = {
  partyId: string;
  ccAmount: number;
  userIp: string;
  referrerDomain?: string;
};

export async function createWidgetSession(
  input: WidgetSessionInput,
  deps: {
    env?: NodeJS.ProcessEnv;
    fetch?: typeof fetch;
    now?: () => number;
    store?: TokenStore;
  } = {},
): Promise<{ widgetUrl: string }> {
  const config = readTransakConfig(deps.env ?? process.env);
  if (!config) throw new Error("Transak is not configured");
  const partyId = parsePartyId(input.partyId);
  const ccAmount = parseTopUpCc(input.ccAmount);
  if (!partyId || ccAmount === null) {
    throw new Error("A party id and a positive CC amount are required");
  }
  const referrerDomain = (input.referrerDomain ?? config.referrerDomain).trim().replace(/\/$/, "");
  if (!referrerDomain) throw new Error("Transak referrer domain is not configured");
  const userIp = input.userIp.trim();
  if (!userIp) throw new Error("A user IP is required");

  const fetchImpl = deps.fetch ?? fetch;
  const now = deps.now ?? Date.now;
  const store = deps.store ?? defaultStore;
  const hosts = HOSTS[config.env];
  const accessToken = await partnerAccessToken(config, hosts, fetchImpl, now, store);
  // Production CC requires a memo. Leave it unset until Transak confirms
  // whether the party id is the wallet address, the memo, or both.
  const widgetParams = {
    apiKey: config.apiKey,
    referrerDomain,
    productsAvailed: "BUY",
    cryptoCurrencyCode: "CC",
    network: "canton",
    walletAddress: partyId,
    disableWalletAddressForm: true,
    defaultCryptoAmount: ccAmount,
    partnerOrderId: crypto.randomUUID(),
    themeColor: "#2563eb",
    colorMode: "LIGHT",
    hideMenu: true,
  };

  let response: Response;
  try {
    response = await fetchImpl(`${hosts.gatewayBase}/api/v2/auth/session`, {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        "access-token": accessToken,
        "x-api-key": config.apiKey,
        "x-user-ip": userIp,
      },
      body: JSON.stringify({ widgetParams }),
    });
  } catch {
    throw new Error("Transak session request failed");
  }
  if (!response.ok) {
    throw new Error(`Transak session request failed (${response.status})`);
  }
  const payload = (await response.json()) as { data?: { widgetUrl?: unknown } };
  const widgetUrl = payload.data?.widgetUrl;
  if (typeof widgetUrl !== "string") {
    throw new Error("Transak returned an unexpected widget URL");
  }
  let origin: string;
  try {
    origin = new URL(widgetUrl).origin;
  } catch {
    throw new Error("Transak returned an unexpected widget URL");
  }
  if (origin !== hosts.widgetOrigin || !isAllowedWidgetUrl(widgetUrl, hosts.widgetOrigin)) {
    throw new Error("Transak returned an unexpected widget URL");
  }
  return { widgetUrl };
}

async function partnerAccessToken(
  config: TransakConfig,
  hosts: Hosts,
  fetchImpl: typeof fetch,
  now: () => number,
  store: TokenStore,
): Promise<string> {
  const current = now();
  const cached = store.get();
  if (cached && cached.expiresAtMs - TOKEN_SKEW_MS > current) {
    return cached.accessToken;
  }
  let response: Response;
  try {
    response = await fetchImpl(`${hosts.tokenBase}/partners/api/v2/refresh-token`, {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        "api-secret": config.apiSecret,
      },
      body: JSON.stringify({ apiKey: config.apiKey }),
    });
  } catch {
    throw new Error("Transak token request failed");
  }
  if (!response.ok) {
    throw new Error(`Transak token request failed (${response.status})`);
  }
  const payload = (await response.json()) as {
    data?: { accessToken?: unknown; expiresAt?: unknown };
  };
  const accessToken = payload.data?.accessToken;
  if (typeof accessToken !== "string" || !accessToken) {
    throw new Error("Transak token request failed");
  }
  store.set({
    accessToken,
    expiresAtMs: expiresAtMs(payload.data?.expiresAt, current),
  });
  return accessToken;
}
