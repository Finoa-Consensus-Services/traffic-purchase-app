import type {
  ProviderAdapter,
  WalletInfo,
} from "@canton-network/core-wallet-discovery";
import type { RequestArgs } from "@canton-network/core-types";
import type { RpcTypes as DappRpcTypes } from "@canton-network/core-wallet-dapp-rpc-client";
import {
  browserSessionStore,
  normalizeWalletHost,
  VALA_PROVIDER_ID,
  VALA_WALLET_NAME,
  ValaProvider,
  type ValaProviderDeps,
} from "@vala-wallet/dapp-sdk";
import type { OfficialAdapterFactory } from "@partylayer/core";
import {
  wrapProviderFailure,
  type WalletFailurePhase,
} from "@/lib/dapp/errors";
import { reportWalletFailure } from "@/lib/dapp/wallet-interaction";
import {
  createTimedValaFetch,
  createValaPopupTracker,
  type ValaPopupLike,
} from "@/lib/dapp/vala-popup-guard";
import { failedValaConnectionReason } from "@/lib/dapp/vala-connection";

class GuardedValaProvider extends ValaProvider {
  constructor(
    deps: ValaProviderDeps,
    private readonly closePendingPopups: () => void,
  ) {
    super(deps);
  }

  override async request<M extends keyof DappRpcTypes>(
    args: RequestArgs<DappRpcTypes, M>,
  ): Promise<DappRpcTypes[M]["result"]> {
    const phase: WalletFailurePhase =
      args.method === "connect"
        ? "connection"
        : args.method === "prepareExecute" ||
            args.method === "prepareExecuteAndWait"
          ? "transaction preparation"
          : "submission";
    const closesApprovalPopup =
      args.method === "prepareExecute" ||
      args.method === "prepareExecuteAndWait" ||
      args.method === "signMessage";
    try {
      const result = await super.request(args);
      const failedConnection =
        args.method === "connect"
          ? failedValaConnectionReason(result)
          : null;
      if (failedConnection) {
        try {
          await super.request({ method: "disconnect" });
        } catch {
          // Vala clears its local token before asking the stale remote session to disconnect.
        }
        throw new Error(failedConnection);
      }
      return result;
    } catch (error) {
      if (closesApprovalPopup) {
        this.closePendingPopups();
      }
      reportWalletFailure(VALA_PROVIDER_ID, phase, error);
      throw wrapProviderFailure(VALA_PROVIDER_ID, phase, error);
    } finally {
      if (closesApprovalPopup) this.closePendingPopups();
    }
  }

  override teardown(): void {
    this.closePendingPopups();
    super.teardown();
  }
}

export class GuardedValaAdapter implements ProviderAdapter {
  readonly providerId = VALA_PROVIDER_ID;
  readonly name = VALA_WALLET_NAME;
  readonly type = "remote" as const;
  private readonly host: string;
  private readonly providerInstance: GuardedValaProvider;

  constructor(
    host: string,
    options: {
      dappOrigin?: string;
      fetch?: typeof fetch;
      openWindow?: (url: string) => Window | null;
      timeoutMs?: number;
      sessionStore?: ValaProviderDeps["sessionStore"];
      messages?: ValaProviderDeps["messages"];
    } = {},
  ) {
    this.host = normalizeWalletHost(host);
    const openWindow =
      options.openWindow ??
      ((url: string) =>
        typeof window === "undefined"
          ? null
          : window.open(url, "vala-wallet", "popup,width=480,height=720"));
    const tracker = createValaPopupTracker(
      this.host,
      (url) => openWindow(url) as unknown as ValaPopupLike | null,
    );
    const fetchImpl =
      options.fetch ??
      (typeof globalThis.fetch === "function"
        ? globalThis.fetch.bind(globalThis)
        : (() => Promise.reject(new Error("Fetch is unavailable"))) as typeof fetch);
    this.providerInstance = new GuardedValaProvider(
      {
        host: this.host,
        dappOrigin:
          options.dappOrigin ??
          (typeof window === "undefined" ? "null" : window.location.origin),
        sessionStore: options.sessionStore ?? browserSessionStore(this.host),
        messages:
          options.messages ??
          (typeof window === "undefined"
            ? {
                addEventListener: () => {},
                removeEventListener: () => {},
              }
            : window),
        openPopup: tracker.open,
        fetch: createTimedValaFetch(fetchImpl, options.timeoutMs),
      },
      tracker.closePending,
    );
  }

  getInfo(): WalletInfo {
    return {
      providerId: this.providerId,
      name: this.name,
      type: this.type,
      url: this.host,
    };
  }

  detect(): Promise<boolean> {
    return Promise.resolve(true);
  }

  provider(): GuardedValaProvider {
    return this.providerInstance;
  }

  restore(): Promise<GuardedValaProvider | null> {
    return this.providerInstance.restore() as Promise<GuardedValaProvider | null>;
  }

  teardown(): void {
    this.providerInstance.teardown();
  }
}

export const guardedValaAdapterFactory = {
  providerId: VALA_PROVIDER_ID,
  name: VALA_WALLET_NAME,
  create: (host: string) => new GuardedValaAdapter(host),
} satisfies OfficialAdapterFactory;
