import type {
  OfficialAdapterFactory,
  WalletAdapter,
} from "@partylayer/core";
import { ConsoleCip103Adapter } from "@/lib/dapp/console-cip103-adapter";
import { LoopCip103Adapter } from "@/lib/dapp/loop-cip103-adapter";
import { partyLayerValaAdapterFactory } from "@/lib/dapp/partylayer-vala-adapter";

/**
 * Loop uses its native CIP-0103 provider. Vala keeps its official adapter and
 * popup lifecycle with a narrow PartyLayer connect-response compatibility shim.
 * Console is registered here so the announced native owner cannot replace it:
 * that owner drops the session after the extension has already accepted.
 */
export const buildPartyLayerAdditionalAdapters = (): (
  | WalletAdapter
  | OfficialAdapterFactory
)[] => [
  new LoopCip103Adapter(),
  new ConsoleCip103Adapter(),
  partyLayerValaAdapterFactory,
];
