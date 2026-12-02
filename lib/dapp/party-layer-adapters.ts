import type {
  OfficialAdapterFactory,
  WalletAdapter,
} from "@partylayer/core";
import { LoopCip103Adapter } from "@/lib/dapp/loop-cip103-adapter";
import { partyLayerValaAdapterFactory } from "@/lib/dapp/partylayer-vala-adapter";

/**
 * Loop uses its native CIP-0103 provider. Vala keeps its official adapter and
 * popup lifecycle with a narrow PartyLayer connect-response compatibility shim.
 */
export const buildPartyLayerAdditionalAdapters = (): (
  | WalletAdapter
  | OfficialAdapterFactory
)[] => [
  new LoopCip103Adapter(),
  partyLayerValaAdapterFactory,
];
