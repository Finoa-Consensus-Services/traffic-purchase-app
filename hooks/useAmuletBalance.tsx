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
import type { LedgerApiParams } from "@canton-network/dapp-sdk";
import {
  canReadLedgerAccount,
  ledgerAccountBlockReason,
} from "@/lib/dapp/account-readiness";
import { dappLog, dappWarn } from "@/lib/dapp/client-log";
import { fetchAmuletBalanceCc } from "@/lib/purchase/amulet-ledger";
import { useDappContext } from "@/components/DappProvider";

export type AmuletBalanceState = {
  totalCc: number | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
};

const AmuletBalanceContext = createContext<AmuletBalanceState | null>(null);

/** Single ledger balance query shared by wallet + purchase panels (CIP-0103 ledgerApi). */
export function AmuletBalanceProvider({ children }: { children: ReactNode }) {
  const { connection, primaryAccount, ledgerApi, previewCc } = useDappContext();
  const [totalCc, setTotalCc] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestGeneration = useRef(0);

  const partyId = primaryAccount?.partyId;
  const blockReason = ledgerAccountBlockReason(primaryAccount);
  const canQuery =
    connection?.isConnected === true &&
    connection.isNetworkConnected !== false &&
    canReadLedgerAccount(primaryAccount);

  const refresh = useCallback(async () => {
    const generation = ++requestGeneration.current;
    const isCurrent = () => generation === requestGeneration.current;

    if (previewCc !== null) {
      setTotalCc(previewCc);
      setError(null);
      setLoading(false);
      return;
    }
    if (!canQuery || !partyId) {
      setTotalCc(null);
      setError(blockReason);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const walletLedgerApi = async (params: LedgerApiParams) => {
        const result = await ledgerApi(params);
        return result as Record<string, unknown>;
      };
      const { totalCc: next, holdings } = await fetchAmuletBalanceCc(
        walletLedgerApi,
        partyId,
      );
      if (!isCurrent()) return;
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
      setTotalCc(null);
      setError(message);
    } finally {
      if (isCurrent()) {
        setLoading(false);
      }
    }
  }, [blockReason, canQuery, ledgerApi, partyId, previewCc]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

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
    <AmuletBalanceContext.Provider value={value}>{children}</AmuletBalanceContext.Provider>
  );
}

export function useAmuletBalance(): AmuletBalanceState {
  const ctx = useContext(AmuletBalanceContext);
  if (!ctx) {
    throw new Error("useAmuletBalance must be used within AmuletBalanceProvider");
  }
  return ctx;
}
