import {
  browserSessionStore,
  normalizeWalletHost,
  VALA_PROVIDER_ID,
  VALA_WALLET_NAME,
  ValaProvider,
  type ValaProviderDeps,
} from "@vala-wallet/dapp-sdk";
import type {
  OfficialAdapterFactory,
  OfficialProvider,
  OfficialProviderAdapter,
} from "@partylayer/core";
import { wrapValaProviderForPartyLayer } from "@/lib/dapp/vala-partylayer-provider";

type ValaPopup = Exclude<
  ReturnType<ValaProviderDeps["openPopup"]>,
  null
>;

type ValaLoginPopup = {
  authenticated: boolean;
  popup: ValaPopup;
};

const VALA_AUTH_SUCCESS = "SPLICE_WALLET_IDP_AUTH_SUCCESS";

function createPartyLayerValaAdapter(host: string): OfficialProviderAdapter {
  const walletHost = normalizeWalletHost(host);
  let activeLoginPopup: ValaLoginPopup | null = null;
  const messageWrappers = new WeakMap<
    (event: MessageEvent) => void,
    (event: MessageEvent) => void
  >();
  const messages: ValaProviderDeps["messages"] =
    typeof window === "undefined"
      ? {
          addEventListener: () => {},
          removeEventListener: () => {},
        }
      : {
          addEventListener: (_type, handler) => {
            const wrapped = (event: MessageEvent) => {
              const login = activeLoginPopup;
              const data = event.data as {
                sessionId?: unknown;
                token?: unknown;
                type?: unknown;
              } | null;
              if (
                login &&
                event.origin === walletHost &&
                event.source === login.popup &&
                data?.type === VALA_AUTH_SUCCESS &&
                typeof data.token === "string" &&
                data.token.length > 0 &&
                typeof data.sessionId === "string" &&
                data.sessionId.length > 0
              ) {
                login.authenticated = true;
              }
              handler(event);
            };
            messageWrappers.set(handler, wrapped);
            window.addEventListener("message", wrapped);
          },
          removeEventListener: (_type, handler) => {
            const wrapped = messageWrappers.get(handler);
            if (!wrapped) return;
            window.removeEventListener("message", wrapped);
            messageWrappers.delete(handler);
          },
        };
  const provider = new ValaProvider({
    host: walletHost,
    dappOrigin:
      typeof window === "undefined" ? "null" : window.location.origin,
    sessionStore: browserSessionStore(walletHost),
    messages,
    openPopup: (url) => {
      if (typeof window === "undefined") return null;
      if (url !== "about:blank") {
        let parsed: URL;
        try {
          parsed = new URL(url);
        } catch {
          return null;
        }
        if (parsed.origin !== walletHost) {
          return null;
        }
      }
      const popup = window.open(
        url,
        "vala-wallet",
        "popup,width=480,height=720",
      );
      if (popup && url !== "about:blank") {
        activeLoginPopup = { authenticated: false, popup };
      }
      return popup;
    },
    fetch: globalThis.fetch.bind(globalThis),
  });
  const wrapped = wrapValaProviderForPartyLayer(
    provider as OfficialProvider,
    {
      activeConnection: () => {
        const login = activeLoginPopup;
        if (!login) return null;
        return {
          get cancelled() {
            return login.popup.closed && !login.authenticated;
          },
        };
      },
    },
  );

  return {
    providerId: VALA_PROVIDER_ID,
    name: VALA_WALLET_NAME,
    type: "remote",
    detect: () => Promise.resolve(true),
    provider: () => wrapped,
    restore: async () => {
      const restored = await provider.restore();
      return restored ? wrapped : null;
    },
    teardown: () => {
      activeLoginPopup = null;
      provider.teardown();
    },
  };
}

/**
 * Keep Vala's official provider behavior while retaining the popup handle.
 * The handle lets the PartyLayer wrapper terminate a connection immediately
 * when the user closes the login window instead of holding its native lock for
 * Vala's five-minute login timeout.
 */
export const partyLayerValaAdapterFactory = {
  providerId: VALA_PROVIDER_ID,
  name: VALA_WALLET_NAME,
  create: createPartyLayerValaAdapter,
} satisfies OfficialAdapterFactory;
