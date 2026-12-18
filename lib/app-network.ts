import { isTestnetPreviewHost } from "@/lib/app-host";

export type AppNetwork = "mainnet" | "testnet" | "devnet";

/**
 * Resolve the active Canton wallet/chain network tier from runtime environment
 * variables. Explicit APP_NETWORK always wins; otherwise follow
 * NEXT_PUBLIC_APP_ORIGIN. Unset local development defaults to devnet.
 */
export function appNetworkFromEnv(
  env: Record<string, string | undefined> = process.env,
): AppNetwork {
  const network = env["APP_NETWORK"]?.trim().toLowerCase();
  if (network === "mainnet" || network === "main") return "mainnet";
  if (network === "testnet" || network === "test") return "testnet";
  if (network === "devnet" || network === "dev") return "devnet";

  const origin = env["NEXT_PUBLIC_APP_ORIGIN"]?.trim().toLowerCase() ?? "";
  // Both devnet.trafficpurchase.cc and testnet.trafficpurchase.cc run against
  // Canton DevNet unless APP_NETWORK=testnet is explicitly set.
  if (origin.includes("devnet") || origin.includes("testnet")) return "devnet";
  if (origin.includes("trafficpurchase.cc")) return "mainnet";

  return "devnet";
}

/**
 * Resolve the network tier to display in user-facing copy (Review screen label
 * and finality warning). TestNet staging hosts preview the MainNet experience
 * while keeping wallet connectivity on the configured backend network.
 */
export function displayNetworkFromEnv(
  env: Record<string, string | undefined> = process.env,
  requestHost?: string | null,
): AppNetwork {
  if (isTestnetPreviewHost(requestHost) || isTestnetPreviewHost(env["NEXT_PUBLIC_APP_ORIGIN"])) {
    return "mainnet";
  }
  return appNetworkFromEnv(env);
}

export function appHomeHrefForDeployment(
  displayNetwork: AppNetwork,
  env: Record<string, string | undefined> = process.env,
  requestHost?: string | null,
): string {
  if (isTestnetPreviewHost(requestHost) || isTestnetPreviewHost(env["NEXT_PUBLIC_APP_ORIGIN"])) {
    return "https://testnet.trafficpurchase.cc/";
  }
  return appHomeHref(displayNetwork);
}

export function appNetworkLabel(network: AppNetwork): string {
  switch (network) {
    case "mainnet":
      return "Canton MainNet";
    case "testnet":
      return "Canton TestNet";
    case "devnet":
      return "Canton DevNet";
  }
}

export function appNetworkCaip2(network: AppNetwork): string {
  switch (network) {
    case "mainnet":
      return "canton:da-mainnet";
    case "testnet":
      return "canton:da-testnet";
    case "devnet":
      return "canton:da-devnet";
  }
}

export function appHomeHref(network: AppNetwork): string {
  switch (network) {
    case "mainnet":
      return "https://trafficpurchase.cc/";
    case "testnet":
      return "https://testnet.trafficpurchase.cc/";
    case "devnet":
      return "https://devnet.trafficpurchase.cc/";
  }
}

/**
 * Finality disclosure shown on the Review screen right before wallet confirmation.
 * MainNet explicitly states that real CC is spent and that the purchase is final,
 * non-refundable, and cannot be reassigned.
 */
export function reviewFinalityNotice(network: AppNetwork): string {
  if (network === "mainnet") {
    return "This purchase spends real Canton Coin (CC) on Canton MainNet. It is final and cannot be refunded or reassigned to another validator.";
  }
  return "CC spent on traffic does not come back. The purchase is final and cannot be refunded or reassigned to another validator.";
}
