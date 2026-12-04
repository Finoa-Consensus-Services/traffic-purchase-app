import {
  loop,
  type Cip103JsPrepareSubmissionRequest,
  type Cip103LedgerApiRequest,
  type Cip103Provider,
  type Network as LoopNetwork,
} from "@fivenorth/loop-sdk";
import {
  ledgerApiBodyToObject,
  normalizeLedgerMethodLower,
  toPartyId,
  toWalletId,
  type AdapterConnectResult,
  type AdapterContext,
  type AdapterDetectResult,
  type CapabilityKey,
  type LedgerApiParams,
  type LedgerApiResult,
  type PersistedSession,
  type Session,
  type SubmitTransactionParams,
  type TxReceipt,
  type WalletAdapter,
} from "@partylayer/core";
import { wrapProviderFailure } from "@/lib/dapp/errors";
import { reportWalletSignatureApproval } from "@/lib/dapp/signature-approval";
import { reportWalletFailure } from "@/lib/dapp/wallet-interaction";
import {
  COMPLETIONS_QUERY,
  COMPLETIONS_RESOURCE,
} from "@/lib/purchase/ledger-update-id";

type LoopClient = Pick<typeof loop, "getCip103Provider" | "init">;
type BrowserStorage = Pick<Storage, "removeItem">;

export const LOOP_SESSION_STORAGE_KEY = "loop_connect";
export const PARTY_LAYER_SESSION_STORAGE_KEY = "partylayer_active_session";

const browserStorage = (): BrowserStorage | null => {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

/** Clear only the wallet records owned by Loop and PartyLayer. */
export const clearLoopPartyLayerSession = (
  storage: BrowserStorage | null = browserStorage(),
): void => {
  if (!storage) return;
  try {
    storage.removeItem(LOOP_SESSION_STORAGE_KEY);
    storage.removeItem(PARTY_LAYER_SESSION_STORAGE_KEY);
  } catch {
    // A fresh in-memory connection can still be attempted when storage is blocked.
  }
};

type LoopLedgerParams = LedgerApiParams & {
  query?: Record<string, unknown>;
  path?: Record<string, unknown>;
};

/**
 * Loop rejects a resource that already contains a query string. PartyLayer's
 * bridge also drops `query` before this adapter sees it. Completions need
 * that query as its own field, which is the shape Loop's CIP-0103 provider
 * accepts.
 */
function ledgerRequestForLoop(params: LedgerApiParams): Cip103LedgerApiRequest {
  const extra = params as LoopLedgerParams;
  const resource = extra.resource.split("?")[0] ?? extra.resource;
  const query =
    resource === COMPLETIONS_RESOURCE
      ? { ...COMPLETIONS_QUERY, ...(extra.query ?? {}) }
      : extra.query;
  return {
    requestMethod: normalizeLedgerMethodLower(extra.requestMethod),
    resource,
    ...(extra.body === undefined
      ? {}
      : { body: ledgerApiBodyToObject(extra.body) }),
    ...(query && Object.keys(query).length > 0 ? { query } : {}),
    ...(extra.path && Object.keys(extra.path).length > 0
      ? { path: extra.path }
      : {}),
  };
}

const LOOP_CAPABILITIES: CapabilityKey[] = [
  "connect",
  "disconnect",
  "restore",
  "submitTransaction",
  "ledgerApi",
];

type CantonNetwork = "devnet" | "testnet" | "mainnet" | "local";

const PARTY_LAYER_NETWORKS = {
  devnet: "canton:da-devnet",
  testnet: "canton:da-testnet",
  mainnet: "canton:da-mainnet",
  local: "canton:da-local",
} as const satisfies Record<CantonNetwork, string>;

/** Loop reports `canton:devnet`; PartyLayer's Devnet id is `canton:da-devnet`. */
const loopNetworkName = (network: string): CantonNetwork | null => {
  const reference = network.replace(/^canton:/, "").replace(/^da-/, "");

  if (reference === "devnet" || reference === "dev") return "devnet";
  if (reference === "testnet" || reference === "test") return "testnet";
  if (reference === "mainnet" || reference === "main") return "mainnet";
  if (reference === "local") return "local";
  return null;
};

const toLoopNetwork = (network: string): LoopNetwork => {
  const loopNetwork = loopNetworkName(network);
  if (loopNetwork) return loopNetwork;
  throw new Error(`Loop wallet does not support the "${network}" network.`);
};

const toPartyLayerNetwork = (network: string): string => {
  const loopNetwork = loopNetworkName(network);
  return loopNetwork ? PARTY_LAYER_NETWORKS[loopNetwork] : network;
};

const isPrepareExecuteRequest = (
  value: unknown,
): value is Cip103JsPrepareSubmissionRequest =>
  typeof value === "object" &&
  value !== null &&
  Array.isArray((value as { commands?: unknown }).commands);

/**
 * PartyLayer's bundled Loop adapter proxies only a small legacy Ledger API
 * subset. This adapter keeps the same wallet id and delegates to Loop's native
 * CIP-0103 provider, including ledger-end and one-step sign-and-submit.
 */
export class LoopCip103Adapter implements WalletAdapter {
  readonly walletId = toWalletId("loop");
  readonly name = "5N Loop";

  private provider: Cip103Provider | null = null;
  private initializedNetwork: LoopNetwork | null = null;

  constructor(private readonly client: LoopClient = loop) {}

  getCapabilities(): CapabilityKey[] {
    return [...LOOP_CAPABILITIES];
  }

  async detectInstalled(): Promise<AdapterDetectResult> {
    if (typeof window === "undefined") {
      return {
        installed: false,
        availability: {
          kind: "unknown",
          reason: "Browser environment required",
        },
        reason: "Browser environment required",
      };
    }

    return {
      installed: false,
      availability: { kind: "no-local-install" },
      reason: "Scan the QR with the Loop app — nothing is installed locally",
    };
  }

  async connect(
    ctx: AdapterContext,
    opts?: { timeoutMs?: number },
  ): Promise<AdapterConnectResult> {
    try {
      return await this.connectProvider(ctx, ctx.network, opts?.timeoutMs);
    } catch (error) {
      if (!this.shouldRecoverConnection(error)) {
        reportWalletFailure("loop", "connection", error);
        throw wrapProviderFailure("loop", "connection", error);
      }
      ctx.logger.warn("Resetting a stale Loop session before reconnecting", error);
      await this.resetProvider();
      try {
        return await this.connectProvider(ctx, ctx.network, opts?.timeoutMs);
      } catch (retryError) {
        reportWalletFailure("loop", "connection", retryError);
        throw wrapProviderFailure("loop", "connection", retryError);
      }
    }
  }

  async disconnect(_ctx: AdapterContext, _session: Session): Promise<void> {
    await this.resetProvider();
  }

  async restore(
    ctx: AdapterContext,
    persisted: PersistedSession,
  ): Promise<Session | null> {
    if (persisted.expiresAt && Date.now() >= persisted.expiresAt) {
      return null;
    }

    try {
      const provider = this.initialize(ctx, persisted.network);
      const connection = await provider.request({ method: "isConnected" });
      if (!connection.isConnected || connection.isNetworkConnected === false) {
        clearLoopPartyLayerSession();
        this.provider = null;
        return null;
      }

      const [account, network] = await Promise.all([
        provider.request({ method: "getPrimaryAccount" }),
        provider.request({ method: "getActiveNetwork" }),
      ]);
      if (account.partyId !== persisted.partyId) {
        clearLoopPartyLayerSession();
        this.provider = null;
        return null;
      }
      const restoredNetwork = toPartyLayerNetwork(network.networkId);
      if (restoredNetwork !== toPartyLayerNetwork(persisted.network)) {
        clearLoopPartyLayerSession();
        this.provider = null;
        return null;
      }

      return {
        ...persisted,
        walletId: this.walletId,
        partyId: toPartyId(account.partyId),
        network: restoredNetwork,
        capabilitiesSnapshot: this.getCapabilities(),
      };
    } catch (error) {
      ctx.logger.warn("Failed to restore Loop CIP-0103 session", error);
      clearLoopPartyLayerSession();
      this.provider = null;
      return null;
    }
  }

  async submitTransaction(
    _ctx: AdapterContext,
    _session: Session,
    params: SubmitTransactionParams,
  ): Promise<TxReceipt> {
    const provider = this.requireProvider();
    if (!isPrepareExecuteRequest(params.signedTx)) {
      throw new Error("Loop requires a CIP-0103 prepare-execute request.");
    }

    const onTxChanged = (event: unknown) => {
      reportWalletSignatureApproval(event);
    };
    provider.on("txChanged", onTxChanged);
    const result = await provider
      .request({
        method: "prepareExecuteAndWait",
        params: params.signedTx,
      })
      .catch((error: unknown) => {
        reportWalletFailure("loop", "transaction preparation", error);
        throw wrapProviderFailure("loop", "transaction preparation", error);
      })
      .finally(() => {
        provider.removeListener("txChanged", onTxChanged);
      });
    const executed = result.tx;

    if (!executed.payload.updateId) {
      throw new Error("Loop did not return an executed ledger update.");
    }

    return {
      commandId: executed.commandId,
      completionOffset: executed.payload.completionOffset,
      submittedAt: Date.now(),
      updateId: executed.payload.updateId,
    };
  }

  async ledgerApi(
    _ctx: AdapterContext,
    _session: Session,
    params: LedgerApiParams,
  ): Promise<LedgerApiResult> {
    const request = ledgerRequestForLoop(params);
    const result = await this.requireProvider().request({
      method: "ledgerApi",
      params: request,
    });

    return { response: JSON.stringify(result) };
  }

  private initialize(
    ctx: AdapterContext,
    network: string,
    connectTimeoutMs?: number,
  ): Cip103Provider {
    if (typeof window === "undefined") {
      throw new Error("Loop wallet requires a browser environment.");
    }

    const loopNetwork = toLoopNetwork(network);
    if (this.initializedNetwork === null) {
      this.client.init({
        appName: ctx.appName,
        network: loopNetwork,
        options: {
          openMode: "popup",
          requestSigningMode: "popup",
        },
      });
      this.initializedNetwork = loopNetwork;
    } else if (this.initializedNetwork !== loopNetwork) {
      throw new Error(
        `Loop was initialized for ${this.initializedNetwork}; reload before connecting to ${loopNetwork}.`,
      );
    }
    this.provider = this.client.getCip103Provider(
      connectTimeoutMs === undefined ? undefined : { connectTimeoutMs },
    );
    return this.provider;
  }

  private async connectProvider(
    ctx: AdapterContext,
    network: string,
    connectTimeoutMs?: number,
  ): Promise<AdapterConnectResult> {
    const provider = this.initialize(ctx, network, connectTimeoutMs);
    const connection = await provider.request({ method: "connect" });
    if (!connection.isConnected || connection.isNetworkConnected === false) {
      throw new Error(
        connection.reason ??
          connection.networkReason ??
          "Loop did not establish a wallet session.",
      );
    }

    const [account, activeNetwork] = await Promise.all([
      provider.request({ method: "getPrimaryAccount" }),
      provider.request({ method: "getActiveNetwork" }),
    ]);
    const expectedNetwork = toPartyLayerNetwork(network);
    const connectedNetwork = toPartyLayerNetwork(activeNetwork.networkId);
    if (expectedNetwork !== connectedNetwork) {
      throw new Error(
        `Loop connected to ${activeNetwork.networkId}, but this app requires ${expectedNetwork}.`,
      );
    }

    const partyId = toPartyId(account.partyId);
    return {
      partyId,
      session: {
        walletId: this.walletId,
        partyId,
        network: connectedNetwork,
        createdAt: Date.now(),
      },
      capabilities: this.getCapabilities(),
    };
  }

  private shouldRecoverConnection(error: unknown): boolean {
    if (!(error instanceof Error)) return true;
    const message = error.message.toLowerCase();
    return (
      message.includes("unauthor") ||
      message.includes("disconnect") ||
      message.includes("network") ||
      message.includes("session") ||
      message.includes("ticket") ||
      message.includes("connect")
    );
  }

  private async resetProvider(): Promise<void> {
    const provider = this.provider;
    this.provider = null;
    if (provider) {
      try {
        await provider.request({ method: "disconnect" });
      } catch {
        // The local records still have to be removed when the remote ticket is stale.
      }
    }
    clearLoopPartyLayerSession();
  }

  private requireProvider(): Cip103Provider {
    if (!this.provider) {
      throw new Error("Connect the Loop wallet before making a request.");
    }
    return this.provider;
  }
}
