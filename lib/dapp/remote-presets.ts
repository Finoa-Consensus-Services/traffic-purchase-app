export type WalletPreset = {
  label: string;
  dappApiUrl: string;
  icon?: string;
};

/**
 * Devnet CIP-103 remote gateways a stock RemoteAdapter can drive.
 * Cauri is left out: connect returns a session token that adapter never reads,
 * so the picker waits for a status event that does not arrive.
 */
export const DEVNET_REMOTE_PRESETS: readonly WalletPreset[] = [
  {
    label: "Walley",
    dappApiUrl: "https://api.dev.walley.cc/api/v0/dapp",
    icon: "https://walley.cc/icon.png",
  },
  {
    label: "Vala",
    dappApiUrl: "https://dev.vala-wallet.cc/api/dapp/v1",
    icon: "https://registry.partylayer.xyz/wallets/vala-logo.png",
  },
];

/** Built-in Devnet gateways first, then caller presets. The first URL wins. */
export function remotePresetsForNetwork(
  devnet: boolean,
  extra: readonly WalletPreset[] = [],
): WalletPreset[] {
  const seen = new Set<string>();
  const selected: WalletPreset[] = [];
  for (const preset of [...(devnet ? DEVNET_REMOTE_PRESETS : []), ...extra]) {
    const url = preset.dappApiUrl.trim();
    if (!url || seen.has(url)) continue;
    seen.add(url);
    selected.push({ ...preset, dappApiUrl: url });
  }
  return selected;
}
