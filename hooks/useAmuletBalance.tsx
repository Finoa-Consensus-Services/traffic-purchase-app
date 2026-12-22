"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  canReadLedgerAccount,
  ledgerAccountBlockReason,
} from "@/lib/dapp/account-readiness";
import { dappLog, dappWarn } from "@/lib/dapp/client-log";
import {
  BALANCE_STALE_TIME_MS,
  fetchAmuletBalanceCcWithRetry,
} from "@/lib/purchase/amulet-ledger";
import { useDappContext } from "@/components/DappProvider";

export type AmuletBalanceState = {
  totalCc: number | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
};

const AmuletBalanceContext = createContext<AmuletBalanceState | null>(null);

type BalanceCacheEntry = {
  key: string;
  fetchedAt: number;
  totalCc: number;
};

type InFlightEntry = {
  key: string;
  force: boolean;
  controller: AbortController;
  promise: Promise<void>;
};

/** Single ledger balance query shared by wallet + purchase panels (CIP-0103 ledgerApi). */
export function AmuletBalanceProvider({ children }: { children: ReactNode }) {
  const { session, connection, primaryAccount, ledgerApi, previewCc } =
    useDappContext();
  const [totalCc, setTotalCc] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestGeneration = useRef(0);
  const cacheRef = useRef<BalanceCacheEntry | null>(null);
  const inFlightRef = useRef<InFlightEntry | null>(null);
  const ledgerApiRef = useRef(ledgerApi);
  useEffect(() => {
    ledgerApiRef.current = ledgerApi;
  }, [ledgerApi]);

  const sessionId = session ? String(session.sessionId) : null;
  const partyId = primaryAccount?.partyId;
  const blockReason = ledgerAccountBlockReason(primaryAccount);
  const canQuery =
    connection?.isConnected === true &&
    connection.isNetworkConnected !== false &&
    canReadLedgerAccount(primaryAccount);

  const loadBalance = useCallback(
    async ({
      force,
      allowTransientRetry,
    }: {
      force: boolean;
      allowTransientRetry: boolean;
    }) => {
      if (previewCc !== null) {
        inFlightRef.current?.controller.abort();
        inFlightRef.current = null;
        cacheRef.current = null;
        requestGeneration.current += 1;
        setTotalCc(previewCc);
        setError(null);
        setLoading(false);
        return;
      }
      if (!canQuery || !partyId) {
        inFlightRef.current?.controller.abort();
        inFlightRef.current = null;
        cacheRef.current = null;
        requestGeneration.current += 1;
        setTotalCc(null);
        setError(blockReason);
        setLoading(false);
        return;
      }

      const key = `${sessionId ?? "none"}:${partyId}`;
      const existing = inFlightRef.current;
      if (existing && existing.key === key && (!force || existing.force)) {
        return existing.promise;
      }

      if (
        !force &&
        cacheRef.current &&
        cacheRef.current.key === key &&
        Date.now() - cacheRef.current.fetchedAt < BALANCE_STALE_TIME_MS
      ) {
        setTotalCc(cacheRef.current.totalCc);
        setError(null);
        setLoading(false);
        return;
      }

      existing?.controller.abort();
      const controller = new AbortController();
      const generation = ++requestGeneration.current;
      const isCurrent = () =>
        generation === requestGeneration.current && !controller.signal.aborted;

      setLoading(true);
      setError(null);

      const promise = (async () => {
        try {
          const { totalCc: next, holdings } =
            await fetchAmuletBalanceCcWithRetry(ledgerApiRef.current, partyId, {
              allowTransientRetry,
              signal: controller.signal,
            });
          if (!isCurrent()) return;
          cacheRef.current = { key, fetchedAt: Date.now(), totalCc: next };
          setTotalCc(next);
          dappLog("balance", "Loaded via wallet ledgerApi", {
            totalCc: next,
            holdingCount: holdings.length,
            partyPreview: `${partyId.slice(0, 12)}…`,
          });
        } catch (err) {
          if (!isCurrent()) return;
          const message =
            err instanceof Error
              ? err.message
              : "Could not load balance from connected wallet";
          dappWarn("balance", "ledgerApi balance query failed", { message });
          cacheRef.current = null;
          setTotalCc(null);
          setError(message);
        } finally {
          if (inFlightRef.current?.controller === controller) {
            inFlightRef.current = null;
          }
          if (isCurrent()) {
            setLoading(false);
          }
        }
      })();

      inFlightRef.current = { key, force, controller, promise };
      return promise;
    },
    [blockReason, canQuery, partyId, previewCc, sessionId],
  );

  const refresh = useCallback(
    () => loadBalance({ force: true, allowTransientRetry: false }),
    [loadBalance],
  );

  useEffect(() => {
    void loadBalance({ force: false, allowTransientRetry: true });
    return () => {
      inFlightRef.current?.controller.abort();
      inFlightRef.current = null;
    };
  }, [loadBalance]);

  const value = useMemo(
    (): AmuletBalanceState => ({
      totalCc,
      loading,
      error,
      refresh,
    }),
    [totalCc, loading, error, refresh],
  );

  return (
    <AmuletBalanceContext.Provider value={value}>
      {children}
    </AmuletBalanceContext.Provider>
  );
}

export function useAmuletBalance(): AmuletBalanceState {
  const ctx = useContext(AmuletBalanceContext);
  if (!ctx) {
    throw new Error("useAmuletBalance must be used within AmuletBalanceProvider");
  }
  return ctx;
}
