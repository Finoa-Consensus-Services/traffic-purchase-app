const MAINNET = "https://lighthouse.cantonloop.com";
const TESTNET = "https://lighthouse.testnet.cantonloop.com";
const DEVNET = "https://lighthouse.devnet.cantonloop.com";

function lighthouseBase(scanBaseUrl: string): string {
  const host = scanBaseUrl.toLowerCase();
  if (host.includes("devnet") || host.includes(".dev.")) return DEVNET;
  if (host.includes("testnet") || host.includes(".test.")) return TESTNET;
  return MAINNET;
}

/** Lighthouse transaction page for a ledger update id. */
export function lighthouseTransactionUrl(updateId: string, scanBaseUrl: string): string {
  return `${lighthouseBase(scanBaseUrl)}/transactions/${encodeURIComponent(updateId)}`;
}

/** Lighthouse party page for the wallet that sent a purchase. */
export function lighthousePartyUrl(partyId: string, scanBaseUrl: string): string {
  return `${lighthouseBase(scanBaseUrl)}/party/${encodeURIComponent(partyId)}`;
}
