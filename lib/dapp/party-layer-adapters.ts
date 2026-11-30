import type { WalletAdapter } from "@partylayer/core";
import { LoopCip103Adapter } from "@/lib/dapp/loop-cip103-adapter";

/**
 * Override only Loop. Vala must stay registry-managed so PartyLayer loads the
 * official adapter and preserves its approval popup lifecycle.
 */
export const buildPartyLayerAdditionalAdapters = (): WalletAdapter[] => [
  new LoopCip103Adapter(),
];
