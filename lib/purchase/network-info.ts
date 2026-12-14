import { isRecord } from "@/lib/json-guards";

export const DEFAULT_NETWORK_INFO_URL =
  "https://docs.global.canton.network.sync.global/info";

export const DEVNET_NETWORK_INFO_URL =
  "https://docs.dev.global.canton.network.sync.global/info";

export const TESTNET_NETWORK_INFO_URL =
  "https://docs.test.global.canton.network.sync.global/info";

export type CantonNetworkTier = "devnet" | "testnet" | "mainnet";

export function cantonNetworkFromEnv(
  env: Record<string, string | undefined> = process.env,
): CantonNetworkTier {
  const networkHint = `${env.APP_NETWORK ?? ""} ${env.SCAN_BASE_URL ?? ""}`.toLowerCase();
  if (networkHint.includes("devnet") || networkHint.includes(".dev.")) {
    return "devnet";
  }
  if (networkHint.includes("testnet") || networkHint.includes(".test.")) {
    return "testnet";
  }
  return "mainnet";
}

/** Explicit NETWORK_INFO_URL wins. Otherwise follow the configured network. */
export function networkInfoUrl(
  env: Record<string, string | undefined> = process.env,
): string {
  const configured = env.NETWORK_INFO_URL?.trim();
  if (configured) return configured;

  const tier = cantonNetworkFromEnv(env);
  if (tier === "devnet") return DEVNET_NETWORK_INFO_URL;
  if (tier === "testnet") return TESTNET_NETWORK_INFO_URL;
  return DEFAULT_NETWORK_INFO_URL;
}

export function parseMigrationId(payload: unknown): number {
  if (!isRecord(payload) || !isRecord(payload.sv)) {
    throw new Error("Network info response has no sv.migration_id");
  }
  const migrationId = payload.sv.migration_id;
  if (typeof migrationId !== "number" || !Number.isInteger(migrationId)) {
    throw new Error("Network info migration_id was not an integer");
  }
  return migrationId;
}

export async function fetchMigrationId(): Promise<number> {
  const url = networkInfoUrl();
  const response = await fetch(url, {
    method: "GET",
    cache: "no-store",
    headers: { accept: "application/json" },
  });
  const text = await response.text();
  if (!response.ok) {
    const compact = text.replace(/\s+/g, " ").slice(0, 180);
    throw new Error(
      `Network info ${response.status} on ${url}: ${compact || response.statusText}`,
    );
  }
  try {
    return parseMigrationId(JSON.parse(text) as unknown);
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(`Network info returned non-JSON for ${url}`);
    }
    throw error;
  }
}
