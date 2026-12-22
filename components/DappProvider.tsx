"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  useAccount,
  useDisconnect,
  usePartyLayer,
  usePartyLayerContext,
} from "@partylayer/react";
import {
  toWalletId,
  type LedgerApiParams,
  type LedgerApiResult,
  type Session,
} from "@partylayer/core";
import { useAppNetwork } from "@/components/AppNetworkProvider";
import {
  COOKIE_CONSENT_EVENT,
  hasPreferencesConsent,
} from "@/lib/cookie-consent";
import { dappLog, dappWarn } from "@/lib/dapp/client-log";
import {
  createSavedRemoteWalletAdapter,
  defaultRemoteWallets,
  remoteWalletAdapterId,
} from "@/lib/dapp/config";
import {
  isRecoverableLedgerApiError,
  messageForProviderError,
  phaseFromProviderError,
  providerFailureDiagnostic,
} from "@/lib/dapp/errors";
import {
  forgetSavedWallet,
  readSavedWallets,
  rememberSavedWallet,
  walletUrlKey,
  type SavedWallet,
} from "@/lib/dapp/saved-wallets";
import { isRecord } from "@/lib/json-guards";
import {
  LOCAL_PREVIEW_CC,
  LOCAL_PREVIEW_PARTY_ID,
  LOCAL_PREVIEW_WALLET_ID,
  isWalletUrl,
  localPreviewWalletEnabled,
} from "@/lib/local-preview";

export type WalletChoice = {
  id: string;
  label: string;
  detail?: string;
  removable: boolean;
};

export type WalletAccount = {
  primary?: boolean;
  partyId: string;
  status?: string;
  disabled?: boolean;
  networkId?: string;
};

export type WalletConnection = {
  isConnected: boolean;
  isNetworkConnected?: boolean;
  networkReason?: string;
};

export type WalletStatus = {
  provider?: { id: string };
  connection: WalletConnection;
  network?: { networkId: string };
  session?: { userId?: string };
};

export type ConnectWalletResult = {
  connected: boolean;
};

type DappContextValue = {
  ready: boolean;
  session: Session | null;
  status: WalletStatus | null;
  connection: WalletConnection | null;
  accounts: WalletAccount[];
  primaryAccount: WalletAccount | null;
  wallets: WalletChoice[];
  error: string | null;
  busy: boolean;
  previewCc: number | null;
  connectWallet: (walletId: string) => Promise<ConnectWalletResult>;
  disconnectWallet: () => Promise<void>;
  registerRemoteWallet: (label: string, dappApiUrl: string) => void;
  removeSavedWallet: (walletId: string) => Promise<void>;
  ledgerApi: (params: LedgerApiParams) => Promise<LedgerApiResult>;
};

const DappContext = createContext<DappContextValue | null>(null);

function readPersistedCustomWallets(): SavedWallet[] {
  if (typeof window === "undefined" || !hasPreferencesConsent()) return [];
  return readSavedWallets();
}

function toWalletChoice(wallet: SavedWallet, removable: boolean): WalletChoice {
  return {
    id: remoteWalletAdapterId(wallet.dappApiUrl),
    label: wallet.label,
    detail: wallet.dappApiUrl,
    removable,
  };
}

type ProviderStatusInfo = {
  isNetworkConnected: boolean;
  networkReason?: string;
  userId?: string;
  accountStatus?: string;
  disabled?: boolean;
};

function parseProviderStatus(raw: unknown): ProviderStatusInfo | null {
  if (!isRecord(raw)) return null;
  const conn = isRecord(raw.connection) ? raw.connection : raw;
  const isNetworkConnected = conn.isNetworkConnected !== false;
  const networkReason =
    typeof conn.networkReason === "string" && conn.networkReason.length > 0
      ? conn.networkReason
      : undefined;
  const sessionRecord = isRecord(raw.session) ? raw.session : null;
  const userId =
    sessionRecord && typeof sessionRecord.userId === "string" && sessionRecord.userId.length > 0
      ? sessionRecord.userId
      : undefined;
  return { isNetworkConnected, networkReason, userId };
}

export function DappProvider({ children }: { children: ReactNode }) {
  const client = usePartyLayer();
  const appNetwork = useAppNetwork();
  const { session: rawSession, isRestoring } = usePartyLayerContext();
  const account = useAccount();
  const { disconnect: partyLayerDisconnect, isDisconnecting } = useDisconnect();

  const [previewCc, setPreviewCc] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [providerStatus, setProviderStatus] = useState<ProviderStatusInfo | null>(null);
  const [savedWallets, setSavedWallets] = useState<SavedWallet[]>(() =>
    readPersistedCustomWallets(),
  );
  const [ephemeralWallets, setEphemeralWallets] = useState<SavedWallet[]>([]);

  const recognizedSession =
    previewCc === null && rawSession && !rawSession.networkMismatch ? rawSession : null;

  // Listen for PartyLayer client errors. Ledger API read failures are handled
  // directly by their callers (balance card / purchase panel / confirmation
  // fallbacks), so only session-fatal or non-ledgerApi errors belong on the
  // top-level wallet banner.
  useEffect(() => {
    return client.on("error", (event) => {
      if (event.type !== "error") return;
      const err = event.error as Error & { details?: Record<string, unknown> };
      const details =
        typeof err.details === "object" && err.details !== null ? err.details : null;
      const walletId =
        details && typeof details.walletId === "string" ? details.walletId : "wallet";
      const diagnostic = providerFailureDiagnostic(
        walletId,
        phaseFromProviderError(
          event.error,
          recognizedSession ? "submission" : "connection",
        ),
        event.error,
      );
      dappWarn("wallet", "PartyLayer error", { walletId, message: diagnostic.summary });
      if (isRecoverableLedgerApiError(event.error)) return;
      setError(diagnostic.summary);
    });
  }, [client, recognizedSession]);

  // Clear stale error when a valid session connects.
  useEffect(() => {
    if (recognizedSession) {
      setError(null);
      setPreviewCc(null);
    }
  }, [recognizedSession]);

  // Sync optional Preferences cookie consent with saved custom remote wallets.
  useEffect(() => {
    const onConsentChange = () => {
      if (!hasPreferencesConsent()) {
        setSavedWallets([]);
        return;
      }
      setError((current) =>
        current?.startsWith("Preferences storage is off.") ? null : current,
      );
      setSavedWallets(readSavedWallets());
    };
    window.addEventListener(COOKIE_CONSENT_EVENT, onConsentChange);
    return () => window.removeEventListener(COOKIE_CONSENT_EVENT, onConsentChange);
  }, []);

  // Probe the active wallet's live CIP-0103 status for network reachability (isNetworkConnected)
  // and session userId. Re-runs on session change so a wallet switch drops stale status.
  useEffect(() => {
    if (!recognizedSession) {
      setProviderStatus(null);
      return;
    }
    let cancelled = false;
    const provider = client.asProvider();
    const applyStatus = (raw: unknown) => {
      if (cancelled) return;
      const parsed = parseProviderStatus(raw);
      if (parsed) setProviderStatus(parsed);
    };

    void Promise.resolve(provider.request({ method: "status" }))
      .then(applyStatus)
      .catch(() => {
        if (!cancelled) setProviderStatus({ isNetworkConnected: true });
      });

    const onStatusChanged = (raw: unknown) => applyStatus(raw);
    provider.on("statusChanged", onStatusChanged);
    return () => {
      cancelled = true;
      provider.removeListener("statusChanged", onStatusChanged);
    };
  }, [client, recognizedSession]);

  const wallets = useMemo<WalletChoice[]>(() => {
    const seen = new Set<string>();
    const list: WalletChoice[] = [];
    for (const wallet of defaultRemoteWallets(appNetwork)) {
      const key = walletUrlKey(wallet.dappApiUrl);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      list.push(toWalletChoice(wallet, false));
    }
    for (const wallet of savedWallets) {
      const key = walletUrlKey(wallet.dappApiUrl);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      list.push(toWalletChoice(wallet, true));
    }
    for (const wallet of ephemeralWallets) {
      const key = walletUrlKey(wallet.dappApiUrl);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      list.push(toWalletChoice(wallet, false));
    }
    return list;
  }, [appNetwork, ephemeralWallets, savedWallets]);

  const connectWallet = useCallback(
    async (walletId: string): Promise<ConnectWalletResult> => {
      if (walletId === LOCAL_PREVIEW_WALLET_ID) {
        if (!localPreviewWalletEnabled()) {
          setError("Local wallet is only available in the local preview.");
          return { connected: false };
        }
        if (recognizedSession) {
          try {
            await partyLayerDisconnect();
          } catch {
            // Proceed into preview mode even if remote disconnect rejects.
          }
        }
        setError(null);
        setPreviewCc(LOCAL_PREVIEW_CC);
        return { connected: true };
      }

      setConnecting(true);
      setError(null);
      try {
        dappLog("wallet", "Connect started", { walletId });
        const next = await client.connect({ walletId: toWalletId(walletId) });
        const connected = Boolean(next && !next.networkMismatch);
        dappLog("wallet", "Connect finished", {
          isConnected: connected,
          walletId: String(next.walletId),
          networkId: next.network,
        });
        return { connected };
      } catch (err) {
        const message = messageForProviderError(err);
        dappWarn("wallet", "Connect failed", { walletId, message });
        setError(message);
        return { connected: false };
      } finally {
        setConnecting(false);
      }
    },
    [client, partyLayerDisconnect, recognizedSession],
  );

  const disconnectWallet = useCallback(async () => {
    setError(null);
    if (previewCc !== null) {
      setPreviewCc(null);
      return;
    }
    try {
      await partyLayerDisconnect();
    } catch (err) {
      setError(messageForProviderError(err));
    }
  }, [partyLayerDisconnect, previewCc]);

  const registerRemoteWallet = useCallback(
    (label: string, dappApiUrl: string) => {
      const url = dappApiUrl.trim();
      if (!url) return;
      if (!isWalletUrl(url)) {
        setError("Enter a full wallet URL, starting with https://.");
        return;
      }
      const name = label.trim() || "Remote wallet";
      let adapter;
      try {
        adapter = createSavedRemoteWalletAdapter(name, url, undefined, appNetwork);
      } catch (err) {
        setError(messageForProviderError(err));
        return;
      }

      client.registerAdapter(adapter);
      dappLog("wallet", "Registered remote adapter", {
        label: name,
        walletId: String(adapter.walletId),
      });

      if (hasPreferencesConsent()) {
        if (!rememberSavedWallet(name, url)) {
          setError(
            "This browser blocked saving the wallet. It will disappear after a refresh.",
          );
          setEphemeralWallets((prev) => [
            ...prev.filter((w) => walletUrlKey(w.dappApiUrl) !== walletUrlKey(url)),
            { label: name, dappApiUrl: url },
          ]);
        } else {
          setError(null);
          setSavedWallets(readSavedWallets());
        }
      } else {
        setError(
          "Preferences storage is off. Enable it in Cookie settings to keep custom wallets after reload.",
        );
        setEphemeralWallets((prev) => [
          ...prev.filter((w) => walletUrlKey(w.dappApiUrl) !== walletUrlKey(url)),
          { label: name, dappApiUrl: url },
        ]);
      }
    },
    [appNetwork, client],
  );

  const removeSavedWallet = useCallback(
    async (walletId: string) => {
      const target = savedWallets.find(
        (wallet) => remoteWalletAdapterId(wallet.dappApiUrl) === walletId,
      );
      if (!target) return;
      if (!forgetSavedWallet(target.dappApiUrl)) {
        setError("This browser blocked removing the wallet.");
        return;
      }
      setSavedWallets(readSavedWallets());
      if (recognizedSession && String(recognizedSession.walletId) === walletId) {
        await disconnectWallet();
      }
    },
    [disconnectWallet, recognizedSession, savedWallets],
  );

  const ledgerApi = useCallback(
    async (params: LedgerApiParams): Promise<LedgerApiResult> => {
      if (!recognizedSession) {
        throw new Error("Connect a wallet before reading the ledger.");
      }
      return client.ledgerApi(params, {
        expectedSessionId: recognizedSession.sessionId,
      });
    },
    [client, recognizedSession],
  );

  const { accounts, primaryAccount, connection, status } = useMemo(() => {
    if (previewCc !== null) {
      const previewAccount: WalletAccount = {
        primary: true,
        partyId: LOCAL_PREVIEW_PARTY_ID,
        status: "allocated",
        networkId: "global-domain::local-ui",
      };
      const previewConnection: WalletConnection = {
        isConnected: true,
        isNetworkConnected: true,
      };
      return {
        accounts: [previewAccount],
        primaryAccount: previewAccount,
        connection: previewConnection,
        status: {
          provider: { id: LOCAL_PREVIEW_WALLET_ID },
          connection: previewConnection,
          network: { networkId: "global-domain::local-ui" },
          session: { userId: LOCAL_PREVIEW_PARTY_ID },
        } satisfies WalletStatus,
      };
    }

    if (!recognizedSession) {
      return {
        accounts: [] as WalletAccount[],
        primaryAccount: null as WalletAccount | null,
        connection: null as WalletConnection | null,
        status: null as WalletStatus | null,
      };
    }

    const partyId = account.party ?? String(recognizedSession.partyId);
    const networkId = account.networkId ?? String(recognizedSession.network);
    const activeAccount: WalletAccount = {
      primary: true,
      partyId,
      status: account.account?.status ?? "allocated",
      networkId,
    };
    const isNetworkConnected = providerStatus?.isNetworkConnected ?? true;
    const activeConnection: WalletConnection = {
      isConnected: true,
      isNetworkConnected,
      ...(providerStatus?.networkReason
        ? { networkReason: providerStatus.networkReason }
        : {}),
    };
    return {
      accounts: [activeAccount],
      primaryAccount: activeAccount,
      connection: activeConnection,
      status: {
        provider: { id: String(recognizedSession.walletId) },
        connection: activeConnection,
        network: { networkId },
        ...(providerStatus?.userId ? { session: { userId: providerStatus.userId } } : {}),
      } satisfies WalletStatus,
    };
  }, [account.account?.status, account.networkId, account.party, previewCc, providerStatus, recognizedSession]);

  const busy = connecting || isDisconnecting;
  const ready = !isRestoring;

  const value = useMemo<DappContextValue>(
    () => ({
      ready,
      session: recognizedSession,
      status,
      connection,
      accounts,
      primaryAccount,
      wallets,
      error,
      busy,
      previewCc,
      connectWallet,
      disconnectWallet,
      registerRemoteWallet,
      removeSavedWallet,
      ledgerApi,
    }),
    [
      ready,
      recognizedSession,
      status,
      connection,
      accounts,
      primaryAccount,
      wallets,
      error,
      busy,
      previewCc,
      connectWallet,
      disconnectWallet,
      registerRemoteWallet,
      removeSavedWallet,
      ledgerApi,
    ],
  );

  return <DappContext.Provider value={value}>{children}</DappContext.Provider>;
}

export function useDappContext(): DappContextValue {
  const ctx = useContext(DappContext);
  if (!ctx) {
    throw new Error("useDappContext must be used within DappProvider");
  }
  return ctx;
}
