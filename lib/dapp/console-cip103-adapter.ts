import {
  detectNetworkMismatch,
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

type ConsoleRequest = { method: string; params?: unknown };

export type ConsoleProvider = {
  request(args: ConsoleRequest): Promise<unknown>;
  on?(event: string, listener: (event: unknown) => void): void;
  removeListener?(event: string, listener: (event: unknown) => void): void;
};

type ConsoleAccount = {
  partyId?: unknown;
  networkId?: unknown;
  publicKey?: unknown;
};

type ConsoleStatus = {
  isConnected?: unknown;
  connection?: { isConnected?: unknown; reason?: unknown };
  network?: { networkId?: unknown; id?: unknown };
};

type ConsoleNetworkInfo = {
  id?: unknown;
  networkId?: unknown;
};

const CONSOLE_CAPABILITIES: CapabilityKey[] = [
  "connect",
  "disconnect",
  "restore",
  "submitTransaction",
  "ledgerApi",
];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isConsoleProvider = (value: unknown): value is ConsoleProvider =>
  isRecord(value) && typeof value.request === "function";

/** Chrome extension id from the PartyLayer registry entry for Console. */
export const CONSOLE_EXTENSION_ID = "lpnfhpbpmlobjlgkdmnjieeihjmihhjd";

/** Qualified template id required by Console's token-standard active-contracts endpoint. */
export const CONSOLE_AMULET_TEMPLATE_ID = "#splice-amulet:Splice.Amulet:Amulet";

const INJECTION_PATHS = ["consoleWallet", "canton", "cantonWallet", "splice"] as const;

/** Console's extension protocol, from @console-wallet/dapp-sdk 3.0.0. */
const CONSOLE_MESSAGE_TARGET = "consoleWalletPixelplex";
const CONSOLE_SDK_VERSION = "3.0.0";

const PROBE_TIMEOUT_MS = 2_500;
const DISCONNECT_TIMEOUT_MS = 3_000;
const LEDGER_TIMEOUT_MS = 20_000;
const APPROVAL_TIMEOUT_MS = 60_000;
const EXECUTE_TIMEOUT_MS = 120_000;

function providerId(provider: ConsoleProvider): string | null {
  const id = (provider as { id?: unknown }).id;
  return typeof id === "string" && id.length > 0 ? id : null;
}

function providersIn(value: unknown): ConsoleProvider[] {
  if (isConsoleProvider(value)) return [value];
  if (!isRecord(value)) return [];
  return Object.values(value).filter(isConsoleProvider);
}

export function isConsoleAnnouncement(id: string, name?: string): boolean {
  return id === CONSOLE_EXTENSION_ID || /console/i.test(name ?? "");
}

/**
 * Console may inject `window.consoleWallet`, or it may own `window.canton`.
 * Another wallet can also sit on `window.canton`, so that global is used only
 * when its id is Console's extension id.
 */
export function injectedConsoleProvider(): ConsoleProvider | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as Record<string, unknown>;
  const dedicated = providersIn(win.consoleWallet);
  const identified = INJECTION_PATHS.flatMap((path) => providersIn(win[path])).find(
    (provider) => providerId(provider) === CONSOLE_EXTENSION_ID,
  );
  return identified ?? dedicated[0] ?? null;
}

/** Console's registry transport is `announce`, not a page global. */
async function announcedConsoleProvider(): Promise<ConsoleProvider | null> {
  if (typeof window === "undefined") return null;
  const { discoverAnnouncedProviders } = await import("@partylayer/provider");
  const found = await discoverAnnouncedProviders({ timeoutMs: 1200 });
  const match = found.find((entry) => isConsoleAnnouncement(entry.id, entry.name));
  return match && isConsoleProvider(match.provider) ? match.provider : null;
}

/**
 * Map Console's reported network identifiers (`canton:devnet`, `canton:da-devnet`,
 * `CANTON_NETWORK_DEV`, `CANTON_NETWORK_TEST`, `CANTON_NETWORK`) onto PartyLayer's
 * canonical network ids.
 */
export function consoleNetwork(reported: string | undefined, fallback: string): string {
  if (reported === "CANTON_NETWORK_DEV") return "devnet";
  if (reported === "CANTON_NETWORK_TEST") return "testnet";
  if (reported === "CANTON_NETWORK") return "mainnet";
  const alias = reported?.replace(/^canton:/, "").replace(/^da-/, "");
  if (
    alias === "devnet" ||
    alias === "testnet" ||
    alias === "mainnet" ||
    alias === "local"
  ) {
    return alias;
  }
  return fallback;
}

function consoleNetworkVariant(network: string): string {
  if (
    network === "CANTON_NETWORK_DEV" ||
    network === "CANTON_NETWORK_TEST" ||
    network === "CANTON_NETWORK"
  ) {
    return network;
  }
  const alias = network.replace(/^canton:/, "").replace(/^da-/, "");
  if (alias === "testnet" || alias === "test") return "CANTON_NETWORK_TEST";
  if (alias === "mainnet" || alias === "main") return "CANTON_NETWORK";
  return "CANTON_NETWORK_DEV";
}

function isPrepareExecuteRequest(value: unknown): value is { commands: unknown[] } {
  return isRecord(value) && Array.isArray(value.commands);
}

/**
 * Build Console's strict `ExecuteRequest` (`Omit<PrepareTransactionBodyDTO, "partyId">`,
 * `additionalProperties: false` in @console-wallet/dapp-sdk 3.0.0).
 */
export function consoleExecuteFields(signedTx: Record<string, unknown>): Record<string, unknown> {
  const fields: Record<string, unknown> = {
    commands: signedTx.commands,
  };
  if (Array.isArray(signedTx.actAs)) fields.actAs = signedTx.actAs;
  if (typeof signedTx.commandId === "string" && signedTx.commandId.length > 0) {
    fields.commandId = signedTx.commandId;
  }
  if (Array.isArray(signedTx.disclosedContracts)) {
    fields.disclosedContracts = signedTx.disclosedContracts
      .filter(isRecord)
      .map((item) => ({
        ...(typeof item.contractId === "string" ? { contractId: item.contractId } : {}),
        createdEventBlob: item.createdEventBlob,
        ...(typeof item.synchronizerId === "string" ? { synchronizerId: item.synchronizerId } : {}),
        ...(typeof item.templateId === "string" ? { templateId: item.templateId } : {}),
      }));
  }
  if (Array.isArray(signedTx.packageIdSelectionPreference)) {
    fields.packageIdSelectionPreference = signedTx.packageIdSelectionPreference;
  }
  if (Array.isArray(signedTx.readAs)) fields.readAs = signedTx.readAs;
  if (typeof signedTx.synchronizerId === "string" && signedTx.synchronizerId.length > 0) {
    fields.synchronizerId = signedTx.synchronizerId;
  }
  return fields;
}

type LedgerRequest = LedgerApiParams & {
  query?: Record<string, unknown>;
  path?: Record<string, unknown>;
};

export type ConsoleTransport = (
  type: string,
  fields: Record<string, unknown>,
  timeoutMs?: number,
) => Promise<unknown>;

/**
 * Console's ledger proxy expects `GET`/`POST`, a JSON string `body`, and a Bearer
 * `accessToken` from `LEDGER_AUTH`. Keep `/v2/state/*` paths intact to match the
 * proxy allowlist.
 */
export function consoleLedgerFields(
  params: LedgerApiParams,
  network: string,
  accessToken: string,
): Record<string, unknown> {
  const extra = params as LedgerRequest;
  const resource = extra.resource.split("?")[0] ?? extra.resource;
  const query =
    resource === COMPLETIONS_RESOURCE
      ? { ...COMPLETIONS_QUERY, ...(extra.query ?? {}) }
      : extra.query;
  const method = extra.requestMethod.toUpperCase();
  return {
    requestMethod: method === "GET" || method === "POST" ? method : "POST",
    resource,
    body:
      extra.body === undefined
        ? ""
        : typeof extra.body === "string"
          ? extra.body
          : JSON.stringify(extra.body),
    ...(query === undefined ? {} : { query: JSON.stringify(query) }),
    ...(extra.path === undefined ? {} : { path: JSON.stringify(extra.path) }),
    network: consoleNetworkVariant(network),
    accessToken,
  };
}

function parseJsonBody(body: unknown): Record<string, unknown> | null {
  if (isRecord(body)) return body;
  if (typeof body !== "string" || !body.trim()) return null;
  try {
    const parsed = JSON.parse(body) as unknown;
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function normalizeConsoleTemplateId(templateId: string): string {
  const trimmed = templateId.trim();
  if (trimmed === "Splice.Amulet:Amulet") return CONSOLE_AMULET_TEMPLATE_ID;
  return trimmed;
}

function isQualifiedTemplateId(templateId: string): boolean {
  return /^#?[^:]+:[^:]+:[^:]+$/.test(templateId);
}

/**
 * Translate a Canton `/v2/state/active-contracts` body into Console's
 * `GET_ACTIVE_CONTRACTS` payload (`/api/v1/token-standard/active-contracts/get`).
 * That endpoint requires no `LEDGER_AUTH` challenge signature and returns full
 * `JsActiveContract` rows for qualified templates such as `#splice-amulet:Splice.Amulet:Amulet`.
 */
export function consoleActiveContractsFields(
  body: unknown,
  fallbackPartyId: string,
  network: string,
): { parties: string[]; templateIds: string[]; network: string } {
  const parsed = parseJsonBody(body);
  const filtersContainer =
    parsed && isRecord(parsed.eventFormat)
      ? parsed.eventFormat
      : parsed && isRecord(parsed.filter)
        ? parsed.filter
        : null;
  const filtersByParty =
    filtersContainer && isRecord(filtersContainer.filtersByParty)
      ? filtersContainer.filtersByParty
      : null;

  const parties =
    filtersByParty && Object.keys(filtersByParty).length > 0
      ? Object.keys(filtersByParty)
      : [fallbackPartyId];

  const templateIds = new Set<string>();
  if (filtersByParty) {
    for (const partyFilter of Object.values(filtersByParty)) {
      if (!isRecord(partyFilter) || !Array.isArray(partyFilter.cumulative)) continue;
      for (const entry of partyFilter.cumulative) {
        if (!isRecord(entry) || !isRecord(entry.identifierFilter)) continue;
        const templateFilter = entry.identifierFilter.TemplateFilter;
        if (!isRecord(templateFilter) || !isRecord(templateFilter.value)) continue;
        const rawTemplate = templateFilter.value.templateId;
        if (typeof rawTemplate !== "string") continue;
        const normalized = normalizeConsoleTemplateId(rawTemplate);
        if (isQualifiedTemplateId(normalized)) {
          templateIds.add(normalized);
        }
      }
    }
  }

  if (templateIds.size === 0) {
    templateIds.add(CONSOLE_AMULET_TEMPLATE_ID);
  }

  return {
    parties,
    templateIds: [...templateIds],
    network: consoleNetworkVariant(network),
  };
}

/**
 * Console's `GET_ACTIVE_CONTRACTS` returns `{ items: [{ workflowId, contractEntry: { JsActiveContract: { contractId, templateId, createArgument, offset, ... } } }] }`,
 * putting createdEvent fields directly on `JsActiveContract`. Wrap them into the
 * standard Canton v2 `activeContracts` shape (`JsActiveContract.createdEvent`) so
 * shared ledger parsers work unchanged.
 */
export function normalizeConsoleActiveContracts(
  raw: unknown,
): { activeContracts: unknown[]; maxOffset: number } | null {
  if (!isRecord(raw) || !Array.isArray(raw.items)) return null;
  let maxOffset = 0;
  const activeContracts = raw.items.map((item) => {
    if (!isRecord(item)) return item;
    const entry = item.contractEntry;
    if (isRecord(entry) && isRecord(entry.JsActiveContract)) {
      const active = entry.JsActiveContract;
      const offsetCandidate =
        typeof active.offset === "number"
          ? active.offset
          : isRecord(active.createdEvent) && typeof active.createdEvent.offset === "number"
            ? active.createdEvent.offset
            : 0;
      if (Number.isFinite(offsetCandidate) && offsetCandidate > maxOffset) {
        maxOffset = offsetCandidate;
      }
      if (!isRecord(active.createdEvent) && typeof active.contractId === "string") {
        return {
          workflowId: typeof item.workflowId === "string" ? item.workflowId : "",
          contractEntry: {
            JsActiveContract: {
              createdEvent: active,
              ...(typeof active.synchronizerId === "string"
                ? { synchronizerId: active.synchronizerId }
                : {}),
              reassignmentCounter: 0,
            },
          },
        };
      }
    }
    return item;
  });
  return { activeContracts, maxOffset };
}

function toConsoleError(raw: unknown, fallbackMessage: string): Error {
  if (raw instanceof Error) return raw;
  const message =
    typeof raw === "string" && raw.trim().length > 0
      ? raw
      : isRecord(raw) && typeof raw.message === "string" && raw.message.trim().length > 0
        ? raw.message
        : fallbackMessage;
  const error = new Error(message);
  if (isRecord(raw)) {
    if (typeof raw.code === "number" || typeof raw.code === "string") {
      Object.assign(error, { code: raw.code });
    }
    if (typeof raw.status === "number") {
      Object.assign(error, { status: raw.status });
    }
    if ("data" in raw) {
      Object.assign(error, { data: raw.data });
    }
  }
  return error;
}

function isAuthError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const record = error as { status?: unknown; code?: unknown; message?: unknown };
  if (record.status === 401 || record.status === 403) return true;
  if (record.code === 401 || record.code === 403 || record.code === 4100) return true;
  const message = typeof record.message === "string" ? record.message : "";
  return /\b(401|403)\b|forbidden|unauthorized|expired/i.test(message);
}

function consoleWindowRequest(
  type: string,
  fields: Record<string, unknown>,
  timeoutMs = LEDGER_TIMEOUT_MS,
): Promise<unknown> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Console Wallet requires a browser."));
  }
  const id = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      window.removeEventListener("message", onMessage);
      reject(new Error(`Console ${type} timed out`));
    }, timeoutMs);
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window) return;
      const data = event.data as {
        target?: unknown;
        type?: unknown;
        id?: unknown;
        error?: unknown;
        data?: unknown;
      };
      if (
        data?.target !== CONSOLE_MESSAGE_TARGET ||
        data.type !== `${type}_RESPONSE` ||
        data.id != id
      ) {
        return;
      }
      clearTimeout(timer);
      window.removeEventListener("message", onMessage);
      if (data.error) {
        reject(toConsoleError(data.error, `Console Wallet ${type} failed.`));
        return;
      }
      resolve(data.data);
    };
    window.addEventListener("message", onMessage);
    window.postMessage(
      {
        type,
        target: CONSOLE_MESSAGE_TARGET,
        sdkVersion: CONSOLE_SDK_VERSION,
        id,
        fromOrigin: window.location.origin,
        capability: "Canton",
        ...fields,
      },
      "*",
    );
  });
}

function executedUpdate(result: unknown): {
  status?: string;
  commandId?: string;
  updateId?: string;
  completionOffset?: number;
} {
  const record = isRecord(result) ? result : {};
  const tx = isRecord(record.tx) ? record.tx : record;
  const payload = isRecord(tx.payload) ? tx.payload : {};
  const status = typeof tx.status === "string" ? tx.status : undefined;
  const updateId =
    typeof payload.updateId === "string"
      ? payload.updateId
      : typeof tx.updateId === "string"
        ? tx.updateId
        : undefined;
  const commandId = typeof tx.commandId === "string" ? tx.commandId : undefined;
  const completionOffset =
    typeof payload.completionOffset === "number" ? payload.completionOffset : undefined;
  return { status, commandId, updateId, completionOffset };
}

function formatLedgerResult(result: unknown): LedgerApiResult {
  if (typeof result === "string") return { response: result };
  if (isRecord(result) && typeof result.response === "string") {
    return { response: result.response };
  }
  return { response: JSON.stringify(result ?? null) };
}

/**
 * Console Wallet adapter speaking Console's native extension protocol
 * (`consoleWalletPixelplex`, matching `@console-wallet/dapp-sdk@3.0.0`) with a
 * CIP-0103 announce fallback. Registered under `walletId: "console"` so
 * PartyLayer's generic native owner cannot replace it or drop accepted sessions.
 */
export class ConsoleCip103Adapter implements WalletAdapter {
  readonly walletId = toWalletId("console");
  readonly name = "Console Wallet";

  private provider: ConsoleProvider | null = null;
  private transportMode: "native" | "cip103" | null = null;
  private publicKey = "";
  private accessToken = "";
  private refreshToken = "";
  /** Console answers one page request at a time. Overlapping ledger reads time out. */
  private requestTail: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly locate: () => ConsoleProvider | null = injectedConsoleProvider,
    private readonly locateAnnounced: () => Promise<ConsoleProvider | null> = announcedConsoleProvider,
    private readonly send: ConsoleTransport = consoleWindowRequest,
  ) {}

  getCapabilities(): CapabilityKey[] {
    return [...CONSOLE_CAPABILITIES];
  }

  async detectInstalled(): Promise<AdapterDetectResult> {
    if (this.locate()) {
      return {
        installed: true,
        availability: { kind: "installed" },
        reason: "Console Wallet extension is installed",
      };
    }
    try {
      const status = await this.send("GET_STATUS", {}, PROBE_TIMEOUT_MS);
      if (isRecord(status)) {
        return {
          installed: true,
          availability: { kind: "installed" },
          reason: "Console Wallet extension is installed",
        };
      }
    } catch {
      // Extension did not answer the native status probe.
    }
    return {
      installed: false,
      availability: {
        kind: "unknown",
        reason: "Console Wallet extension was not found",
      },
      reason: "Install Console Wallet and refresh this page",
    };
  }

  async connect(ctx: AdapterContext): Promise<AdapterConnectResult> {
    try {
      // 1. Prefer Console's native extension protocol (`consoleWalletPixelplex`).
      const nativeProbe = await this.probeNativeStatus();
      if (nativeProbe.available) {
        const existing = await this.readNativeSession(ctx, nativeProbe.status);
        if (existing) {
          this.transportMode = "native";
          return existing;
        }
        const connectPromise = this.send(
          "CONNECT",
          {
            name: ctx.appName,
            ...(ctx.origin ? { icon: `${ctx.origin}/favicon.ico` } : {}),
          },
          APPROVAL_TIMEOUT_MS,
        );
        const connected = await this.watchNativeApproval(ctx, connectPromise);
        this.transportMode = "native";
        return connected;
      }

      // 2. Fallback to injected or announced CIP-0103 provider.
      const provider = await this.findProvider();
      if (!provider) {
        const error = new Error(
          "Console Wallet did not answer. Open the extension and try again.",
        );
        reportWalletFailure("console", "connection", error);
        throw error;
      }
      this.provider = provider;
      const existing = await this.readSession(ctx, provider);
      if (existing) {
        this.transportMode = "cip103";
        return existing;
      }
      const connectPromise = provider.request({ method: "connect" });
      const connected = await this.watchApproval(ctx, provider, connectPromise);
      this.transportMode = "cip103";
      return connected;
    } catch (error) {
      if (this.transportMode === "native") {
        const recovered = await this.readNativeSession(ctx).catch(() => null);
        if (recovered) return recovered;
      } else if (this.provider) {
        const recovered = await this.readSession(ctx, this.provider).catch(() => null);
        if (recovered) return recovered;
      }
      reportWalletFailure("console", "connection", error);
      throw wrapProviderFailure("console", "connection", error);
    }
  }

  async disconnect(): Promise<void> {
    const provider = this.provider ?? this.locate();
    const wasNative = this.transportMode === "native";
    this.provider = null;
    this.transportMode = null;
    this.publicKey = "";
    this.accessToken = "";
    this.refreshToken = "";
    // Drop the queue. A hung ledgerApi must not block leaving this wallet.
    this.requestTail = Promise.resolve();

    const tasks: Promise<unknown>[] = [];
    if (wasNative || !provider) {
      tasks.push(this.send("DISCONNECT", {}, DISCONNECT_TIMEOUT_MS).catch(() => undefined));
    }
    if (provider) {
      tasks.push(provider.request({ method: "disconnect" }).catch(() => undefined));
    }
    if (tasks.length === 0) return;
    await Promise.race([
      Promise.allSettled(tasks),
      new Promise<void>((resolve) => {
        setTimeout(resolve, DISCONNECT_TIMEOUT_MS);
      }),
    ]);
  }

  async restore(
    ctx: AdapterContext,
    persisted: PersistedSession,
  ): Promise<Session | null> {
    if (persisted.expiresAt && Date.now() >= persisted.expiresAt) return null;
    try {
      const native = await this.readNativeSession(ctx);
      if (native && native.partyId === persisted.partyId) {
        this.transportMode = "native";
        return {
          ...persisted,
          walletId: this.walletId,
          partyId: native.partyId,
          network: native.session.network ?? persisted.network,
          capabilitiesSnapshot: this.getCapabilities(),
        };
      }
    } catch {
      // Fall through to CIP-0103 provider restore.
    }

    const provider = await this.findProvider();
    if (!provider) return null;
    try {
      const restored = await this.readSession(ctx, provider);
      if (!restored || restored.partyId !== persisted.partyId) return null;
      this.provider = provider;
      this.transportMode = "cip103";
      return {
        ...persisted,
        walletId: this.walletId,
        partyId: restored.partyId,
        network: restored.session.network ?? persisted.network,
        capabilitiesSnapshot: this.getCapabilities(),
      };
    } catch {
      return null;
    }
  }

  async submitTransaction(
    _ctx: AdapterContext,
    _session: Session,
    params: SubmitTransactionParams,
  ): Promise<TxReceipt> {
    if (!isPrepareExecuteRequest(params.signedTx)) {
      throw new Error("Console Wallet requires a CIP-0103 prepare-execute request.");
    }
    const executeFields = consoleExecuteFields(params.signedTx);
    const commandId =
      typeof executeFields.commandId === "string" ? executeFields.commandId : undefined;
    const provider = this.provider ?? this.locate();
    const useCip103 = this.transportMode === "cip103" && provider !== null;

    const onTxChanged = (event: unknown) => {
      reportWalletSignatureApproval(event);
    };
    provider?.on?.("txChanged", onTxChanged);

    let stopTrigger: (() => void) | undefined;
    try {
      let result: unknown;
      if (useCip103 && provider) {
        result = await this.request(provider, {
          method: "prepareExecuteAndWait",
          params: executeFields,
        });
      } else {
        const triggerRace = this.watchNativeTxTrigger(commandId);
        stopTrigger = triggerRace.stop;
        const rpcPromise = this.enqueue(() =>
          this.send("EXECUTE_AND_WAIT", executeFields, EXECUTE_TIMEOUT_MS),
        );
        result = triggerRace.promise
          ? await Promise.race([rpcPromise, triggerRace.promise])
          : await rpcPromise;
      }

      const executed = executedUpdate(result);
      if (executed.status === "failed") {
        throw new Error("Console Wallet reported that the transaction failed.");
      }
      if (!executed.updateId) {
        throw new Error("Console Wallet did not return an executed ledger update.");
      }
      return {
        commandId: executed.commandId ?? commandId,
        ...(executed.completionOffset === undefined
          ? {}
          : { completionOffset: executed.completionOffset }),
        submittedAt: Date.now(),
        updateId: executed.updateId,
      };
    } catch (error) {
      reportWalletFailure("console", "transaction preparation", error);
      throw wrapProviderFailure("console", "transaction preparation", error);
    } finally {
      stopTrigger?.();
      provider?.removeListener?.("txChanged", onTxChanged);
    }
  }

  async ledgerApi(
    ctx: AdapterContext,
    session: Session,
    params: LedgerApiParams,
  ): Promise<LedgerApiResult> {
    const network = session.network ?? ctx.network;
    const resource = params.resource.split("?")[0] ?? params.resource;
    const method = params.requestMethod.toUpperCase();

    // Console's `/api/v1/ledger-api` proxy returns 403 without a signed LEDGER_AUTH
    // JWT, whereas `GET_ACTIVE_CONTRACTS` hits `/api/v1/token-standard/active-contracts/get`
    // without prompting for auth and returns full `JsActiveContract` rows + offset.
    if (method === "GET" && resource === "/v2/state/ledger-end") {
      try {
        const raw = await this.enqueue(() =>
          this.send(
            "GET_ACTIVE_CONTRACTS",
            {
              parties: [session.partyId],
              templateIds: [CONSOLE_AMULET_TEMPLATE_ID],
              network: consoleNetworkVariant(network),
            },
            LEDGER_TIMEOUT_MS,
          ),
        );
        const normalized = normalizeConsoleActiveContracts(raw);
        if (normalized) {
          return { response: JSON.stringify({ offset: normalized.maxOffset }) };
        }
        return formatLedgerResult(raw);
      } catch {
        // Fall through to authenticated LEDGER_API if GET_ACTIVE_CONTRACTS fails.
      }
    }

    if (method === "POST" && resource === "/v2/state/active-contracts") {
      try {
        const fields = consoleActiveContractsFields(params.body, session.partyId, network);
        const raw = await this.enqueue(() =>
          this.send("GET_ACTIVE_CONTRACTS", fields, LEDGER_TIMEOUT_MS),
        );
        const normalized = normalizeConsoleActiveContracts(raw);
        if (normalized) {
          return {
            response: JSON.stringify({ activeContracts: normalized.activeContracts }),
          };
        }
        return formatLedgerResult(raw);
      } catch {
        // Fall through to authenticated LEDGER_API if GET_ACTIVE_CONTRACTS fails.
      }
    }

    return await this.callLedgerApiWithAuth(session, network, params);
  }

  private async callLedgerApiWithAuth(
    session: Session,
    network: string,
    params: LedgerApiParams,
  ): Promise<LedgerApiResult> {
    const hadCachedToken = this.accessToken.length > 0;
    const accessToken = await this.ledgerAccessToken(session, network);
    try {
      const result = await this.enqueue(() =>
        this.send(
          "LEDGER_API",
          consoleLedgerFields(params, network, accessToken),
          LEDGER_TIMEOUT_MS,
        ),
      );
      return formatLedgerResult(result);
    } catch (error) {
      if (!isAuthError(error)) throw error;
      this.accessToken = "";
      const refreshed = await this.refreshOrReauthLedgerToken(
        session,
        network,
        hadCachedToken,
      );
      if (!refreshed) throw error;
      const retried = await this.enqueue(() =>
        this.send(
          "LEDGER_API",
          consoleLedgerFields(params, network, refreshed),
          LEDGER_TIMEOUT_MS,
        ),
      );
      return formatLedgerResult(retried);
    }
  }

  private async resolvePublicKey(): Promise<string> {
    if (this.publicKey) return this.publicKey;
    try {
      const nativeAccount = await this.enqueue(() =>
        this.send("GET_ACTIVE_ACCOUNT", {}, PROBE_TIMEOUT_MS),
      );
      if (isRecord(nativeAccount) && typeof nativeAccount.publicKey === "string") {
        this.publicKey = nativeAccount.publicKey;
        return this.publicKey;
      }
    } catch {
      // Try CIP-0103 provider below.
    }
    const provider = this.provider ?? this.locate();
    if (provider) {
      try {
        const account = await this.request(provider, { method: "getPrimaryAccount" });
        if (isRecord(account) && typeof account.publicKey === "string") {
          this.publicKey = account.publicKey;
          return this.publicKey;
        }
      } catch {
        // Public key unavailable.
      }
    }
    return "";
  }

  private async ledgerAccessToken(session: Session, network: string): Promise<string> {
    if (this.accessToken) return this.accessToken;
    const publicKey = await this.resolvePublicKey();
    if (!publicKey) return "";
    const auth = await this.enqueue(() =>
      this.send(
        "LEDGER_AUTH",
        {
          publicKey,
          partyId: session.partyId,
          network: consoleNetworkVariant(network),
        },
        APPROVAL_TIMEOUT_MS,
      ),
    );
    if (isRecord(auth)) {
      if (typeof auth.accessToken === "string") this.accessToken = auth.accessToken;
      if (typeof auth.refreshToken === "string") this.refreshToken = auth.refreshToken;
    }
    return this.accessToken;
  }

  private async refreshOrReauthLedgerToken(
    session: Session,
    network: string,
    allowFullReauth: boolean,
  ): Promise<string> {
    const publicKey = await this.resolvePublicKey();
    if (!publicKey) return "";
    if (this.refreshToken) {
      try {
        const refreshed = await this.enqueue(() =>
          this.send(
            "LEDGER_REFRESH",
            {
              refreshToken: this.refreshToken,
              publicKey,
              network: consoleNetworkVariant(network),
            },
            LEDGER_TIMEOUT_MS,
          ),
        );
        if (isRecord(refreshed) && typeof refreshed.accessToken === "string") {
          this.accessToken = refreshed.accessToken;
          if (typeof refreshed.refreshToken === "string") {
            this.refreshToken = refreshed.refreshToken;
          }
          return this.accessToken;
        }
      } catch {
        this.refreshToken = "";
      }
    }
    if (!allowFullReauth) return "";
    return await this.ledgerAccessToken(session, network);
  }

  private watchNativeTxTrigger(commandId: string | undefined): {
    promise: Promise<unknown> | null;
    stop: () => void;
  } {
    if (typeof window === "undefined") {
      return { promise: null, stop: () => {} };
    }
    let settled = false;
    let onMessage: ((event: MessageEvent) => void) | null = null;
    const stop = () => {
      if (onMessage) {
        window.removeEventListener("message", onMessage);
        onMessage = null;
      }
    };
    const promise = new Promise<unknown>((resolve, reject) => {
      onMessage = (event: MessageEvent) => {
        if (event.source !== window) return;
        const data = event.data as {
          target?: unknown;
          type?: unknown;
          data?: unknown;
        };
        if (
          data?.target !== CONSOLE_MESSAGE_TARGET ||
          data.type !== "GET_TRANSFER_DETAILS_TRIGGER" ||
          !isRecord(data.data)
        ) {
          return;
        }
        const txEvent = data.data;
        reportWalletSignatureApproval(txEvent);
        if (settled || !commandId || txEvent.commandId !== commandId) return;
        if (txEvent.status === "executed") {
          settled = true;
          stop();
          resolve({ tx: txEvent });
        } else if (txEvent.status === "failed") {
          settled = true;
          stop();
          reject(new Error("Console Wallet reported that the transaction failed."));
        }
      };
      window.addEventListener("message", onMessage);
    });
    return { promise, stop };
  }

  private request(provider: ConsoleProvider, args: ConsoleRequest): Promise<unknown> {
    return this.enqueue(() => provider.request(args));
  }

  private enqueue<T>(run: () => Promise<T>): Promise<T> {
    const result = this.requestTail.then(run);
    this.requestTail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  private async findProvider(): Promise<ConsoleProvider | null> {
    return this.locate() ?? (await this.locateAnnounced());
  }

  private async probeNativeStatus(): Promise<{
    available: boolean;
    status: ConsoleStatus | null;
  }> {
    try {
      const reported = await this.send("GET_STATUS", {}, PROBE_TIMEOUT_MS);
      if (isRecord(reported) && ("connection" in reported || "provider" in reported || "isConnected" in reported)) {
        return { available: true, status: reported as ConsoleStatus };
      }
      return { available: false, status: null };
    } catch {
      return { available: false, status: null };
    }
  }

  private async readNativeSession(
    ctx: AdapterContext,
    knownStatus?: ConsoleStatus | null,
  ): Promise<AdapterConnectResult | null> {
    let status: ConsoleStatus | null = knownStatus ?? null;
    if (!status) {
      try {
        const reported = await this.send("GET_STATUS", {}, PROBE_TIMEOUT_MS);
        status = isRecord(reported) ? (reported as ConsoleStatus) : null;
      } catch {
        status = null;
      }
    }

    let account: ConsoleAccount | null = null;
    try {
      const reported = await this.send("GET_ACTIVE_ACCOUNT", {}, PROBE_TIMEOUT_MS);
      account = isRecord(reported) ? (reported as ConsoleAccount) : null;
    } catch {
      return null;
    }
    if (typeof account?.partyId !== "string" || account.partyId.trim().length === 0) {
      return null;
    }
    if (typeof account.publicKey === "string" && account.publicKey.length > 0) {
      this.publicKey = account.publicKey;
    }

    let activeNetwork: ConsoleNetworkInfo | null = null;
    try {
      const reported = await this.send("GET_ACTIVE_NETWORK", {}, PROBE_TIMEOUT_MS);
      activeNetwork = isRecord(reported) ? (reported as ConsoleNetworkInfo) : null;
    } catch {
      activeNetwork = null;
    }

    const reportedNetwork =
      typeof activeNetwork?.networkId === "string"
        ? activeNetwork.networkId
        : typeof activeNetwork?.id === "string"
          ? activeNetwork.id
          : typeof status?.network?.networkId === "string"
            ? status.network.networkId
            : typeof status?.network?.id === "string"
              ? status.network.id
              : typeof account.networkId === "string"
                ? account.networkId
                : undefined;

    return this.buildConnectResult(ctx, account.partyId, reportedNetwork);
  }

  private watchNativeApproval(
    ctx: AdapterContext,
    connectPromise: Promise<unknown>,
  ): Promise<AdapterConnectResult> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const timers: {
        interval?: ReturnType<typeof setInterval>;
        timeout?: ReturnType<typeof setTimeout>;
      } = {};
      let onMessage: ((event: MessageEvent) => void) | null = null;

      const stop = () => {
        if (timers.interval) clearInterval(timers.interval);
        if (timers.timeout) clearTimeout(timers.timeout);
        if (onMessage && typeof window !== "undefined") {
          window.removeEventListener("message", onMessage);
          onMessage = null;
        }
      };
      const succeed = (session: AdapterConnectResult) => {
        if (settled) return;
        settled = true;
        stop();
        this.requestTail = Promise.resolve();
        resolve(session);
      };
      const fail = (error: unknown) => {
        if (settled) return;
        settled = true;
        stop();
        this.requestTail = Promise.resolve();
        reject(error);
      };
      let looking = false;
      const look = () => {
        if (looking || settled) return;
        looking = true;
        void this.readNativeSession(ctx)
          .then((session) => {
            if (session) succeed(session);
          })
          .catch((error: unknown) => {
            if (error instanceof Error && /requires/.test(error.message)) fail(error);
          })
          .finally(() => {
            looking = false;
          });
      };

      if (typeof window !== "undefined") {
        onMessage = (event: MessageEvent) => {
          if (event.source !== window) return;
          const data = event.data as { target?: unknown; type?: unknown };
          if (
            data?.target === CONSOLE_MESSAGE_TARGET &&
            (data.type === "GET_IS_CONNECTED_TRIGGER" ||
              data.type === "GET_ACTIVE_ACCOUNT_TRIGGER")
          ) {
            look();
          }
        };
        window.addEventListener("message", onMessage);
      }

      timers.interval = setInterval(look, 500);
      timers.timeout = setTimeout(() => {
        fail(new Error("Console Wallet did not confirm the connection."));
      }, APPROVAL_TIMEOUT_MS);

      void connectPromise.then(
        (accepted) => {
          if (isRecord(accepted) && accepted.isConnected === false) {
            void this.readNativeSession(ctx).then((session) => {
              if (session) succeed(session);
              else {
                fail(
                  new Error(
                    typeof accepted.reason === "string" && accepted.reason.length > 0
                      ? accepted.reason
                      : "Console Wallet did not connect.",
                  ),
                );
              }
            });
            return;
          }
          look();
        },
        (error: unknown) => {
          void this.readNativeSession(ctx).then((session) => {
            if (session) succeed(session);
            else fail(error);
          });
        },
      );
    });
  }

  private watchApproval(
    ctx: AdapterContext,
    provider: ConsoleProvider,
    connectPromise: Promise<unknown>,
  ): Promise<AdapterConnectResult> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const unlisten: Array<() => void> = [];
      const timers: {
        interval?: ReturnType<typeof setInterval>;
        timeout?: ReturnType<typeof setTimeout>;
      } = {};
      const stop = () => {
        if (timers.interval) clearInterval(timers.interval);
        if (timers.timeout) clearTimeout(timers.timeout);
        for (const undo of unlisten) undo();
      };
      const succeed = (session: AdapterConnectResult) => {
        if (settled) return;
        settled = true;
        stop();
        this.requestTail = Promise.resolve();
        resolve(session);
      };
      const fail = (error: unknown) => {
        if (settled) return;
        settled = true;
        stop();
        this.requestTail = Promise.resolve();
        reject(error);
      };
      let looking = false;
      const look = () => {
        if (looking || settled) return;
        looking = true;
        void this.readSession(ctx, provider, false)
          .then((session) => {
            if (session) succeed(session);
          })
          .catch((error: unknown) => {
            if (error instanceof Error && /requires/.test(error.message)) fail(error);
          })
          .finally(() => {
            looking = false;
          });
      };
      const onWalletEvent = () => look();
      for (const event of ["connected", "statusChanged", "accountsChanged"]) {
        provider.on?.(event, onWalletEvent);
        unlisten.push(() => provider.removeListener?.(event, onWalletEvent));
      }
      timers.interval = setInterval(look, 500);
      timers.timeout = setTimeout(() => {
        fail(new Error("Console Wallet did not confirm the connection."));
      }, APPROVAL_TIMEOUT_MS);
      void connectPromise.then(
        (accepted) => {
          if (isRecord(accepted) && accepted.isConnected === false) {
            void this.readSession(ctx, provider, false).then((session) => {
              if (session) succeed(session);
              else {
                fail(
                  new Error(
                    typeof accepted.reason === "string" && accepted.reason.length > 0
                      ? accepted.reason
                      : "Console Wallet did not connect.",
                  ),
                );
              }
            });
            return;
          }
          look();
        },
        (error: unknown) => {
          void this.readSession(ctx, provider, false).then((session) => {
            if (session) succeed(session);
            else fail(error);
          });
        },
      );
    });
  }

  private async readSession(
    ctx: AdapterContext,
    provider: ConsoleProvider,
    queued = true,
  ): Promise<AdapterConnectResult | null> {
    const call = (args: ConsoleRequest) =>
      queued ? this.request(provider, args) : provider.request(args);
    let status: ConsoleStatus | null = null;
    try {
      const reported = await call({ method: "status" });
      status = isRecord(reported) ? (reported as ConsoleStatus) : null;
    } catch {
      status = null;
    }
    let account: ConsoleAccount | null = null;
    try {
      const reported = await call({ method: "getPrimaryAccount" });
      account = isRecord(reported) ? (reported as ConsoleAccount) : null;
    } catch {
      return null;
    }
    if (typeof account?.partyId !== "string" || account.partyId.trim().length === 0) {
      return null;
    }
    if (typeof account.publicKey === "string" && account.publicKey.length > 0) {
      this.publicKey = account.publicKey;
    }

    const reportedNetwork =
      typeof status?.network?.networkId === "string"
        ? status.network.networkId
        : typeof account.networkId === "string"
          ? account.networkId
          : undefined;

    return this.buildConnectResult(ctx, account.partyId, reportedNetwork);
  }

  private buildConnectResult(
    ctx: AdapterContext,
    rawPartyId: string,
    reportedNetwork: string | undefined,
  ): AdapterConnectResult {
    const network = consoleNetwork(reportedNetwork, ctx.network);
    const mismatch = detectNetworkMismatch(ctx.network, network);
    if (mismatch) {
      throw new Error(
        `Console Wallet is on ${mismatch.actual}, but this app requires ${mismatch.expected}.`,
      );
    }

    const partyId = toPartyId(rawPartyId);
    return {
      partyId,
      session: {
        walletId: this.walletId,
        partyId,
        network,
      },
      capabilities: this.getCapabilities(),
    };
  }
}
