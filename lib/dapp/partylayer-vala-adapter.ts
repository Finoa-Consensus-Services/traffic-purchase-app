import {
  valaAdapterFactory,
  type ValaAdapter,
} from "@vala-wallet/dapp-sdk";
import type {
  OfficialAdapterFactory,
  OfficialProvider,
  OfficialProviderAdapter,
} from "@partylayer/core";
import { wrapValaProviderForPartyLayer } from "@/lib/dapp/vala-partylayer-provider";

function wrapOfficialValaAdapter(adapter: ValaAdapter): OfficialProviderAdapter {
  const providers = new WeakMap<object, OfficialProvider>();
  const wrap = (provider: OfficialProvider) => {
    const key = provider as object;
    const existing = providers.get(key);
    if (existing) return existing;
    const wrapped = wrapValaProviderForPartyLayer(provider);
    providers.set(key, wrapped);
    return wrapped;
  };

  return {
    providerId: adapter.providerId,
    name: adapter.name,
    type: adapter.type,
    detect: () => adapter.detect(),
    provider: () => wrap(adapter.provider()),
    restore: async () => {
      const restored = await adapter.restore();
      return restored ? wrap(restored) : null;
    },
    teardown: () => adapter.teardown(),
  };
}

/**
 * Keep Vala's official adapter and popup lifecycle, but accept its current
 * connect acknowledgement. PartyLayer immediately verifies the primary account
 * and status after this response, so an unauthenticated session still fails.
 */
export const partyLayerValaAdapterFactory = {
  providerId: valaAdapterFactory.providerId,
  name: valaAdapterFactory.name,
  create: (host: string) =>
    wrapOfficialValaAdapter(valaAdapterFactory.create(host)),
} satisfies OfficialAdapterFactory;
