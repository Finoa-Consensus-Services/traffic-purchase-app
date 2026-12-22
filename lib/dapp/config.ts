import type { WalletAdapter } from "@partylayer/core";
import { createRemoteWalletAdapter } from "@partylayer/sdk";
import type { AppNetwork } from "@/lib/app-network";
import { hasPreferencesConsent } from "@/lib/cookie-consent";
import { ConsoleCip103Adapter } from "@/lib/dapp/console-cip103-adapter";
import { readSavedWallets, walletUrlKey } from "@/lib/dapp/saved-wallets";

export type WalletPreset = {
  label: string;
  dappApiUrl: string;
  icon?: string;
};

export const VALA_DAPP_API_URLS: Record<AppNetwork, string> = {
  mainnet: "https://vala-wallet.cc/api/dapp/v1",
  testnet: "https://dev.vala-wallet.cc/api/dapp/v1",
  devnet: "https://dev.vala-wallet.cc/api/dapp/v1",
};

/** Built-in remote CIP-0103 wallets shown by default under "Other connection methods". */
export function defaultRemoteWallets(
  network: AppNetwork = "devnet",
): WalletPreset[] {
  return [
    {
      label: "Vala",
      dappApiUrl: VALA_DAPP_API_URLS[network],
    },
  ];
}

function parsePresets(raw: string | undefined): WalletPreset[] {
  if (!raw?.trim()) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((entry) => {
      if (
        typeof entry === "object" &&
        entry !== null &&
        typeof (entry as WalletPreset).label === "string" &&
        typeof (entry as WalletPreset).dappApiUrl === "string"
      ) {
        return [entry as WalletPreset];
      }
      return [];
    });
  } catch {
    return [];
  }
}

function walletPresetsFromEnv(): WalletPreset[] {
  return parsePresets(process.env.NEXT_PUBLIC_WALLET_PRESETS);
}

function gatewayUrlFromEnv(): string | undefined {
  const url = process.env.NEXT_PUBLIC_WALLET_GATEWAY_URL?.trim();
  return url || undefined;
}

/** Deterministic PartyLayer wallet id for a remote CIP-0103 URL. */
export function remoteWalletAdapterId(dappApiUrl: string): string {
  const key = walletUrlKey(dappApiUrl) ?? dappApiUrl.trim();
  let hash = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const slug = key
    .replace(/^https?:\/\//i, "")
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24)
    .toLowerCase();
  return `remote:${slug || "wallet"}-${(hash >>> 0).toString(36)}`;
}

/** Create a PartyLayer remote adapter scoped to the active Canton network for a custom CIP-0103 URL. */
export function createSavedRemoteWalletAdapter(
  label: string,
  dappApiUrl: string,
  icon?: string,
  network: AppNetwork = "devnet",
): WalletAdapter {
  const name = label.trim() || "Remote wallet";
  const url = dappApiUrl.trim();
  return createRemoteWalletAdapter({
    id: remoteWalletAdapterId(url),
    name,
    url,
    ...(icon ? { icon } : {}),
    networks: [network],
  });
}

function tryRemoteAdapter(
  label: string,
  dappApiUrl: string,
  icon?: string,
  network: AppNetwork = "devnet",
): WalletAdapter | null {
  try {
    return createSavedRemoteWalletAdapter(label, dappApiUrl, icon, network);
  } catch {
    return null;
  }
}

/**
 * Additional adapters layered onto PartyLayer's built-in catalog:
 * - Console Wallet native extension adapter (for GET_ACTIVE_CONTRACTS / LEDGER_AUTH)
 * - Optional Wallet Gateway / env presets
 * - Saved custom remote wallet URLs (only when Preferences storage consent is granted)
 */
export function buildAdditionalPartyLayerAdapters(
  network: AppNetwork = "devnet",
): WalletAdapter[] {
  const adapters: WalletAdapter[] = [new ConsoleCip103Adapter()];
  const seen = new Set<string>();

  const addRemote = (label: string, rawUrl: string, icon?: string) => {
    const key = walletUrlKey(rawUrl);
    if (!key || seen.has(key)) return;
    const adapter = tryRemoteAdapter(label, rawUrl, icon, network);
    if (!adapter) return;
    seen.add(key);
    adapters.push(adapter);
  };

  for (const preset of defaultRemoteWallets(network)) {
    addRemote(preset.label, preset.dappApiUrl, preset.icon);
  }

  const gateway = gatewayUrlFromEnv();
  if (gateway) {
    addRemote("Wallet Gateway", gateway);
  }

  for (const preset of walletPresetsFromEnv()) {
    addRemote(preset.label, preset.dappApiUrl, preset.icon);
  }

  if (typeof window !== "undefined" && hasPreferencesConsent()) {
    for (const saved of readSavedWallets()) {
      addRemote(saved.label, saved.dappApiUrl);
    }
  }

  return adapters;
}
