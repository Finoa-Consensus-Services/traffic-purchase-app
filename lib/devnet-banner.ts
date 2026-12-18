import { isTestnetPreviewHost } from "@/lib/app-host";

export type TestBannerNetwork = "devnet" | "testnet";

/**
 * Returns which non-production banner to show, or null on MainNet, the TestNet
 * MainNet-preview hosts, and unset local dev. APP_NETWORK=mainnet always forces
 * the banner off so "no value" / "testing only" wording can never appear on MainNet.
 */
export function testBannerNetwork(
  env: Record<string, string | undefined> = process.env,
  requestHost?: string | null,
): TestBannerNetwork | null {
  if (isTestnetPreviewHost(requestHost) || isTestnetPreviewHost(env["NEXT_PUBLIC_APP_ORIGIN"])) {
    return null;
  }
  const network = env["APP_NETWORK"]?.trim().toLowerCase();
  if (network === "mainnet" || network === "main") return null;
  if (network === "devnet") return "devnet";
  if (network === "testnet") return "testnet";
  const origin = env["NEXT_PUBLIC_APP_ORIGIN"]?.trim().toLowerCase() ?? "";
  if (origin.includes("devnet")) return "devnet";
  return null;
}

/** True on devnet/testnet deployments. APP_NETWORK=mainnet and TestNet preview force it off. */
export function devnetBannerEnabled(
  env: Record<string, string | undefined> = process.env,
  requestHost?: string | null,
): boolean {
  return testBannerNetwork(env, requestHost) !== null;
}
