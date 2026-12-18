import { isTestnetPreviewHost } from "@/lib/app-host";

/**
 * True on DevNet and local preview hosts where the Terms route shows the short
 * non-binding notice. MainNet and the TestNet MainNet-preview hosts render the
 * full binding MainNet Terms of Use.
 */
export function testnetTermsOnly(
  env: Record<string, string | undefined> = process.env,
  requestHost?: string | null,
): boolean {
  if (isTestnetPreviewHost(requestHost) || isTestnetPreviewHost(env["NEXT_PUBLIC_APP_ORIGIN"])) {
    return false;
  }
  const network = env["APP_NETWORK"]?.trim().toLowerCase();
  if (network === "mainnet" || network === "main") return false;
  const origin = env["NEXT_PUBLIC_APP_ORIGIN"]?.trim().toLowerCase() ?? "";
  if (origin.includes("devnet")) return true;
  if (network === "devnet" || network === "testnet") return true;
  if (origin.includes("trafficpurchase.cc") && !origin.includes("devnet")) {
    return false;
  }
  return true;
}